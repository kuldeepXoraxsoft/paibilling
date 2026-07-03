'use strict';

const mysql     = require('mysql2/promise');
const net       = require('net');
const { spawn } = require('child_process');
const CDR       = require('../models/CDR');
const { createNotification } = require('./notification-service');
const logger = require('../utils/logger');

// ─── Constants ────────────────────────────────────────────────────────────────

const POLL_INTERVAL_MS         = 2 * 60_000;   // 2 minutes
const FETCH_BATCH_SIZE         = 500;
const INSERT_BATCH_SIZE        = 500;
const PENDING_IN_CHUNK_SIZE    = 1_000;
const STARTUP_DELAY_MS         = 5_000;
const MIN_POLL_GAP_MS          = 30_000;
const SSH_TUNNEL_RESTART_DELAY = 5_000;

// Hard cap on how many completed CDR rows Phase A will fetch+insert across a
// SINGLE poll cycle (summed across all active tables). If the backlog is
// bigger than this (e.g. after downtime, or a burst of 1000-3000+ completed
// calls), the fetcher processes MAX_ROWS_PER_POLL rows now, leaves the
// checkpoint wherever that lands, and picks up exactly where it left off on
// the next poll(s) — nothing is skipped, it's just spread across multiple
// 2-minute cycles instead of one long-running poll holding the connection
// pool / SSH tunnel open indefinitely.
const MAX_ROWS_PER_POLL = Number(process.env.MYSQL_CDR_MAX_ROWS_PER_POLL) || 1000;

// Minimum gap between two admin notifications that share the same throttle key
// (sourceId + reason), so a persistently-failing table doesn't spam admins
// once per poll cycle.
const NOTIFICATION_THROTTLE_MS = 15 * 60_000;  // 15 minutes
const NOTIFICATION_MAP_MAX_SIZE = 1_000;       // crude memory bound for long uptimes

// ─── Checkpoint key ───────────────────────────────────────────────────────────
// flowno is a single CONTINUOUS global sequence across ALL daily tables.
// e_cdr_YYYYMMDD(N) last flowno + 1 == e_cdr_YYYYMMDD(N+1) first flowno.
// One global checkpoint per sourceId is sufficient and correct.
const CHECKPOINT_KEY  = 'mysql_cdr_global_last_flowno';
const FLOWNO_SQL_EXPR = 'CAST(flowno AS UNSIGNED)';

// ─── Env helpers ─────────────────────────────────────────────────────────────

function isEmptyEnv(value) {
  if (value === undefined || value === null) return true;
  return String(value).trim() === '';
}

function firstNonEmptyValue(...values) {
  for (const value of values) {
    if (!isEmptyEnv(value)) return value;
  }
  return undefined;
}

// ─── stoptime normalisation ───────────────────────────────────────────────────

function isOngoingStoptime(rawValue) {
  if (rawValue === null || rawValue === undefined) return true;
  if (typeof rawValue === 'bigint') return rawValue === 0n;
  const n = Number(rawValue);
  if (!Number.isFinite(n)) return true;
  return n === 0;
}

// ─── Column mapping ───────────────────────────────────────────────────────────

function mapRowToCDR(row, sourceTag, opts = {}) {
  const { includeIncomplete = false } = opts;

  if (!includeIncomplete && isOngoingStoptime(row.stoptime)) {
    return null;
  }

  return {
    flowno:               row.flowno?.toString()           ?? null,
    softswitchcallid:     row.softswitchcallid?.toString() ?? null,
    callercallid:         row.callercallid                 ?? null,
    calleroriginalcallid: row.calleroriginalcallid         ?? null,
    callere164:           row.callere164                   ?? null,
    calleraccesse164:     row.calleraccesse164             ?? null,
    callerip:             row.callerip                     ?? null,
    callercodec:          row.callercodec                  ?? null,
    callergatewayid:      row.callergatewayid              ?? null,
    callerproductid:      row.callerproductid              ?? null,
    callertogatewaye164:  row.callertogatewaye164          ?? null,
    callertype:           row.callertype                   ?? null,
    callerareacode:       row.callerareacode               ?? null,
    calleee164:           row.calleee164                   ?? null,
    calleeaccesse164:     row.calleeaccesse164             ?? null,
    calleeip:             row.calleeip                     ?? null,
    calleecodec:          row.calleecodec                  ?? null,
    calleegatewayid:      row.calleegatewayid              ?? null,
    calleeproductid:      row.calleeproductid              ?? null,
    calleetogatewaye164:  row.calleetogatewaye164          ?? null,
    calleetype:           row.calleetype                   ?? null,
    calleeareacode:       row.calleeareacode               ?? null,
    starttime:            row.starttime?.toString()        ?? null,
    stoptime:             row.stoptime?.toString()         ?? null,
    feetime:              row.feetime                      ?? 0,
    agentfeetime:         row.agentfeetime                 ?? 0,
    suitefeetime:         row.suitefeetime                 ?? 0,
    agentsuitefeetime:    row.agentsuitefeetime            ?? 0,
    holdtime:             row.holdtime                     ?? 0,
    callerpdd:            row.callerpdd                    ?? 0,
    calleepdd:            row.calleepdd                    ?? 0,
    fee:                  row.fee                          ?? 0,
    tax:                  row.tax                          ?? 0,
    suitefee:             row.suitefee                     ?? 0,
    incomefee:            row.incomefee                    ?? 0,
    incometax:            row.incometax                    ?? 0,
    agentfee:             row.agentfee                     ?? 0,
    agenttax:             row.agenttax                     ?? 0,
    agentsuitefee:        row.agentsuitefee                ?? 0,
    billingmode:          row.billingmode                  ?? 0,
    billingtype:          row.billingtype                  ?? 0,
    calllevel:            row.calllevel                    ?? 0,
    cdrlevel:             row.cdrlevel                     ?? 0,
    customeraccount:      row.customeraccount              ?? null,
    customername:         row.customername                 ?? null,
    agentaccount:         row.agentaccount                 ?? null,
    agentname:            row.agentname                    ?? null,
    agentcdr_id:          row.agentcdr_id                  ?? null,
    enddirection:         row.enddirection                 ?? null,
    endreason:            row.endreason                    ?? null,
    rtpforward:           row.rtpforward                   ?? 0,
    softswitchname:       row.softswitchname               ?? null,
    source_file:          sourceTag,
  };
}

// ─── Checkpoint helpers ───────────────────────────────────────────────────────

