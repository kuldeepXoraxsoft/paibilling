"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("customer_rate_versions", {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },

      accountId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "accounts",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },

      trunk: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },

      effectiveDate: {
        type: Sequelize.DATE,
      },

      uploadedAt: {
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn("NOW"),
      },

      uploadedBy: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },

      fileReference: {
        type: Sequelize.STRING(500),
      },

      isActive: {
        type: Sequelize.BOOLEAN,
        defaultValue: true,
      },

      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },

      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });

    await queryInterface.addIndex("customer_rate_versions", ["accountId"]);
    await queryInterface.addIndex("customer_rate_versions", [
      "accountId",
      "trunk",
    ]);
    await queryInterface.addIndex("customer_rate_versions", ["isActive"]);

    await queryInterface.addIndex(
      "customer_rate_versions",
      ["accountId", "trunk", "uploadedAt"],
      {
        unique: true,
        name: "customer_rate_versions_unique_version",
      }
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable("customer_rate_versions");
  },
};