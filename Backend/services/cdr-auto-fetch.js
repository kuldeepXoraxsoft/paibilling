'use strict';

const mysql     = require('mysql2/promise');
const net       = require('net');
const { spawn } = require('child_process');
const CDR       = require('../models/CDR');
const { createNotification } = require('./notification-service');
const logger = require('../utils/logger');

// ─── Constants ────────────────────────────────────────────────────────────────

const POLL_INTERVAL_MS         = 2 * 60_000;   // 2 minutes
const FETCH_BATCH_SIZE         = Number(process.env.MYSQL_CDR_FETCH_BATCH_SIZE) || 500;
const INSERT_BATCH_SIZE        = Number(process.env.MYSQL_CDR_INSERT_BATCH_SIZE) || 500;
const PENDING_IN_CHUNK_SIZE    = 1_000;
const STARTUP_DELAY_MS         = 5_000;
const MIN_POLL_GAP_MS          = 30_000;
const SSH_TUNNEL_RESTART_DELAY = 5_000;

const FAST_CATCHUP_RETRY_MS = Number(process.env.MYSQL_CDR_CATCHUP_RETRY_MS) || 10_000;

const TABLE_LIST_CACHE_TTL_MS = Number(process.env.MYSQL_CDR_TABLE_LIST_CACHE_MS) || 10 * 60_000;

const MAX_ROWS_PER_POLL = Number(process.env.MYSQL_CDR_MAX_ROWS_PER_POLL) || 1000;

const PRESCAN_ROW_BUDGET_PER_POLL = Number(process.env.MYSQL_CDR_PRESCAN_ROW_BUDGET) || 5000;

const ORPHAN_PENDING_BATCH_LIMIT = 500;

const CURSOR_SAFETY_MARGIN = BigInt(process.env.MYSQL_CDR_CURSOR_SAFETY_MARGIN || 200);

const MAX_ROWS_PER_POLL_HARD_MIN = 1; // guard against MAX_ROWS_PER_POLL=0 misconfig
function parseStartDateEnv(raw) {
  if (isEmptyEnv(raw)) return null;
  const trimmed = String(raw).trim();
  if (!/^\d{8}$/.test(trimmed)) {
    logger.warn(
      `[MySQLCDRFetcher] Ignoring invalid MYSQL_CDR_START_DATE="${raw}" — expected YYYYMMDD format.`
    );
    return null;
  }
  return trimmed;
}

const ACTIVE_WINDOW_DAYS = Number(process.env.MYSQL_CDR_ACTIVE_WINDOW_DAYS) || 3;

