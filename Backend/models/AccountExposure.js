'use strict';

const { DataTypes } = require('sequelize');
const sequelize = require('./db');

const AccountExposure = sequelize.define(
  'AccountExposure',
  {
    id:        { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    accountId: { type: DataTypes.STRING(100), allowNull: false, unique: true },

    arExposure:             { type: DataTypes.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
    apExposure:             { type: DataTypes.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
    unbilledCustomerUsage:  { type: DataTypes.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
    unbilledVendorUsage:    { type: DataTypes.DECIMAL(18, 4), defaultValue: 0, allowNull: false },

    lastUsageAggregationAt: { type: DataTypes.DATE, allowNull: true, defaultValue: null },
  },
  {
    tableName: 'account_exposure',
    timestamps: true,
    indexes: [{ unique: true, fields: ['accountId'] }],
  }
);

module.exports = AccountExposure;