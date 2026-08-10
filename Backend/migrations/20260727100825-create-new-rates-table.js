"use strict";


module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("customer_rates", {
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

    await queryInterface.addIndex("customer_rates", ["accountId", "trunk"], {
      name: "customer_rates_account_trunk_idx",
    });

    await queryInterface.addIndex("customer_rates", ["accountId", "trunk", "areaPrefix"], {
      name: "customer_rates_account_trunk_prefix_idx",
    });

    // Doubles as the "latest row <= a given date" lookup index AND enforces
    // the business rule that only one rate can exist per prefix per day.
    await queryInterface.addIndex(
      "customer_rates",
      ["accountId", "trunk", "areaPrefix", "effectiveDate"],
      {
        name: "customer_rates_account_trunk_prefix_effdate_unique",
        unique: true,
      }
    );
  },

  async down(queryInterface /*, Sequelize */) {
    await queryInterface.dropTable("customer_rates");
  },
};