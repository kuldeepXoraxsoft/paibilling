'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await Promise.all([
      queryInterface.removeColumn('invoices', 'customerGatewayId'),
      queryInterface.removeColumn('invoices', 'taxRate'),
      queryInterface.removeColumn('invoices', 'taxAmount'),
      queryInterface.removeColumn('invoices', 'discountAmount'),
      queryInterface.removeColumn('invoices', 'adjustmentAmount'),
      queryInterface.removeColumn('invoices', 'paymentMethod'),
      queryInterface.removeColumn('invoices', 'paymentReference'),
      queryInterface.removeColumn('invoices', 'notes'),
      queryInterface.removeColumn('invoices', 'customerNotes'),
      queryInterface.removeColumn('invoices', 'termsAndConditions'),
      queryInterface.removeColumn('invoices', 'generatedBy'),
      queryInterface.removeColumn('invoices', 'viewedDate'),
      queryInterface.removeColumn('invoices', 'isRecurring'),
      queryInterface.removeColumn('invoices', 'recurringPeriod'),
      queryInterface.removeColumn('invoices', 'pdfPath'),
    ]);

    // ENUM update separately if using Postgres
  },

  async down(queryInterface, Sequelize) {
    await Promise.all([
      queryInterface.addColumn('invoices', 'customerGatewayId', {
        type: Sequelize.STRING(100),
        allowNull: false,
      }),

      queryInterface.addColumn('invoices', 'taxRate', {
        type: Sequelize.DECIMAL(5, 2),
        defaultValue: 0,
      }),

      queryInterface.addColumn('invoices', 'taxAmount', {
        type: Sequelize.DECIMAL(15, 4),
        defaultValue: 0,
      }),

      queryInterface.addColumn('invoices', 'discountAmount', {
        type: Sequelize.DECIMAL(15, 4),
        defaultValue: 0,
      }),

      queryInterface.addColumn('invoices', 'adjustmentAmount', {
        type: Sequelize.DECIMAL(15, 4),
        defaultValue: 0,
      }),

      queryInterface.addColumn('invoices', 'paymentMethod', {
        type: Sequelize.STRING(50),
      }),

      queryInterface.addColumn('invoices', 'paymentReference', {
        type: Sequelize.STRING(255),
      }),

      queryInterface.addColumn('invoices', 'notes', {
        type: Sequelize.TEXT,
      }),

      queryInterface.addColumn('invoices', 'customerNotes', {
        type: Sequelize.TEXT,
      }),

      queryInterface.addColumn('invoices', 'termsAndConditions', {
        type: Sequelize.TEXT,
      }),

      queryInterface.addColumn('invoices', 'generatedBy', {
        type: Sequelize.INTEGER,
      }),

      queryInterface.addColumn('invoices', 'viewedDate', {
        type: Sequelize.BIGINT,
      }),

      queryInterface.addColumn('invoices', 'isRecurring', {
        type: Sequelize.BOOLEAN,
        defaultValue: false,
      }),

      queryInterface.addColumn('invoices', 'recurringPeriod', {
        type: Sequelize.ENUM(
          'daily',
          'weekly',
          'monthly',
          'quarterly',
          'yearly'
        ),
      }),

      queryInterface.addColumn('invoices', 'pdfPath', {
        type: Sequelize.STRING(500),
      }),
    ]);
  },
};