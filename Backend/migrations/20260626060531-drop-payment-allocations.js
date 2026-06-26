'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.dropTable('payment_allocations');
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.createTable('payment_allocations', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      paymentId: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      invoiceId: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      allocatedAmount: {
        type: Sequelize.DECIMAL(15, 4),
        allowNull: false,
      },
      allocationDate: {
        type: Sequelize.BIGINT,
        allowNull: false,
      },
      notes: {
        type: Sequelize.TEXT,
      },
      allocatedBy: {
        type: Sequelize.INTEGER,
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
      },
    });
  },
};