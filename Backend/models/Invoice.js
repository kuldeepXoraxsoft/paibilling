const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Invoice = sequelize.define('Invoice', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  invoiceNumber: {
    type: DataTypes.STRING(50),
    allowNull: false,
    unique: true,
    comment: 'Unique invoice number (e.g., INV-2024-001)'
  },
  
  customerName: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  customerCode: {
    type: DataTypes.STRING(100)
  },
  customerEmail: {
    type: DataTypes.STRING(255)
  },
  customerAddress: {
    type: DataTypes.TEXT
  },
  customerPhone: {
    type: DataTypes.STRING(50)
  },
  
  // Billing Period
  billingPeriodStart: {
    type: DataTypes.BIGINT,
    allowNull: false,
    comment: 'Unix timestamp in milliseconds'
  },
  billingPeriodEnd: {
    type: DataTypes.BIGINT,
    allowNull: false,
    comment: 'Unix timestamp in milliseconds'
  },
  
  // Invoice Dates
  invoiceDate: {
    type: DataTypes.BIGINT,
    allowNull: false,
    comment: 'Unix timestamp in milliseconds'
  },
  dueDate: {
    type: DataTypes.BIGINT,
    allowNull: false,
    comment: 'Unix timestamp in milliseconds'
  },
  
  // Financial Details
  subtotal: {
    type: DataTypes.DECIMAL(15, 4),
    allowNull: false,
    defaultValue: 0
  },

  totalAmount: {
    type: DataTypes.DECIMAL(15, 4),
    allowNull: false,
    defaultValue: 0
  },
  paidAmount: {
    type: DataTypes.DECIMAL(15, 4),
    defaultValue: 0
  },
  balanceAmount: {
    type: DataTypes.DECIMAL(15, 4),
    defaultValue: 0
  },
  totalCalls: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  
  // Currency
  currency: {
    type: DataTypes.STRING(3),
    defaultValue: 'USD',
    comment: 'ISO 4217 currency code'
  },
  
  // Status
  status: {
    // Keep legacy 'generated' for backward compatibility with older records/flows.
    type: DataTypes.ENUM( 'pending', 'sent', 'paid', 'overdue'),
    defaultValue: 'pending'
  },

  paymentDate: {
    type: DataTypes.BIGINT,
    comment: 'Unix timestamp in milliseconds'
  },
 
  
 
  sentDate: {
    type: DataTypes.BIGINT,
    comment: 'When invoice was sent to customer'
  },
 
}, {
  tableName: 'invoices',
  timestamps: true,
  indexes: [
      { fields: ['invoiceNumber'], unique: true },
    { fields: ['status'] },
    { fields: ['billingPeriodStart', 'billingPeriodEnd'] },
    { fields: ['dueDate'] }
  ]
});

module.exports = Invoice;