function toBigIntCheckpoint(value) {
  if (value === null || value === undefined) return 0n;
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') return BigInt(Math.trunc(value));
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 0n;
    try { return toBigIntCheckpoint(JSON.parse(trimmed)); } catch { /* fall through */ }
    let normalized = trimmed;
    while (normalized.length >= 2) {
      const first = normalized[0];
      const last  = normalized[normalized.length - 1];
      if (
        (first === '"' && last === '"') ||
        (first === "'" && last === "'")
      ) {
        normalized = normalized.slice(1, -1).trim();
      } else {
        break;
      }
    }
    if (/^-?\d+$/.test(normalized)) return BigInt(normalized);
    return 0n;
  }
  if (typeof value === 'object') {
    if (value.flowno != null) return toBigIntCheckpoint(value.flowno);
    if (value.value  != null) return toBigIntCheckpoint(value.value);
  }
  return 0n;
}

async function getGlobalCheckpoint(sourceId) {
  const SystemSetting = require('../models/SystemSetting');
  const key     = `${CHECKPOINT_KEY}_${sourceId}`;
  const setting = await SystemSetting.findOne({ where: { key }, raw: true });
  return setting ? toBigIntCheckpoint(setting.value) : 0n;
}

async function saveGlobalCheckpoint(sourceId, flowno) {
  const SystemSetting = require('../models/SystemSetting');
  const key = `${CHECKPOINT_KEY}_${sourceId}`;
  await SystemSetting.upsert({ key, value: { flowno: flowno.toString() } });
}

// ─── Admin notifications ───────────────────────────────────────────────────────
// Repurposes the old "sync complete" notification into an admin-only, throttled
// ERROR channel. Anything that represents a skipped/lost/failed CDR, or a fetch
// cycle that couldn't complete cleanly, routes through here instead of just logs.
//
// NOTE: `audience: 'admin'` below is this codebase's convention for "admin-only"
// notifications — adjust the field name if your notification-service.js targets
// admins a different way (e.g. `roles: ['admin']`).

const _notifiedAt = new Map(); // `${sourceId}:${key}` -> last-sent timestamp (ms)

function isMissingTableError(err) {
  return Boolean(err) && (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146);
}

async function notifyAdminError(sourceId, key, title, message, metadata = {}) {
  const throttleKey = `${sourceId}:${key}`;
  const now         = Date.now();
  const last        = _notifiedAt.get(throttleKey) || 0;

  if (now - last < NOTIFICATION_THROTTLE_MS) return;

  if (_notifiedAt.size > NOTIFICATION_MAP_MAX_SIZE) {
    // Crude bound so long-lived processes don't accumulate unbounded throttle
    // keys (e.g. one per daily table name) forever.
    _notifiedAt.clear();
  }
  _notifiedAt.set(throttleKey, now);

  try {
    await createNotification({
      title,
      message,
      type:     'error',
      category: 'cdr-sync',
      audience: 'admin',
      metadata: { sourceId, ...metadata },
    });
  } catch (err) {
    logger.error(
      `[MySQLCDRFetcher:${sourceId}] Failed to send admin error notification:`,
      err.message
    );
  }
}

// ─── Table discovery ──────────────────────────────────────────────────────────
// Returns all e_cdr_YYYYMMDD table names that exist in the DB, sorted
// oldest-first (ascending by date suffix).
// This is used instead of a fixed daysBack window — since flowno is a
// continuous series, we simply need to find every table that has rows with
// flowno > globalCursor, regardless of which calendar day it belongs to.

async function getOrderedCDRTables(pool) {
  const [rows] = await pool.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_name REGEXP '^e_cdr_[0-9]{8}$'
     ORDER BY table_name ASC`   // alphabetical == chronological for YYYYMMDD
  );
  return rows.map(r => r.table_name || r.TABLE_NAME);
}

// Given the global cursor, find which tables could possibly contain
// flowno > cursor by checking MAX(flowno) per table.
// Tables whose MAX flowno <= cursor are fully consumed and skipped.
// This avoids full-table scans on old tables every poll cycle.

async function getActiveTables(pool, sourceId, globalCursor) {
  const allTables = await getOrderedCDRTables(pool);
  if (!allTables.length) return [];

  // Build a UNION query: SELECT 'tableName' AS t, MAX(CAST(flowno AS UNSIGNED)) AS mx FROM `tableName`
  // Doing this in one round-trip is faster than N individual queries.
  const unionSql = allTables
    .map(t => `SELECT '${t}' AS t, MAX(${FLOWNO_SQL_EXPR}) AS mx FROM \`${t}\``)
    .join(' UNION ALL ');

  let maxRows;
  try {
    [maxRows] = await pool.query(unionSql);
  } catch (err) {
    // Fallback: if UNION fails (e.g. too many tables), include all tables.
    logger.warn(`[getActiveTables] UNION query failed, including all tables: ${err.message}`);
    await notifyAdminError(
      sourceId,
      'active-tables-union',
      'CDR fetcher: table discovery degraded',
      `The bulk MAX(flowno) lookup across ${allTables.length} table(s) failed (${err.message}). ` +
      `Falling back to treating all tables as active, which is slower but won't lose data.`,
      { tableCount: allTables.length, error: err.message }
    );
    return allTables;
  }

  // Keep only tables where MAX(flowno) > globalCursor (i.e. they have unread rows).
  const active = maxRows
    .filter(r => r.mx !== null && BigInt(r.mx) > globalCursor)
    .map(r => r.t);

  // active is already in ascending (oldest-first) order because allTables is sorted.
  return active;
}

// ─── Pending CDR helper ───────────────────────────────────────────────────────

async function queuePending(sourceId, tableName, flownos) {
  if (!flownos.length) return;
  const PendingCDR = require('../models/PendingCDR');
  const nowMs = Date.now().toString();
  try {
    await PendingCDR.bulkCreate(
      flownos.map(f => ({
        source_id:  sourceId,
        table_name: tableName,
        flowno:     f.toString(),
        first_seen: nowMs,
      })),
      { ignoreDuplicates: true }
    );
  } catch (err) {
    logger.error(
      `[MySQLCDRFetcher:${sourceId}] queuePending error on ${tableName}:`,
      err.message
    );
    await notifyAdminError(
      sourceId,
      `queue-pending:${tableName}`,
      'CDR fetcher: failed to queue pending rows',
      `Failed to queue ${flownos.length} ongoing flowno(s) from ${tableName} into pending_cdrs: ` +
      `${err.message}. These rows will be re-scanned on the next poll.`,
      { tableName, count: flownos.length, error: err.message }
    );
  }
}

