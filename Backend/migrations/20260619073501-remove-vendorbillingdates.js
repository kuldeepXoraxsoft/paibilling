'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('accounts');

    if (table.vendorLastBillingDate) {
      await queryInterface.removeColumn('accounts', 'vendorLastBillingDate');
    }
    if (table.vendorNextBillingDate) {
      await queryInterface.removeColumn('accounts', 'vendorNextBillingDate');
    }
  },

  async down(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('accounts');

    if (!table.vendorLastBillingDate) {
      await queryInterface.addColumn('accounts', 'vendorLastBillingDate', {
        type: Sequelize.DATEONLY,
        allowNull: true,
      });
    }
    if (!table.vendorNextBillingDate) {
      await queryInterface.addColumn('accounts', 'vendorNextBillingDate', {
        type: Sequelize.DATEONLY,
        allowNull: true,
      });
    }
  },
};