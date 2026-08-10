"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("vendor_rates", {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },

      accountId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "accounts", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "RESTRICT",
      },

      trunk: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },

      destination: {
        type: Sequelize.STRING(255),
        allowNull: true,
      },

      areaPrefix: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },

      areaName: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },

      rate: {
        type: Sequelize.DECIMAL(15, 7),
        allowNull: false,
        defaultValue: 0,
      },

      initialIncrement: {
        type: Sequelize.INTEGER,
        defaultValue: 60,
      },

      subsequentIncrement: {
        type: Sequelize.INTEGER,
        defaultValue: 60,
      },

      effectiveDate: {
        type: Sequelize.DATEONLY,
        allowNull: false,
      },

      fileReference: {
        type: Sequelize.STRING(500),
        allowNull: true,
      },

      cutoffDate: {
        type: Sequelize.DATEONLY,
        allowNull: true,
        comment: "Set when a 'replace' upload stamps a current rate as archived at this cutoff",
      },

      createdBy: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: "Users", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },

      updatedBy: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: "Users", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },

      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
    });

    await queryInterface.addIndex("vendor_rates", ["accountId", "trunk"], {
      name: "vendor_rates_account_trunk_idx",
    });

    await queryInterface.addIndex("vendor_rates", ["accountId", "trunk", "areaPrefix"], {
      name: "vendor_rates_account_trunk_prefix_idx",
    });

    await queryInterface.addIndex(
      "vendor_rates",
      ["accountId", "trunk", "areaPrefix", "effectiveDate"],
      {
        name: "vendor_rates_account_trunk_prefix_effdate_unique",
        unique: true,
      }
    );
  },

  async down(queryInterface /*, Sequelize */) {
    await queryInterface.dropTable("vendor_rates");
  },
};