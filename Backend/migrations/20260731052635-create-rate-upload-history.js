"use strict";

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable("rate_upload_history", {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      accountId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "accounts", key: "id" },
        onDelete: "CASCADE",
      },
      rateType: {
        type: Sequelize.ENUM("customer", "vendor"),
        allowNull: false,
      },
      trunk: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      originalFileName: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      fileHash: {
        type: Sequelize.STRING(64),
        allowNull: true,
      },
      storedFilePath: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      fileSizeBytes: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      fileDeleted: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      status: {
        type: Sequelize.ENUM("success", "partial", "failed"),
        allowNull: false,
      },
      createdCount: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      unchangedCount: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      failedCount: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      rowErrors: {
        type: Sequelize.JSONB,
        allowNull: true,
      },
      uploadedBy: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: "Users", key: "id" },
        onDelete: "SET NULL",
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("now"),
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("now"),
      },
    });

    await queryInterface.addIndex("rate_upload_history", {
      fields: ["accountId", "trunk", "createdAt"],
      name: "idx_rate_upload_history_account_trunk",
    });
    await queryInterface.addIndex("rate_upload_history", {
      fields: ["status"],
      name: "idx_rate_upload_history_status",
    });
    await queryInterface.addIndex("rate_upload_history", {
      fields: ["uploadedBy"],
      name: "idx_rate_upload_history_uploaded_by",
    });
    await queryInterface.addIndex("rate_upload_history", {
      fields: ["fileHash"],
      name: "idx_rate_upload_history_file_hash",
    });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable("rate_upload_history");
  },
};