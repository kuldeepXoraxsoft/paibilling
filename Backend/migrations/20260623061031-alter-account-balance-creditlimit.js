'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('accounts', 'creditLimit', {
      type: Sequelize.DECIMAL(15, 4),
      allowNull: true,
      defaultValue: 10000.00,
    });

    await queryInterface.changeColumn('accounts', 'originalCreditLimit', {
      type: Sequelize.DECIMAL(15, 4),
      allowNull: true,
      defaultValue: 10000.00,
    });

    await queryInterface.changeColumn('accounts', 'balance', {
      type: Sequelize.DECIMAL(15, 4),
      allowNull: true,
      defaultValue: 0.00,
    });

    await queryInterface.changeColumn('accounts', 'outstandingAmount', {
      type: Sequelize.DECIMAL(15, 4),
      allowNull: true,
      defaultValue: 0.00,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn('accounts', 'creditLimit', {
      type: Sequelize.DECIMAL(15, 2),
      allowNull: true,
      defaultValue: 10000.00,
    });

    await queryInterface.changeColumn('accounts', 'originalCreditLimit', {
      type: Sequelize.DECIMAL(15, 2),
      allowNull: true,
      defaultValue: 10000.00,
    });

    await queryInterface.changeColumn('accounts', 'balance', {
      type: Sequelize.DECIMAL(15, 2),
      allowNull: true,
      defaultValue: 0.00,
    });

    await queryInterface.changeColumn('accounts', 'outstandingAmount', {
      type: Sequelize.DECIMAL(15, 2),
      allowNull: true,
      defaultValue: 0.00,
    });
  }
};