// ─── Bulk insert helper ───────────────────────────────────────────────────────
// Dedup by flowno only — flowno is globally unique across all daily tables.

async function bulkInsertCDRs(mapped) {
  if (!mapped.length) return 0;

  const flownos = mapped.map(c => c.flowno).filter(Boolean);
  let existingFlownos = new Set();

  if (flownos.length) {
    const existingRows = await CDR.findAll({
      attributes: ['flowno'],
      where:      { flowno: flownos },
      raw:        true,
    });
    existingFlownos = new Set(existingRows.map(r => String(r.flowno)));
  }

  const deduped = mapped.filter(
    c => c.flowno && !existingFlownos.has(String(c.flowno))
  );

  if (!deduped.length) return 0;

  let inserted = 0;
  for (let i = 0; i < deduped.length; i += INSERT_BATCH_SIZE) {
    const batch = deduped.slice(i, i + INSERT_BATCH_SIZE);
    await CDR.bulkCreate(batch, {
      ignoreDuplicates: true,
      validate:         false,
    });
    inserted += batch.length;
  }

  return inserted;
}

// ─── Phase B (standalone) ──────────────────────────────────────────────────────
// Resolves previously-pending (was-ongoing) rows for a table. Extracted out of
// fetchAndInsertTable so it can also be run for "consumed" tables — i.e. tables
// whose MAX(flowno) is now <= the global cursor and therefore no longer show up
// in getActiveTables, but which may still have stranded pending_cdrs entries
// from before the table was fully drained.

async function resolvePendingForTable(pool, sourceId, tableName) {
  const PendingCDR = require('../models/PendingCDR');
  const sourceTag  = `${sourceId}:${tableName}`;

  // Guard: if table no longer exists in MySQL source, clean up pending rows
  // so they don't clog the queue forever. Any OTHER error (connection blip,
  // permissions, etc.) must NOT be treated as "table missing" — that would
  // silently discard pending CDRs that could still resolve later.
  try {
    await pool.query(`SELECT 1 FROM \`${tableName}\` LIMIT 1`);
  } catch (err) {
    if (!isMissingTableError(err)) {
      logger.error(
        `[MySQLCDRFetcher:${sourceId}] Phase B guard query failed for ${tableName}, ` +
        `leaving pending entries intact: ${err.message}`
      );
      await notifyAdminError(
        sourceId,
        `phaseb-guard:${tableName}`,
        'CDR fetcher: table check failed',
        `Could not verify table ${tableName} while resolving pending CDRs (${err.message}). ` +
        `Pending entries were left untouched and will be retried on the next poll.`,
        { tableName, error: err.message }
      );
      return { recovered: 0 };
    }

    logger.warn(
      `[MySQLCDRFetcher:${sourceId}] Table ${tableName} no longer exists in source — ` +
      `clearing its pending_cdrs entries`
    );
    const staleCount = await PendingCDR.count({
      where: { source_id: sourceId, table_name: tableName },
    });
    await PendingCDR.destroy({ where: { source_id: sourceId, table_name: tableName } });
    if (staleCount > 0) {
      await notifyAdminError(
        sourceId,
        `table-dropped:${tableName}`,
        'CDR source table dropped — pending CDRs discarded',
        `Table ${tableName} no longer exists in the source database. ${staleCount} pending ` +
        `CDR flowno(s) that were queued against this table could not be resolved and were discarded.`,
        { tableName, staleCount }
      );
    }
    return { recovered: 0 };
  }

  const pendingRows = await PendingCDR.findAll({
    where: { source_id: sourceId, table_name: tableName },
    raw:   true,
  });

  if (!pendingRows.length) return { recovered: 0 };

  const pendingFlownos = pendingRows.map(p => p.flowno);
  let nowResolved = [];

  for (let i = 0; i < pendingFlownos.length; i += PENDING_IN_CHUNK_SIZE) {
    const chunk = pendingFlownos.slice(i, i + PENDING_IN_CHUNK_SIZE);
    try {
      const [chunkRows] = await pool.query(
        `SELECT * FROM \`${tableName}\`
         WHERE flowno IN (?)
           AND stoptime IS NOT NULL
           AND stoptime > 0`,
        [chunk]
      );
      nowResolved = nowResolved.concat(chunkRows);
    } catch (err) {
      logger.error(
        `[MySQLCDRFetcher:${sourceId}] Phase B chunk query error for ${tableName}:`,
        err.message
      );
      await notifyAdminError(
        sourceId,
        `phaseb-chunk:${tableName}`,
        'CDR fetcher: Phase B lookup failed',
        `Failed to look up ${chunk.length} pending flowno(s) in ${tableName}: ${err.message}. ` +
        `These entries remain pending and will be retried on a later poll.`,
        { tableName, chunkSize: chunk.length, error: err.message }
      );
    }
  }

  let recovered = 0;

  if (nowResolved.length) {
    const mapped = nowResolved
      .map(row => mapRowToCDR(row, sourceTag, { includeIncomplete: false }))
      .filter(Boolean);

    if (mapped.length) {
      try {
        recovered = await bulkInsertCDRs(mapped);
      } catch (err) {
        logger.error(
          `[MySQLCDRFetcher:${sourceId}] Phase B insert error for ${tableName}:`,
          err.message
        );
        await notifyAdminError(
          sourceId,
          `phaseb-insert:${tableName}`,
          'CDR fetcher: Phase B insert failed',
          `Failed to insert ${mapped.length} recovered CDR(s) from ${tableName}: ${err.message}. ` +
          `Their pending_cdrs entries were left in place so they'll be retried.`,
          { tableName, count: mapped.length, error: err.message }
        );
        // Don't clear pending entries for rows we failed to insert.
        return { recovered: 0 };
      }
      if (recovered > 0) {
        logger.debug(
          `[MySQLCDRFetcher:${sourceId}] Recovered ${recovered} ` +
          `previously-pending CDR(s) from ${tableName}`
        );
      }
    }

    const resolvedFlownoSet = new Set(nowResolved.map(r => r.flowno.toString()));
    const resolvedFlownos   = [...resolvedFlownoSet];

    for (let i = 0; i < resolvedFlownos.length; i += PENDING_IN_CHUNK_SIZE) {
      const chunk = resolvedFlownos.slice(i, i + PENDING_IN_CHUNK_SIZE);
      try {
        await PendingCDR.destroy({
          where: { source_id: sourceId, table_name: tableName, flowno: chunk },
        });
      } catch (err) {
        logger.error(
          `[MySQLCDRFetcher:${sourceId}] Phase B destroy error for ${tableName}:`,
          err.message
        );
        await notifyAdminError(
          sourceId,
          `phaseb-destroy:${tableName}`,
          'CDR fetcher: Phase B cleanup failed',
          `Recovered ${chunk.length} CDR(s) from ${tableName} but failed to clear their ` +
          `pending_cdrs entries (${err.message}). They may be reprocessed (harmlessly, thanks to ` +
          `dedup) on the next poll.`,
          { tableName, chunkSize: chunk.length, error: err.message }
        );
      }
    }
  }

  const stillPending = pendingFlownos.length - nowResolved.length;
  if (stillPending > 0) {
    logger.debug(
      `[MySQLCDRFetcher:${sourceId}] ${stillPending} flowno(s) still ` +
      `in-progress in ${tableName}`
    );
  }

  return { recovered };
}