function windowCutoffDate(days) {
  if (!days || days <= 0) return null;
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  const y  = d.getUTCFullYear();
  const m  = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${dd}`;
}

// once per poll cycle.
const NOTIFICATION_THROTTLE_MS = 15 * 60_000;  // 15 minutes
const NOTIFICATION_MAP_MAX_SIZE = 1_000;       // crude memory bound for long uptimes

// ─── Checkpoint keys ───────────────────────────────────────────────────────────
const CHECKPOINT_KEY  = 'mysql_cdr_last_flowno';
const DRAINED_KEY     = 'mysql_cdr_table_drained';
const PRESCAN_KEY     = 'mysql_cdr_last_prescan_flowno';
const FLOWNO_SQL_EXPR = 'CAST(flowno AS UNSIGNED)';
const toMs = (v) => (/^[0-9]+$/.test(String(v || "")) ? Number(v) : null);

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
    starttime:            toMs(row.starttime)              ?? null,
    stoptime:             toMs(row.stoptime)                ?? null,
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

async function getTableCheckpoint(sourceId, tableName) {
  const SystemSetting = require('../models/SystemSetting');
  const key = `${CHECKPOINT_KEY}_${sourceId}_${tableName}`;
  const setting = await SystemSetting.findOne({ where: { key }, raw: true });
  return setting ? toBigIntCheckpoint(setting.value) : 0n;
}

async function saveTableCheckpoint(sourceId, tableName, flowno) {
  const SystemSetting = require('../models/SystemSetting');
  const key = `${CHECKPOINT_KEY}_${sourceId}_${tableName}`;
  await SystemSetting.upsert({ key, value: { flowno: flowno.toString() } });
}

// ─── Pre-scan checkpoint helpers ────────────────────────────────────────────

async function getTablePrescanCheckpoint(sourceId, tableName) {
  const SystemSetting = require('../models/SystemSetting');
  const key = `${PRESCAN_KEY}_${sourceId}_${tableName}`;
  const setting = await SystemSetting.findOne({ where: { key }, raw: true });
  return setting ? toBigIntCheckpoint(setting.value) : 0n;
}

async function saveTablePrescanCheckpoint(sourceId, tableName, flowno) {
  const SystemSetting = require('../models/SystemSetting');
  const key = `${PRESCAN_KEY}_${sourceId}_${tableName}`;
  await SystemSetting.upsert({ key, value: { flowno: flowno.toString() } });
}

async function markTableDrained(sourceId, tableName) {
  const SystemSetting = require('../models/SystemSetting');
  const key = `${DRAINED_KEY}_${sourceId}_${tableName}`;
  try {
    await SystemSetting.upsert({ key, value: { drained: true, at: Date.now() } });
  } catch (err) {
    logger.warn(
      `[MySQLCDRFetcher:${sourceId}] Failed to mark ${tableName} as drained: ${err.message}`
    );
  }
}

async function getDrainedTableSet(sourceId, tableNames) {
  if (!tableNames.length) return new Set();
  const SystemSetting = require('../models/SystemSetting');
  const keys = tableNames.map(t => `${DRAINED_KEY}_${sourceId}_${t}`);
  const rows = await SystemSetting.findAll({
    where: { key: keys },
    raw:   true,
  });
  const prefix = `${DRAINED_KEY}_${sourceId}_`;
  return new Set(
    rows
      .filter(r => r.key.startsWith(prefix))
      .map(r => r.key.slice(prefix.length))
  );
}

async function deleteTableCheckpoint(sourceId, tableName) {
  const SystemSetting = require('../models/SystemSetting');
  const checkpointKey = `${CHECKPOINT_KEY}_${sourceId}_${tableName}`;
  const drainedKey     = `${DRAINED_KEY}_${sourceId}_${tableName}`;
  const prescanKey     = `${PRESCAN_KEY}_${sourceId}_${tableName}`;
  try {
    await SystemSetting.destroy({ where: { key: [checkpointKey, drainedKey, prescanKey] } });
  } catch (err) {
    logger.warn(
      `[MySQLCDRFetcher:${sourceId}] Failed to clean up stale checkpoint for ` +
      `dropped table ${tableName}: ${err.message}`
    );
  }
}

// ─── Admin notifications ───────────────────────────────────────────────────────

const _notifiedAt = new Map();

function isMissingTableError(err) {
  return Boolean(err) && (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146);
}

async function notifyAdminError(sourceId, key, title, message, metadata = {}) {
  const throttleKey = `${sourceId}:${key}`;
  const now         = Date.now();
  const last        = _notifiedAt.get(throttleKey) || 0;

  if (now - last < NOTIFICATION_THROTTLE_MS) return;

  if (_notifiedAt.size > NOTIFICATION_MAP_MAX_SIZE) {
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

// ─── Table discovery (cached) ──────────────────────────────────────────────────

const _tableListCache = new Map(); // sourceId -> { tables, at }

async function getOrderedCDRTables(pool, sourceId) {
  const cached = _tableListCache.get(sourceId);
  if (cached && Date.now() - cached.at < TABLE_LIST_CACHE_TTL_MS) {
    return cached.tables;
  }

  const [rows] = await pool.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_name REGEXP '^e_cdr_[0-9]{8}$'
     ORDER BY table_name ASC`
  );
  const tables = rows.map(r => r.table_name || r.TABLE_NAME);
  _tableListCache.set(sourceId, { tables, at: Date.now() });
  return tables;
}

function filterTablesByStartDate(tables, startDate) {
  if (!startDate) return tables;
  return tables.filter(t => t.replace('e_cdr_', '') >= startDate);
}

