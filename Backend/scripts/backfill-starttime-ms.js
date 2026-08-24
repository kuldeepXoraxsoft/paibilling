// scripts/backfillStarttimeMs.js
const { QueryTypes } = require('sequelize');
const sequelize = require('../models/db');

const BATCH_SIZE = 5000;
const SLEEP_MS = 200;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function backfill() {
  let totalUpdated = 0;
  let round = 0;

  while (true) {
    round++;
    const result = await sequelize.query(
      `
      UPDATE cdrs
      SET starttime_ms = CASE WHEN starttime ~ '^[0-9]+$' THEN starttime::bigint ELSE NULL END,
          stoptime_ms  = CASE WHEN stoptime  ~ '^[0-9]+$' THEN stoptime::bigint  ELSE NULL END
      WHERE id IN (
        SELECT id FROM cdrs
        WHERE starttime_ms IS NULL
        LIMIT :batchSize
      )
      `,
      { replacements: { batchSize: BATCH_SIZE }, type: QueryTypes.UPDATE },
    );

    const updatedCount = result[1]?.rowCount ?? result[1] ?? 0;
    totalUpdated += updatedCount;
    console.log(`Round ${round}: updated ${updatedCount} (total: ${totalUpdated})`);

    if (updatedCount === 0) break;
    await sleep(SLEEP_MS);
  }

  console.log(`Backfill complete. Total: ${totalUpdated}`);
  process.exit(0);
}

backfill().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});