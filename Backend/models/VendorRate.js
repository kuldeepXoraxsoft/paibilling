"use strict";

const { DataTypes } = require("sequelize");
const sequelize = require("./db");
const Account = require("./Account");
const User = require("./User");

const VendorRate = sequelize.define(
  "VendorRate",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },

    accountId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: Account, key: "id" },
    },

    trunk: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },

    destination: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },

    areaPrefix: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },

    areaName: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },

    rate: {
      type: DataTypes.DECIMAL(15, 7),
      allowNull: false,
      defaultValue: 0,
    },

    initialIncrement: {
      type: DataTypes.INTEGER,
      defaultValue: 1,
    },

    subsequentIncrement: {
      type: DataTypes.INTEGER,
      defaultValue: 1,
    },

    effectiveDate: {
      type: DataTypes.DATEONLY,
      allowNull: false,
    },

    fileReference: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    cutoffDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
      comment: "Set when a 'replace' upload stamps a current rate as archived at this cutoff",
    },
    createdBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: User, key: "id" },
    },

    updatedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: User, key: "id" },
    },
    sent: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
  },
  {
    tableName: "vendor_rates",
    timestamps: true,
    indexes: [
      { fields: ["accountId", "trunk"] },
      { fields: ["accountId", "trunk", "areaPrefix"] },
      {
        unique: true,
        fields: ["accountId", "trunk", "areaPrefix", "effectiveDate"],
      },
    ],
  }
);

VendorRate.belongsTo(Account, { foreignKey: "accountId", as: "account" });
VendorRate.belongsTo(User, { foreignKey: "createdBy", as: "creator" });
VendorRate.belongsTo(User, { foreignKey: "updatedBy", as: "updater" });

module.exports = VendorRate;