async function getActiveTables(pool, sourceId, startDate = null) {
  let allTables = await getOrderedCDRTables(pool, sourceId);
  allTables = filterTablesByStartDate(allTables, startDate);

  const windowCutoff = windowCutoffDate(ACTIVE_WINDOW_DAYS);
  if (windowCutoff) {
    const oldCandidates = allTables.filter(t => t.replace('e_cdr_', '') < windowCutoff);

    if (oldCandidates.length) {
      const drainedSet = await getDrainedTableSet(sourceId, oldCandidates);
      const notYetMarked = oldCandidates.filter(t => !drainedSet.has(t));

      if (notYetMarked.length) {
        await Promise.all(notYetMarked.map(t => markTableDrained(sourceId, t)));
        logger.debug(
          `[getActiveTables] Marked ${notYetMarked.length} table(s) outside the ` +
          `${ACTIVE_WINDOW_DAYS}d active window as drained without scanning (no backfill).`
        );
      }

      const beforeCount = allTables.length;
      allTables = allTables.filter(t => t.replace('e_cdr_', '') >= windowCutoff);
      if (allTables.length < beforeCount) {
        logger.debug(
          `[getActiveTables] Rolling window active (${ACTIVE_WINDOW_DAYS}d) — excluded ` +
          `${beforeCount - allTables.length} table(s) outside window.`
        );
      }
    }
  }

  if (!allTables.length) return [];

  const unionSql = allTables
    .map(t => `SELECT '${t}' AS t, MAX(${FLOWNO_SQL_EXPR}) AS mx FROM \`${t}\``)
    .join(' UNION ALL ');

  let maxRows;
  try {
    [maxRows] = await pool.query(unionSql);
  } catch (err) {
    logger.warn(`[getActiveTables] UNION query failed, including all tables: ${err.message}`);
    await notifyAdminError(
      sourceId,
      'active-tables-union',
      'CDR fetcher: table discovery degraded',
      `The bulk MAX(flowno) lookup across ${allTables.length} table(s) failed (${err.message}). ` +
      `Falling back to treating all tables as active, which is slower but won't lose data.`,
      { tableCount: allTables.length, error: err.message }
    );
    const cursors = await Promise.all(allTables.map(t => getTableCheckpoint(sourceId, t)));
    return allTables.map((t, i) => ({ tableName: t, cursor: cursors[i] }));
  }

  const active = [];
  for (const r of maxRows) {
    if (r.mx === null) continue;
    const tableCursor = await getTableCheckpoint(sourceId, r.t);
    if (BigInt(r.mx) > tableCursor) {
      active.push({ tableName: r.t, cursor: tableCursor });
    }
  }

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

async function bulkInsertCDRs(mapped) {
  if (!mapped.length) return 0;

  const filtered = mapped.filter(c => c.flowno);
  if (!filtered.length) return 0;

  let inserted = 0;
  for (let i = 0; i < filtered.length; i += INSERT_BATCH_SIZE) {
    const batch = filtered.slice(i, i + INSERT_BATCH_SIZE);
    try {
      const result = await CDR.bulkCreate(batch, {
        ignoreDuplicates: true,
        validate:         false,
        returning:        true,
      });
      inserted += result.length;
    } catch (err) {
      logger.warn(
        `[bulkInsertCDRs] batch insert failed (${err.message}), retrying ${batch.length} row(s) individually`
      );
      for (const row of batch) {
        try {
          await CDR.create(row, { validate: false });
          inserted += 1;
        } catch (rowErr) {
          if (rowErr.name === 'SequelizeUniqueConstraintError') continue; // already present, fine
          logger.error(
            `[bulkInsertCDRs] dropping row flowno=${row.flowno} source_file=${row.source_file}: ${rowErr.message}`
          );
        }
      }
    }
  }

  return inserted;
}

// ─── Phase B (standalone) ──────────────────────────────────────────────────────

async function resolvePendingForTable(pool, sourceId, tableName) {
  const PendingCDR = require('../models/PendingCDR');
  const sourceTag  = `${sourceId}:${tableName}`;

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
      `clearing its pending_cdrs entries and checkpoint`
    );
    const staleCount = await PendingCDR.count({
      where: { source_id: sourceId, table_name: tableName },
    });
    await PendingCDR.destroy({ where: { source_id: sourceId, table_name: tableName } });
    await deleteTableCheckpoint(sourceId, tableName);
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

/**
 * @param {import('mysql2/promise').Pool} pool
 * @param {string} sourceId
 * @param {string} tableName
 * @param {bigint} tableCursor          - completed-rows checkpoint to resume from
 * @param {number} rowBudget            - max completed rows to fetch this call (Phase A)
 * @param {number} preScanRowBudget     - max ongoing rows to scan for this call (pre-scan).
 *                                        Pass Infinity for a one-off full drain (backfill).
 */
async function fetchAndInsertTable(
  pool,
  sourceId,
  tableName,
  tableCursor,
  rowBudget = Infinity,
  preScanRowBudget = PRESCAN_ROW_BUDGET_PER_POLL,
) {
  try {
    await pool.query(`SELECT 1 FROM \`${tableName}\` LIMIT 1`);
  } catch (err) {
    if (isMissingTableError(err)) {
      await deleteTableCheckpoint(sourceId, tableName);
      return null;
    }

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
  let highestCompletedFlowno = tableCursor;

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

  if (tableMaxFlowno <= tableCursor) {
    logger.debug(
      `[MySQLCDRFetcher:${sourceId}] ${tableName} fully consumed ` +
      `(MAX flowno ${tableMaxFlowno} <= cursor ${tableCursor}), skipping`
    );
    await markTableDrained(sourceId, tableName);
    return { fetched: 0, inserted: 0, highestCompletedFlowno: tableCursor, budgetExhausted: false };
  }

  logger.debug(
    `[MySQLCDRFetcher:${sourceId}] Processing ${tableName} | ` +
    `cursor=${tableCursor} | tableMax=${tableMaxFlowno}`
  );

  // PRE-SCAN — queue ongoing (stoptime=0/NULL) rows into pending_cdrs.
  const prescanStartedAt = Date.now();
  {
    const persistedPrescanCursor = await getTablePrescanCheckpoint(sourceId, tableName);
    let pendingCursor = persistedPrescanCursor > tableCursor ? persistedPrescanCursor : tableCursor;
    const prescanStart = pendingCursor;
    let prescanFetched = 0;

    while (prescanFetched < preScanRowBudget) {
      const pageLimit = Math.min(FETCH_BATCH_SIZE, preScanRowBudget - prescanFetched) || FETCH_BATCH_SIZE;

      let ongoingRows;
      try {
        [ongoingRows] = await pool.query(
          `SELECT flowno FROM \`${tableName}\`
           WHERE ${FLOWNO_SQL_EXPR} > ?
             AND (stoptime IS NULL OR stoptime = 0)
           ORDER BY ${FLOWNO_SQL_EXPR} ASC
           LIMIT ?`,
          [pendingCursor.toString(), pageLimit]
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

      pendingCursor = BigInt(ongoingRows[ongoingRows.length - 1].flowno);
      prescanFetched += ongoingRows.length;

      if (ongoingRows.length < pageLimit) break;
    }

    if (pendingCursor > persistedPrescanCursor) {
      await saveTablePrescanCheckpoint(sourceId, tableName, pendingCursor);
    }

    if (pendingCursor > prescanStart) {
      logger.debug(
        `[MySQLCDRFetcher:${sourceId}] ${tableName}: pre-scan advanced ` +
        `${prescanStart} → ${pendingCursor} (${prescanFetched} ongoing row(s) queued, ` +
        `${Date.now() - prescanStartedAt}ms)`
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE A — fetch all completed rows (stoptime > 0) above tableCursor.
  // ══════════════════════════════════════════════════════════════════════════
  let cursor = tableCursor;
  let budgetExhausted = false;
  const phaseAStartedAt = Date.now();

  while (true) {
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
    const rejected = [];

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

    const lastFlowno = BigInt(rows[rows.length - 1].flowno);
    cursor = lastFlowno;

    if (cursor > highestCompletedFlowno) {
      highestCompletedFlowno = cursor;
    }

    if (rows.length < pageLimit) break;
  }

  if (totalFetched > 0) {
    logger.debug(
      `[MySQLCDRFetcher:${sourceId}] ${tableName}: ` +
      `fetched ${totalFetched}, inserted ${totalInserted}, ` +
      `cursor advanced to ${highestCompletedFlowno} (tableMax=${tableMaxFlowno}, ` +
      `phaseA=${Date.now() - phaseAStartedAt}ms)`
    );
  }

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
      startDate:        parseStartDateEnv(process.env.MYSQL_CDR_START_DATE),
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
      `db=${this.config.database} mysql=${dbAddr} ` +
      `startDate=${this.config.startDate ?? '(none — all tables eligible)'} ` +
      `activeWindowDays=${ACTIVE_WINDOW_DAYS || '(disabled — scanning all eligible tables every poll)'} ` +
      `cursorSafetyMargin=${CURSOR_SAFETY_MARGIN}`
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

  /**
   * @param {boolean} force - bypass MIN_POLL_GAP_MS. Used for the fast
   */
  async _poll(force = false) {
    const now = Date.now();

    if (this.running) {
      logger.warn(`[MySQLCDRFetcher:${this.sourceId}] Skipped — previous poll still running`);
      return;
    }
    if (!force && this.lastRunAt && (now - this.lastRunAt) < MIN_POLL_GAP_MS) return;
    if (!this._tunnelReady) {
      logger.warn(`[MySQLCDRFetcher:${this.sourceId}] Skipped — SSH tunnel not ready`);
      return;
    }

    this.running   = true;
    this.lastRunAt = now;

    let cappedThisPoll = false;
    try {
      cappedThisPoll = await this._fetchAndInsert();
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

    // Backlog day: don't wait for the next scheduled poll, retry soon.
    if (cappedThisPoll) {
      logger.debug(
        `[MySQLCDRFetcher:${this.sourceId}] Row budget hit — retrying in ` +
        `${FAST_CATCHUP_RETRY_MS / 1000}s instead of waiting for the next scheduled poll`
      );
      setTimeout(() => this._poll(true), FAST_CATCHUP_RETRY_MS);
    }
  }

  /** @returns {Promise<boolean>} true if this poll hit its row budget (backlog) */
  async _fetchAndInsert() {
    const startedAt = Date.now();
    const sourceId  = this.sourceId;
    const pool      = this.pool;

    let activeTables;
    try {
      activeTables = await getActiveTables(pool, sourceId, this.config.startDate);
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
      return false;
    }

    if (!activeTables.length) {
      logger.debug(`[MySQLCDRFetcher:${sourceId}] No new rows in any table`);
    }

    logger.debug(
      `[MySQLCDRFetcher:${sourceId}] Active tables: ` +
      `[${activeTables.map(a => `${a.tableName}@${a.cursor}`).join(', ')}]`
    );

    let totalFetched    = 0;
    let totalInserted   = 0;
    const pollErrors    = [];
    let remainingBudget = Math.max(MAX_ROWS_PER_POLL, MAX_ROWS_PER_POLL_HARD_MIN);
    let cappedThisPoll  = false;

    for (const { tableName, cursor } of activeTables) {
      if (remainingBudget <= 0) {
        cappedThisPoll = true;
        logger.debug(
          `[MySQLCDRFetcher:${sourceId}] Per-poll row budget (${MAX_ROWS_PER_POLL}) reached — ` +
          `deferring remaining table(s) to next poll`
        );
        break;
      }

      let result;
      try {
        result = await fetchAndInsertTable(pool, sourceId, tableName, cursor, remainingBudget);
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

      totalFetched    += result.fetched;
      totalInserted   += result.inserted;
      remainingBudget -= result.fetched;

      const safeCheckpoint = result.highestCompletedFlowno > CURSOR_SAFETY_MARGIN
        ? result.highestCompletedFlowno - CURSOR_SAFETY_MARGIN
        : 0n;
      const nextCheckpoint = safeCheckpoint > cursor ? safeCheckpoint : cursor;

      if (nextCheckpoint > cursor) {
        await saveTableCheckpoint(sourceId, tableName, nextCheckpoint);
        logger.debug(
          `[MySQLCDRFetcher:${sourceId}] ${tableName} checkpoint advanced ` +
          `${cursor} → ${nextCheckpoint} (highest seen ${result.highestCompletedFlowno}, ` +
          `margin ${CURSOR_SAFETY_MARGIN})`
        );
      }

      if (result.budgetExhausted) {
        cappedThisPoll = true;
        break;
      }
    }

    try {
      const PendingCDR = require('../models/PendingCDR');
      const activeSet  = new Set(activeTables.map(a => a.tableName));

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

        let orphanBudget = ORPHAN_PENDING_BATCH_LIMIT;

        for (const tableName of orphanTables) {
          if (orphanBudget <= 0) {
            logger.debug(
              `[MySQLCDRFetcher:${sourceId}] Orphan pending resolution budget ` +
              `(${ORPHAN_PENDING_BATCH_LIMIT}) reached — remaining orphan table(s) ` +
              `[${orphanTables.slice(orphanTables.indexOf(tableName)).join(', ')}] deferred to next poll`
            );
            break;
          }
          try {
            const { recovered } = await resolvePendingForTable(pool, sourceId, tableName);
            totalInserted += recovered;
            orphanBudget -= Math.max(recovered, 1);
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
        `[MySQLCDRFetcher:${sourceId}] No new completed rows this poll`
      );
    }

    if (cappedThisPoll) {
      logger.debug(
        `[MySQLCDRFetcher:${sourceId}] Per-poll row budget (${MAX_ROWS_PER_POLL}) reached — ` +
        `remaining backlog will continue over the next poll(s)`
      );
    }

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

    return cappedThisPoll;
  }
}

module.exports = { MySQLCDRFetcher, fetchAndInsertTable, resolvePendingForTable, bulkInsertCDRs };