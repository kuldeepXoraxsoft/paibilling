"use strict";

/**
 * Data-only migration: copies every rate row out of the old
 * customer_rate_versions + customerrates (blob-per-version) tables into the
 * new flat customer_rates table.
 *
 * Each version's effectiveDate (falling back to its uploadedAt date if
 * effectiveDate was never set on the old system) becomes the effectiveDate
 * for every rate row inside that version.
 *
 * COLLISION HANDLING: if two versions land on the exact same
 * (accountId, trunk, areaPrefix, effectiveDate) — possible since
 * effectiveDate used to be optional/free-form — DISTINCT ON + ORDER BY
 * v."uploadedAt" DESC means the LATER version's row wins automatically;
 * the earlier one is silently dropped by DISTINCT ON. Run migration 1
 * (create table) before this one — it needs the unique constraint to
 * exist for ON CONFLICT DO NOTHING to have something to target.
 */
module.exports = {
  async up(queryInterface /*, Sequelize */) {
    await queryInterface.sequelize.query(`
      INSERT INTO customer_rates
        ("accountId", trunk, destination, "areaPrefix", "areaName", rate,
         "initialIncrement", "subsequentIncrement", "effectiveDate",
         "fileReference", "createdBy", "updatedBy", "createdAt", "updatedAt")
      SELECT DISTINCT ON (
        v."accountId", v.trunk, r."areaPrefix",
        COALESCE(v."effectiveDate"::date, v."uploadedAt"::date)
      )
        v."accountId",
        v.trunk,
        r.destination,
        r."areaPrefix",
        r."areaName",
        r.rate,
        r."initialIncrement",
        r."subsequentIncrement",
        COALESCE(v."effectiveDate"::date, v."uploadedAt"::date) AS "effectiveDate",
        v."fileReference",
        v."uploadedBy",
        v."uploadedBy",
        NOW(),
        NOW()
      FROM customer_rate_versions v
      JOIN customerrates r ON r."versionId" = v.id
      ORDER BY
        v."accountId", v.trunk, r."areaPrefix",
        COALESCE(v."effectiveDate"::date, v."uploadedAt"::date),
        v."uploadedAt" DESC
      ON CONFLICT ("accountId", trunk, "areaPrefix", "effectiveDate") DO NOTHING;
    `);
  },

  async down(queryInterface /*, Sequelize */) {
    // Data-only migration — reversing it means clearing what this
    // migration inserted. This assumes nothing else has been written to
    // customer_rates since (true immediately after running up() in
    // sequence, which is the normal case for `sequelize-cli db:migrate:undo`).
    await queryInterface.sequelize.query(`DELETE FROM customer_rates;`);
  },
};