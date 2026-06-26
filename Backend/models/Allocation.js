const Invoice = require('./Invoice');
const InvoiceItem = require('./InvoiceItem');
const Payment = require('./Payment');
const Account = require('./Account');

// Invoice associations
Invoice.hasMany(InvoiceItem, {
  foreignKey: 'invoiceId',
  as: 'items',
  onDelete: 'CASCADE'
});

Invoice.belongsTo(Account, {
  foreignKey: 'customerCode',
  targetKey: 'customerCode',
  as: 'customer',
  constraints: false
});

// InvoiceItem associations
InvoiceItem.belongsTo(Invoice, {
  foreignKey: 'invoiceId',
  as: 'invoice'
});

// Payment associations
Payment.belongsTo(Account, {
  foreignKey: 'accountId',
  targetKey: 'accountId',
  as: 'customer',
  constraints: false
});

module.exports = {
  Invoice,
  InvoiceItem,
  Payment,
};