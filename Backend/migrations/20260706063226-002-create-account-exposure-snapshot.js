"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("account_exposure_snapshot", {
      id: {
        type:          Sequelize.INTEGER,
        primaryKey:    true,
        autoIncrement: true,
      },
      accountId: {
        type:      Sequelize.STRING(100),
        allowNull: false,
      },
      snapshotDate: {
        type:      Sequelize.DATEONLY,
        allowNull: false,
      },
      arExposure: {
        type:         Sequelize.DECIMAL(18, 4),
        defaultValue: 0,
        allowNull:    false,
      },
      apExposure: {
        type:         Sequelize.DECIMAL(18, 4),
        defaultValue: 0,
        allowNull:    false,
      },
      unbilledCustomerUsage: {
        type:         Sequelize.DECIMAL(18, 4),
        defaultValue: 0,
        allowNull:    false,
      },
      unbilledVendorUsage: {
        type:         Sequelize.DECIMAL(18, 4),
        defaultValue: 0,
        allowNull:    false,
      },
      createdAt: {
        type:         Sequelize.DATE,
        allowNull:    false,
        defaultValue: Sequelize.literal("NOW()"),
      },
      updatedAt: {
        type:         Sequelize.DATE,
        allowNull:    false,
        defaultValue: Sequelize.literal("NOW()"),
      },
    });

    // Prevents duplicate snapshot if nightly job runs twice
    await queryInterface.addIndex(
      "account_exposure_snapshot",
      ["accountId", "snapshotDate"],
      { name: "idx_snapshot_account_date", unique: true }
    );

    await queryInterface.addIndex(
      "account_exposure_snapshot",
      ["snapshotDate"],
      { name: "idx_snapshot_date" }
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable("account_exposure_snapshot");
  },
};