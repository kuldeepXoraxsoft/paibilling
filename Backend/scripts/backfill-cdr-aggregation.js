"use strict";

const { runAggregation } = require("../workers/cdrAggregationWorker");

const START_TIME = Date.now();

async function backfillCdrAggregation() {
  console.log("Starting CDR aggregation backfill — this will run in a tight loop");
  console.log("until every historical CDR is processed (isAggregated = true).\n");

  let totalProcessed = 0;
  let totalAccounts = 0;
  let totalUnmatched = 0;
  let round = 0;

  while (true) {
    round++;
    const roundStart = Date.now();

    const result = await runAggregation();

    const roundDuration = ((Date.now() - roundStart) / 1000).toFixed(1);

    if (result.processed === 0) {
      console.log(`Round ${round}: nothing left to process. Backfill complete.`);
      break;
    }

    totalProcessed += result.processed;
    totalAccounts += result.accounts;
    totalUnmatched += result.unmatched;

    console.log(
      `Round ${round}: processed ${result.processed} CDR(s), ` +
      `${result.accounts} account(s) touched, ${result.unmatched} unmatched ` +
      `(${roundDuration}s)`
    );
  }

  const totalDuration = ((Date.now() - START_TIME) / 1000 / 60).toFixed(1);

  console.log(`\n=== Backfill Summary ===`);
  console.log(`Total CDRs processed: ${totalProcessed}`);
  console.log(`Total account-touches: ${totalAccounts}`);
  console.log(`Total unmatched CDRs: ${totalUnmatched}`);
  console.log(`Total time: ${totalDuration} minutes`);

  process.exit(0);
}

backfillCdrAggregation().catch((err) => {
  console.error("Backfill script crashed:", err);
  process.exit(1);
});