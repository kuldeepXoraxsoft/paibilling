'use strict';

const { DataTypes } = require('sequelize');
const sequelize = require('./db');

const VALID_EVENT_TYPES = [
  'CUSTOMER_INVOICE_CREATED',
  'CUSTOMER_INVOICE_REVERSED',
  'VENDOR_INVOICE_CREATED',
  'VENDOR_INVOICE_REVERSED',
  'CUSTOMER_PAYMENT_RECEIVED',
  'CUSTOMER_PAYMENT_REVERSED',
  'VENDOR_PAYMENT_SENT',
  'VENDOR_PAYMENT_REVERSED',
  'CDR_AGGREGATION',
];

const AccountExposureAudit = sequelize.define(
  'AccountExposureAudit',
  {
    id:          { type: DataTypes.BIGINT,      primaryKey: true, autoIncrement: true },
    accountId:   { type: DataTypes.STRING(100), allowNull: false },
    eventType:   { type: DataTypes.ENUM(...VALID_EVENT_TYPES), allowNull: false },
    referenceId: { type: DataTypes.STRING(200), allowNull: true },

    deltaAr:               { type: DataTypes.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
    deltaAp:               { type: DataTypes.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
    deltaUnbilledCustomer: { type: DataTypes.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
    deltaUnbilledVendor:   { type: DataTypes.DECIMAL(18, 4), defaultValue: 0, allowNull: false },

    balanceAfterAr:               { type: DataTypes.DECIMAL(18, 4), allowNull: false },
    balanceAfterAp:               { type: DataTypes.DECIMAL(18, 4), allowNull: false },
    balanceAfterUnbilledCustomer: { type: DataTypes.DECIMAL(18, 4), allowNull: false },
    balanceAfterUnbilledVendor:   { type: DataTypes.DECIMAL(18, 4), allowNull: false },

    cdrCount: { type: DataTypes.INTEGER, allowNull: true },
    metadata: { type: DataTypes.JSONB,   allowNull: true },
  },
  {
    tableName: 'account_exposure_audit',
    timestamps: true,
    updatedAt:  false,  // audit rows are immutable — createdAt only
    indexes: [
      { fields: ['accountId', 'createdAt'] },
      { fields: ['eventType'] },
      { fields: ['referenceId'] },
    ],
  }
);

module.exports = AccountExposureAudit;