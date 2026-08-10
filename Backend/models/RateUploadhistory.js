"use strict";

const { DataTypes } = require("sequelize");
const sequelize = require("../config/db");

const RateUploadHistory = sequelize.define(
  "RateUploadHistory",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    accountId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    rateType: {
      type: DataTypes.ENUM("customer", "vendor"),
      allowNull: false,
    },
    trunk: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    originalFileName: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    fileHash: {
      type: DataTypes.STRING(64),
      allowNull: true,
    },
    storedFilePath: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    fileSizeBytes: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    fileDeleted: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    status: {
      type: DataTypes.ENUM("success", "partial", "failed"),
      allowNull: false,
    },
    createdCount: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    unchangedCount: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    failedCount: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    rowErrors: {
      type: DataTypes.JSONB,
      allowNull: true,
    },
    uploadedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  },
  {
    tableName: "rate_upload_history",
    timestamps: true,
  },
);

module.exports = RateUploadHistory;