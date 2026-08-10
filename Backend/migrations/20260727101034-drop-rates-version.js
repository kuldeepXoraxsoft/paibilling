"use strict";

module.exports = {
  async up(queryInterface /*, Sequelize */) {
    await queryInterface.sequelize.query(`DROP TABLE IF EXISTS customerrates CASCADE;`);
    await queryInterface.sequelize.query(`DROP TABLE IF EXISTS customer_rate_versions CASCADE;`);
  },

  async down(queryInterface, Sequelize) {
    console.warn(
      "[migration] down() for drop-old-rate-version-tables recreates empty " +
        "table shells only — it does NOT restore the dropped data. Restore " +
        "from a backup if you need the old rows back."
    );

    await queryInterface.createTable("customer_rate_versions", {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      accountId: { type: Sequelize.INTEGER, allowNull: false },
      trunk: { type: Sequelize.STRING(255), allowNull: false },
      effectiveDate: { type: Sequelize.DATE, allowNull: true },
      uploadedAt: { type: Sequelize.DATE, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
      uploadedBy: { type: Sequelize.INTEGER, allowNull: true },
      fileReference: { type: Sequelize.STRING(500) },
      isActive: { type: Sequelize.BOOLEAN, defaultValue: true },
      createdAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
      updatedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
    });

    await queryInterface.createTable("customerrates", {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      versionId: { type: Sequelize.INTEGER, allowNull: false },
      destination: { type: Sequelize.STRING(255), allowNull: false },
      areaPrefix: { type: Sequelize.STRING(100), allowNull: false },
      areaName: { type: Sequelize.STRING(255), allowNull: false },
      rate: { type: Sequelize.DECIMAL(15, 7), allowNull: false, defaultValue: 0 },
      initialIncrement: { type: Sequelize.INTEGER, defaultValue: 60 },
      subsequentIncrement: { type: Sequelize.INTEGER, defaultValue: 60 },
      createdAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
      updatedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
    });
  },
};