"use strict";

/**
 * Adds isAggregated + aggregatedAt to the existing cdrs table.
 *
 * Uses a partial index (WHERE isAggregated = false) so the index stays
 * tiny even with billions of historical CDR rows — only unaggregated
 * rows are indexed, and they drop out once marked true.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("cdrs", "isAggregated", {
      type:         Sequelize.BOOLEAN,
      defaultValue: false,
      allowNull:    false,
    });

    await queryInterface.addColumn("cdrs", "aggregatedAt", {
      type:         Sequelize.DATE,
      allowNull:    true,
      defaultValue: null,
    });

    // Partial index — only live unaggregated rows; drops out after processing
    await queryInterface.sequelize.query(`
      CREATE INDEX idx_cdrs_unaggregated
      ON cdrs ("customeraccount", "agentaccount")
      WHERE "isAggregated" = false
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      `DROP INDEX IF EXISTS idx_cdrs_unaggregated`
    );
    await queryInterface.removeColumn("cdrs", "aggregatedAt");
    await queryInterface.removeColumn("cdrs", "isAggregated");
  },
};