// ─── Core fetch function ──────────────────────────────────────────────────────
// fetchAndInsertTable processes ONE daily table starting from globalCursor.
//
// KEY CHANGE vs. old version:
//   - No stall detection / force-advance. The source guarantees a strict,
//     gapless, monotonically increasing flowno series, so a stall means we
//     have genuinely reached the end of completed rows in this table — just stop.
//   - MAX(flowno) of this table is fetched upfront. If the table's MAX equals
//     highestCompletedFlowno after Phase A, we know we have drained the table
//     completely and the next table's first row will continue the sequence.
//   - The caller (_fetchAndInsert) threads highestSeen between tables, so the
//     cursor for table[N+1] is always max(globalCursor, table[N] maxFlowno processed).
//   - Phase B is delegated to resolvePendingForTable (also reused for consumed
//     tables in _fetchAndInsert).

async function fetchAndInsertTable(pool, sourceId, tableName, globalCursor, rowBudget = Infinity) {
  // Guard: skip silently if table doesn't exist yet/anymore. Any OTHER error
  // (connection issue, permissions, etc.) is surfaced instead of being
  // swallowed as if the table were simply missing.
  try {
    await pool.query(`SELECT 1 FROM \`${tableName}\` LIMIT 1`);
  } catch (err) {
    if (isMissingTableError(err)) return null;

    logger.error(
      `[MySQLCDRFetcher:${sourceId}] Could not access ${tableName}, skipping for this poll: ${err.message}`
    );
    await notifyAdminError(
      sourceId,
      `table-access:${tableName}`,
      'CDR fetcher: table access failed',
      `Could not access table ${tableName} (${err.message}). Skipping it for this poll cycle; ` +
      `it will be retried on the next one.`,
      { tableName, error: err.message }
    );
    return null;
  }

  const sourceTag = `${sourceId}:${tableName}`;

  let totalFetched  = 0;
  let totalInserted = 0;
  let highestCompletedFlowno = globalCursor;

  // ── Fetch this table's MAX(flowno) for logging / sanity only ─────────────
  let tableMaxFlowno = 0n;
  try {
    const [[maxRow]] = await pool.query(
      `SELECT MAX(${FLOWNO_SQL_EXPR}) AS mx FROM \`${tableName}\``
    );
    if (maxRow?.mx != null) tableMaxFlowno = BigInt(maxRow.mx);
  } catch (err) {
    logger.warn(
      `[MySQLCDRFetcher:${sourceId}] Could not fetch MAX(flowno) for ${tableName}: ${err.message}`
    );
  }

  // If this table's highest flowno is already <= the global cursor, it is
  // fully consumed. Skip all phases — nothing new to read. Phase B for
  // consumed tables is handled separately in _fetchAndInsert.
  if (tableMaxFlowno <= globalCursor) {
    logger.debug(
      `[MySQLCDRFetcher:${sourceId}] ${tableName} fully consumed ` +
      `(MAX flowno ${tableMaxFlowno} <= cursor ${globalCursor}), skipping`
    );
    return { fetched: 0, inserted: 0, highestCompletedFlowno: globalCursor, budgetExhausted: false };
  }

  logger.debug(
    `[MySQLCDRFetcher:${sourceId}] Processing ${tableName} | ` +
    `cursor=${globalCursor} | tableMax=${tableMaxFlowno}`
  );

  // ══════════════════════════════════════════════════════════════════════════
  // PRE-SCAN — queue ongoing (stoptime=0/NULL) rows into pending_cdrs.
  // Only scans rows above globalCursor (rows below were handled in prior polls).
  // ══════════════════════════════════════════════════════════════════════════
  {
    let pendingCursor = globalCursor;

    while (true) {
      let ongoingRows;
      try {
        [ongoingRows] = await pool.query(
          `SELECT flowno FROM \`${tableName}\`
           WHERE ${FLOWNO_SQL_EXPR} > ?
             AND (stoptime IS NULL OR stoptime = 0)
           ORDER BY ${FLOWNO_SQL_EXPR} ASC
           LIMIT ?`,
          [pendingCursor.toString(), FETCH_BATCH_SIZE]
        );
      } catch (err) {
        logger.error(
          `[MySQLCDRFetcher:${sourceId}] PRE-SCAN error on ${tableName}:`,
          err.message
        );
        await notifyAdminError(
          sourceId,
          `prescan:${tableName}`,
          'CDR fetcher: pre-scan failed',
          `Pre-scan for ongoing calls in ${tableName} failed: ${err.message}. Some in-progress ` +
          `flowno(s) may not be queued to pending_cdrs until this succeeds on a later poll.`,
          { tableName, error: err.message }
        );
        break;
      }

      if (!ongoingRows.length) break;

      await queuePending(sourceId, tableName, ongoingRows.map(r => r.flowno));

      logger.debug(
        `[MySQLCDRFetcher:${sourceId}] Queued ${ongoingRows.length} ` +
        `ongoing flowno(s) into pending_cdrs from ${tableName}`
      );

      pendingCursor = BigInt(ongoingRows[ongoingRows.length - 1].flowno);
      if (ongoingRows.length < FETCH_BATCH_SIZE) break;
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE A — fetch all completed rows (stoptime > 0) above globalCursor.
  //
  // Because flowno is a strict continuous series within each table AND across
  // tables, there are NO stalls, NO gaps, NO out-of-order rows. We simply page
  // forward until the batch is smaller than FETCH_BATCH_SIZE (end of available
  // completed rows in this table). No force-advance logic needed.
  // ══════════════════════════════════════════════════════════════════════════
  let cursor = globalCursor;
  let budgetExhausted = false;

  while (true) {
    // Respect the per-poll row budget: never request more rows than remain
    // in the budget, and stop before querying at all once it's used up.
    const remaining = rowBudget - totalFetched;
    if (remaining <= 0) {
      budgetExhausted = true;
      logger.debug(
        `[MySQLCDRFetcher:${sourceId}] ${tableName}: per-poll row budget reached ` +
        `(${totalFetched} fetched this poll) — pausing here, will resume next poll`
      );
      break;
    }
    const pageLimit = Math.min(FETCH_BATCH_SIZE, remaining);

    let rows;
    try {
      [rows] = await pool.query(
        `SELECT * FROM \`${tableName}\`
         WHERE ${FLOWNO_SQL_EXPR} > ?
           AND stoptime IS NOT NULL AND stoptime > 0
         ORDER BY ${FLOWNO_SQL_EXPR} ASC
         LIMIT ?`,
        [cursor.toString(), pageLimit]
      );
    } catch (err) {
      logger.error(
        `[MySQLCDRFetcher:${sourceId}] PHASE A query error on ${tableName} ` +
        `at cursor ${cursor}: ${err.message} — will retry next poll`
      );
      await notifyAdminError(
        sourceId,
        `phasea-query:${tableName}`,
        'CDR fetcher: fetch failed',
        `Fetching completed CDRs from ${tableName} (cursor ${cursor}) failed: ${err.message}. ` +
        `Will retry from the same cursor on the next poll.`,
        { tableName, cursor: cursor.toString(), error: err.message }
      );
      break;
    }

    if (!rows.length) break;

    const mapped   = [];
    const rejected = [];   // passed SQL filter but JS still sees stoptime=0 (data race)

    for (const row of rows) {
      const cdr = mapRowToCDR(row, sourceTag, { includeIncomplete: false });
      if (cdr) {
        mapped.push(cdr);
      } else {
        rejected.push(row.flowno);
      }
    }

    if (rejected.length) {
      logger.warn(
        `[MySQLCDRFetcher:${sourceId}] PHASE A: ${rejected.length} row(s) in ${tableName} ` +
        `passed SQL filter but rejected by mapRowToCDR — queuing to pending_cdrs. ` +
        `flowno range: ${rejected[0]}..${rejected[rejected.length - 1]}`
      );
      await queuePending(sourceId, tableName, rejected);
      await notifyAdminError(
        sourceId,
        `rejected-rows:${tableName}`,
        'CDR fetcher: rows skipped during processing',
        `${rejected.length} row(s) in ${tableName} matched the "completed call" filter in SQL but ` +
        `were rejected while mapping (flowno ${rejected[0]}..${rejected[rejected.length - 1]}). ` +
        `They've been queued to pending_cdrs and will be retried automatically.`,
        {
          tableName,
          count:        rejected.length,
          firstFlowno:  rejected[0],
          lastFlowno:   rejected[rejected.length - 1],
        }
      );
    }

    try {
      if (mapped.length) {
        const inserted = await bulkInsertCDRs(mapped);
        totalInserted += inserted;
      }
    } catch (err) {
      logger.error(
        `[MySQLCDRFetcher:${sourceId}] PHASE A insert error on ${tableName} ` +
        `at cursor ${cursor}: ${err.message} — will retry next poll`
      );
      await notifyAdminError(
        sourceId,
        `phasea-insert:${tableName}`,
        'CDR fetcher: insert failed',
        `Inserting ${mapped.length} completed CDR(s) from ${tableName} (cursor ${cursor}) failed: ` +
        `${err.message}. The cursor was not advanced past this batch, so it will retry next poll.`,
        { tableName, cursor: cursor.toString(), count: mapped.length, error: err.message }
      );
      break;
    }

    totalFetched += rows.length;

    // Advance cursor to the last flowno in this page.
    // Because the series is continuous and strictly ascending, the last
    // flowno in the page is always > cursor — no stall check needed.
    const lastFlowno = BigInt(rows[rows.length - 1].flowno);
    cursor = lastFlowno;

    if (cursor > highestCompletedFlowno) {
      highestCompletedFlowno = cursor;
    }

    // Full page (== what we asked for) → more rows may follow; continue.
    // Partial page (< what we asked for) → we've reached the end of
    // currently-available completed rows in this table. Stop — the next
    // poll will pick up from here.
    if (rows.length < pageLimit) break;
  }

  if (totalFetched > 0) {
    logger.debug(
      `[MySQLCDRFetcher:${sourceId}] ${tableName}: ` +
      `fetched ${totalFetched}, inserted ${totalInserted}, ` +
      `cursor advanced to ${highestCompletedFlowno} (tableMax=${tableMaxFlowno})`
    );
  }

  // PHASE B — delegated to the standalone resolver so consumed tables can
  // reuse the exact same logic (see _fetchAndInsert).
  const { recovered } = await resolvePendingForTable(pool, sourceId, tableName);
  totalInserted += recovered;

  return {
    fetched:               totalFetched,
    inserted:              totalInserted,
    highestCompletedFlowno,
    budgetExhausted,
  };
}

// ─── Service class ────────────────────────────────────────────────────────────

class MySQLCDRFetcher {
  constructor(config = {}) {
    const hasSshEnv = Boolean(
      !isEmptyEnv(process.env.SERVER_IP)    &&
      !isEmptyEnv(process.env.SSH_USERNAME) &&
      !isEmptyEnv(process.env.SSH_KEY_PATH)
    );
    const explicitTunnelFlag = process.env.MYSQL_CDR_USE_SSH_TUNNEL;
    const useSshTunnel = explicitTunnelFlag === undefined
      ? hasSshEnv
      : String(explicitTunnelFlag).toLowerCase() === 'true';

    const envConfig = {
      host:             firstNonEmptyValue(process.env.MYSQL_CDR_HOST, process.env.SERVER_IP),
      port:             Number(firstNonEmptyValue(process.env.MYSQL_CDR_PORT, process.env.SERVER_DB_PORT, 3306)),
      user:             firstNonEmptyValue(process.env.MYSQL_CDR_USER, process.env.SERVER_DB_USER, process.env.SSH_USERNAME),
      password:         firstNonEmptyValue(process.env.MYSQL_CDR_PASSWORD, process.env.SERVER_DB_PASSWORD),
      database:         firstNonEmptyValue(process.env.MYSQL_CDR_DATABASE, process.env.SERVER_DB_NAME, 'vos3000'),
      sourceId:         firstNonEmptyValue(process.env.MYSQL_CDR_SOURCE_ID, process.env.SERVER_IP, 'mysql-source'),
      useSshTunnel,
      tunnelLocalPort:  Number(firstNonEmptyValue(process.env.MYSQL_CDR_TUNNEL_LOCAL_PORT, 13306)),
      tunnelRemotePort: Number(firstNonEmptyValue(process.env.MYSQL_CDR_REMOTE_PORT, process.env.MYSQL_CDR_PORT, 3306)),
      tunnelRemoteHost: firstNonEmptyValue(process.env.MYSQL_CDR_REMOTE_HOST, '127.0.0.1'),
      sshHost:          firstNonEmptyValue(process.env.SERVER_IP),
      sshUser:          firstNonEmptyValue(process.env.SSH_USERNAME),
      sshPort:          Number(firstNonEmptyValue(process.env.SSH_PORT, 22)),
      sshKeyPath:       firstNonEmptyValue(process.env.SSH_KEY_PATH),
    };

    this.config   = { ...envConfig, ...config };
    this.sourceId = this.config.sourceId;
    this.pool     = null;
    this.started  = false;
    this.running  = false;
    this.lastRunAt         = 0;
    this._interval         = null;
    this._sshTunnelProcess = null;
    this._tunnelReady      = false;

    this._onProcessExit = () => {
      if (this._sshTunnelProcess) {
        this._sshTunnelProcess.kill('SIGTERM');
        this._sshTunnelProcess = null;
      }
    };

    process.on('exit',    this._onProcessExit);
    process.on('SIGINT',  this._onProcessExit);
    process.on('SIGTERM', this._onProcessExit);

    this.start().catch((err) => {
      logger.error(`[MySQLCDRFetcher:${this.sourceId}] Failed to start:`, err.message);
    });
  }

  async start() {
    if (this.started) return;

    const required = ['user', 'database'];
    if (!this.config.useSshTunnel) required.unshift('host');
    const missing = required.filter((key) => !this.config[key]);
    if (missing.length) {
      logger.warn(`[MySQLCDRFetcher:${this.sourceId}] Disabled — missing config: ${missing.join(', ')}`);
      return;
    }

    this.started = true;

    const dbAddr = this.config.useSshTunnel
      ? `127.0.0.1:${this.config.tunnelLocalPort}`
      : `${this.config.host}:${this.config.port}`;

    logger.debug(
      `[MySQLCDRFetcher:${this.sourceId}] ` +
      `mode=${this.config.useSshTunnel ? 'ssh-tunnel' : 'direct'} ` +
      `db=${this.config.database} mysql=${dbAddr}`
    );

    if (this.config.useSshTunnel) {
      await this._startSshTunnel();
    } else {
      this._tunnelReady = true;
    }

    this._createPool();

    try {
      const conn = await this.pool.getConnection();
      await conn.ping();
      conn.release();
      logger.debug(`[MySQLCDRFetcher:${this.sourceId}] Connected to source DB`);
    } catch (err) {
      logger.error(`[MySQLCDRFetcher:${this.sourceId}] Cannot connect to source DB:`, err.message);
      await notifyAdminError(
        this.sourceId,
        'startup-connect',
        'CDR fetcher: cannot connect to source DB',
        `Startup connection check to the CDR source database failed: ${err.message}. ` +
        `The fetcher will keep polling and retry automatically.`,
        { error: err.message }
      );
    }

    setTimeout(() => {
      this._poll();
      this._interval = setInterval(() => this._poll(), POLL_INTERVAL_MS);
    }, STARTUP_DELAY_MS);

    logger.debug(
      `[MySQLCDRFetcher:${this.sourceId}] Fetcher started — ` +
      `polling every ${POLL_INTERVAL_MS / 1000}s`
    );
  }

  stop() {
    if (this._interval) { clearInterval(this._interval); this._interval = null; }
    if (this.pool) {
      this.pool.end().catch(err =>
        logger.error(`[MySQLCDRFetcher:${this.sourceId}] Error closing pool:`, err)
      );
      this.pool = null;
    }
    if (this._sshTunnelProcess) {
      this._sshTunnelProcess.kill('SIGTERM');
      this._sshTunnelProcess = null;
    }
    process.off('exit',    this._onProcessExit);
    process.off('SIGINT',  this._onProcessExit);
    process.off('SIGTERM', this._onProcessExit);
    this.started      = false;
    this._tunnelReady = false;
    logger.debug(`[MySQLCDRFetcher:${this.sourceId}] Fetcher stopped`);
  }

  _createPool() {
    if (this.pool) { this.pool.end().catch(() => {}); this.pool = null; }
    this.pool = mysql.createPool({
      host:               this.config.useSshTunnel ? '127.0.0.1' : this.config.host,
      port:               this.config.useSshTunnel
                            ? this.config.tunnelLocalPort
                            : (this.config.port || 3306),
      user:               this.config.user,
      password:           this.config.password,
      database:           this.config.database,
      waitForConnections: true,
      connectionLimit:    3,
      queueLimit:         10,
      connectTimeout:     10_000,
      multipleStatements: false,
    });
  }

  async _canConnectLocalPort(port) {
    return new Promise((resolve) => {
      const socket = net.createConnection({ host: '127.0.0.1', port });
      socket.once('connect', () => { socket.destroy(); resolve(true);  });
      socket.once('error',   () => { socket.destroy(); resolve(false); });
    });
  }

  async _waitForTunnelPort() {
    await new Promise((resolve, reject) => {
      const startedAt = Date.now();
      const tryConnect = () => {
        const socket = net.createConnection({
          host: '127.0.0.1',
          port: this.config.tunnelLocalPort,
        });
        socket.once('connect', () => { socket.destroy(); resolve(); });
        socket.once('error',   () => {
          socket.destroy();
          if (Date.now() - startedAt > 25_000) {
            reject(new Error(
              `SSH tunnel did not open port ${this.config.tunnelLocalPort} within 25s. ` +
              `Check SSH_KEY_PATH, SERVER_IP, SSH_USERNAME, SSH_PORT and firewall rules.`
            ));
            return;
          }
          setTimeout(tryConnect, 250);
        });
      };
      tryConnect();
    });
  }

  async _startSshTunnel() {
    if (this._sshTunnelProcess) return;

    const portInUse = await this._canConnectLocalPort(this.config.tunnelLocalPort);
    if (portInUse) {
      logger.debug(
        `[MySQLCDRFetcher:${this.sourceId}] ` +
        `Reusing existing tunnel on localhost:${this.config.tunnelLocalPort}`
      );
      this._tunnelReady = true;
      return;
    }

    const required = ['sshHost', 'sshUser', 'sshPort', 'sshKeyPath'];
    const missing  = required.filter((key) => !this.config[key]);
    if (missing.length) {
      throw new Error(`SSH tunnel enabled but missing config: ${missing.join(', ')}`);
    }

    const args = [
      '-N',
      '-L', `${this.config.tunnelLocalPort}:${this.config.tunnelRemoteHost}:${this.config.tunnelRemotePort}`,
      '-i', this.config.sshKeyPath,
      '-p', String(this.config.sshPort),
      '-o', 'BatchMode=yes',
      '-o', 'ExitOnForwardFailure=yes',
      '-o', 'StrictHostKeyChecking=no',
      '-o', 'ServerAliveInterval=30',
      '-o', 'ServerAliveCountMax=3',
      `${this.config.sshUser}@${this.config.sshHost}`,
    ];

    const spawnTunnel = () => {
      this._tunnelReady      = false;
      this._sshTunnelProcess = spawn('ssh', args, {
        stdio: ['ignore', 'ignore', 'pipe'],
      });

      this._sshTunnelProcess.stderr.on('data', (chunk) => {
        const msg = String(chunk || '').trim();
        if (msg) logger.error(`[MySQLCDRFetcher:${this.sourceId}] SSH tunnel: ${msg}`);
      });

      this._sshTunnelProcess.once('exit', (code) => {
        this._sshTunnelProcess = null;
        this._tunnelReady      = false;

        if (this.started) {
          logger.warn(
            `[MySQLCDRFetcher:${this.sourceId}] SSH tunnel exited ` +
            `(code=${code}), restarting in ${SSH_TUNNEL_RESTART_DELAY / 1000}s...`
          );
          setTimeout(async () => {
            try {
              spawnTunnel();
              await this._waitForTunnelPort();
              this._createPool();
              this._tunnelReady = true;
              logger.debug(
                `[MySQLCDRFetcher:${this.sourceId}] SSH tunnel restored and pool recreated`
              );
            } catch (err) {
              logger.error(
                `[MySQLCDRFetcher:${this.sourceId}] Failed to restore SSH tunnel:`,
                err.message
              );
              notifyAdminError(
                this.sourceId,
                'ssh-tunnel-restore',
                'CDR fetcher: SSH tunnel down',
                `The SSH tunnel to the CDR source exited (code=${code}) and could not be restored: ` +
                `${err.message}. CDR syncing is paused until this is fixed.`,
                { exitCode: code, error: err.message }
              ).catch(() => {});
            }
          }, SSH_TUNNEL_RESTART_DELAY);
        }
      });
    };

    spawnTunnel();
    await this._waitForTunnelPort();
    this._tunnelReady = true;
    logger.debug(
      `[MySQLCDRFetcher:${this.sourceId}] ` +
      `SSH tunnel ready on localhost:${this.config.tunnelLocalPort}`
    );
  }

  async _poll() {
    const now = Date.now();

    if (this.running) {
      logger.warn(`[MySQLCDRFetcher:${this.sourceId}] Skipped — previous poll still running`);
      return;
    }
    if (this.lastRunAt && (now - this.lastRunAt) < MIN_POLL_GAP_MS) return;
    if (!this._tunnelReady) {
      logger.warn(`[MySQLCDRFetcher:${this.sourceId}] Skipped — SSH tunnel not ready`);
      return;
    }

    this.running   = true;
    this.lastRunAt = now;

    try {
      await this._fetchAndInsert();
    } catch (err) {
      logger.error(`[MySQLCDRFetcher:${this.sourceId}] Poll error:`, err.message);
      await notifyAdminError(
        this.sourceId,
        'poll-fatal',
        'CDR fetcher: poll cycle failed',
        `The CDR sync poll for source ${this.sourceId} failed unexpectedly: ${err.message}. ` +
        `It will be retried on the next scheduled poll.`,
        { error: err.message }
      );
    } finally {
      this.running = false;
    }
  }

  async _fetchAndInsert() {
    const startedAt = Date.now();
    const sourceId  = this.sourceId;
    const pool      = this.pool;

    // Load the single global cursor (highest flowno already stored).
    const globalCursor = await getGlobalCheckpoint(sourceId);

    // ── Discover which tables actually have new rows above the cursor ─────────
    // getActiveTables:
    //   1. Lists all e_cdr_YYYYMMDD tables from information_schema (sorted oldest-first).
    //   2. Fetches MAX(flowno) per table in one UNION query.
    //   3. Filters to only tables where MAX(flowno) > globalCursor.
    let tables;
    try {
      tables = await getActiveTables(pool, sourceId, globalCursor);
    } catch (err) {
      logger.error(
        `[MySQLCDRFetcher:${sourceId}] Failed to discover active tables: ${err.message}`
      );
      await notifyAdminError(
        sourceId,
        'discover-tables',
        'CDR fetcher: table discovery failed',
        `Could not list active CDR tables for source ${sourceId}: ${err.message}. This poll cycle ` +
        `was skipped entirely; it will retry next cycle.`,
        { error: err.message }
      );
      return;
    }

    if (!tables.length) {
      logger.debug(
        `[MySQLCDRFetcher:${sourceId}] No new rows above cursor ${globalCursor}`
      );
    }

    logger.debug(
      `[MySQLCDRFetcher:${sourceId}] Active tables: [${tables.join(', ')}] | cursor=${globalCursor}`
    );

    let highestSeen   = globalCursor;
    let totalFetched  = 0;
    let totalInserted = 0;
    const pollErrors  = [];
    let remainingBudget = MAX_ROWS_PER_POLL;
    let cappedThisPoll  = false;

    // Process tables oldest-first. Thread highestSeen between tables so each
    // subsequent table starts from the cursor left by the previous one.
    // Each table is wrapped individually so that one table's failure doesn't
    // stop the loop or prevent the checkpoint advance for tables that DID
    // succeed earlier in this same poll.
    //
    // remainingBudget is also threaded across tables so a large backlog
    // (e.g. 3000+ completed calls after downtime) is spread across several
    // poll cycles instead of being drained in one long-running poll.
    for (const tableName of tables) {
      if (remainingBudget <= 0) {
        cappedThisPoll = true;
        logger.debug(
          `[MySQLCDRFetcher:${sourceId}] Per-poll row budget (${MAX_ROWS_PER_POLL}) reached — ` +
          `deferring remaining table(s) [${tables.slice(tables.indexOf(tableName)).join(', ')}] to next poll`
        );
        break;
      }

      let result;
      try {
        result = await fetchAndInsertTable(pool, sourceId, tableName, highestSeen, remainingBudget);
      } catch (err) {
        logger.error(
          `[MySQLCDRFetcher:${sourceId}] Unexpected error processing ${tableName}, ` +
          `continuing with remaining tables:`,
          err.message
        );
        pollErrors.push({ tableName, message: err.message });
        await notifyAdminError(
          sourceId,
          `table-processing:${tableName}`,
          'CDR fetcher: table processing failed',
          `Unexpected error while processing ${tableName}: ${err.message}. Skipped for this poll; ` +
          `checkpoint progress from other tables already processed this cycle is preserved.`,
          { tableName, error: err.message }
        );
        continue;
      }

      if (!result) continue;

      totalFetched     += result.fetched;
      totalInserted    += result.inserted;
      remainingBudget  -= result.fetched;

      if (result.highestCompletedFlowno > highestSeen) {
        highestSeen = result.highestCompletedFlowno;
      }

      if (result.budgetExhausted) {
        cappedThisPoll = true;
        // This table itself still has more completed rows above highestSeen
        // (we just stopped fetching them for budget reasons) — no need to
        // keep going to other tables this cycle either.
        break;
      }
    }

    // ── Resolve Phase B for consumed (non-active) tables ───────────────────────
    // These are tables that have entries in pending_cdrs but their MAX(flowno)
    // is now <= globalCursor, so they no longer appear in getActiveTables.
    // Without this, their pending entries would be stranded forever.
    //
    // Skipped if the row budget was already used up this cycle, to keep total
    // poll duration bounded — it simply runs on the next poll instead.
    if (cappedThisPoll) {
      logger.debug(
        `[MySQLCDRFetcher:${sourceId}] Skipping orphan Phase B resolution this poll ` +
        `(row budget already used) — will run next poll`
      );
    } else {
    try {
      const PendingCDR = require('../models/PendingCDR');
      const activeSet  = new Set(tables);

      const pendingTableRows = await PendingCDR.findAll({
        attributes: ['table_name'],
        where:      { source_id: sourceId },
        group:      ['table_name'],
        raw:        true,
      });

      const orphanTables = pendingTableRows
        .map(r => r.table_name)
        .filter(t => !activeSet.has(t));

      if (orphanTables.length) {
        logger.debug(
          `[MySQLCDRFetcher:${sourceId}] Resolving Phase B for ${orphanTables.length} ` +
          `consumed table(s) with stranded pending entries: [${orphanTables.join(', ')}]`
        );
        for (const tableName of orphanTables) {
          try {
            const { recovered } = await resolvePendingForTable(pool, sourceId, tableName);
            totalInserted += recovered;
          } catch (err) {
            logger.error(
              `[MySQLCDRFetcher:${sourceId}] Error resolving orphan pending entries for ${tableName}:`,
              err.message
            );
            pollErrors.push({ tableName, message: err.message });
            await notifyAdminError(
              sourceId,
              `orphan-phaseb:${tableName}`,
              'CDR fetcher: stranded pending CDRs unresolved',
              `Failed to resolve stranded pending_cdrs entries for consumed table ${tableName}: ` +
              `${err.message}. Will retry on a later poll.`,
              { tableName, error: err.message }
            );
          }
        }
      }
    } catch (err) {
      logger.error(
        `[MySQLCDRFetcher:${sourceId}] Error resolving orphan pending entries:`,
        err.message
      );
      pollErrors.push({ tableName: '(orphan-discovery)', message: err.message });
      await notifyAdminError(
        sourceId,
        'orphan-discovery',
        'CDR fetcher: could not check for stranded pending CDRs',
        `Failed to look up which consumed tables still have pending_cdrs entries: ${err.message}.`,
        { error: err.message }
      );
    }
    }

    if (highestSeen > globalCursor) {
      await saveGlobalCheckpoint(sourceId, highestSeen);
      logger.debug(
        `[MySQLCDRFetcher:${sourceId}] Global checkpoint advanced ` +
        `${globalCursor} → ${highestSeen}`
      );
    }

    const durationMs = Date.now() - startedAt;

    if (totalInserted > 0) {
      logger.debug(
        `[MySQLCDRFetcher:${sourceId}] ` +
        `Fetched ${totalFetched} row(s), inserted ${totalInserted} NEW in ${durationMs}ms`
      );
    } else if (totalFetched > 0) {
      logger.debug(
        `[MySQLCDRFetcher:${sourceId}] ` +
        `Fetched ${totalFetched} row(s), 0 new (all already stored) in ${durationMs}ms`
      );
    } else {
      logger.debug(
        `[MySQLCDRFetcher:${sourceId}] No new completed rows above cursor ${globalCursor}`
      );
    }

    if (cappedThisPoll) {
      logger.debug(
        `[MySQLCDRFetcher:${sourceId}] Per-poll row budget (${MAX_ROWS_PER_POLL}) reached — ` +
        `remaining backlog will continue over the next poll(s), cursor is at ${highestSeen}`
      );
    }

    // Admin-only, throttled roll-up notification for this poll cycle.
    // (Replaces the old "sync complete" success notification — admins only
    // need to hear from this fetcher when something needed their attention.)
    if (pollErrors.length > 0) {
      await notifyAdminError(
        sourceId,
        'poll-summary',
        `CDR fetcher: ${pollErrors.length} table(s) had errors this poll`,
        `During this poll for source ${sourceId}, ${pollErrors.length} table(s) hit errors and were ` +
        `skipped or partially processed: ` +
        pollErrors.map(e => `${e.tableName} (${e.message})`).join('; ') +
        `. See server logs for full detail.`,
        { errorCount: pollErrors.length, tables: pollErrors.map(e => e.tableName) }
      );
    }
  }
}

module.exports = { MySQLCDRFetcher, fetchAndInsertTable, resolvePendingForTable };