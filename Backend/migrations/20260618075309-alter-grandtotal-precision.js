'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('vendor_invoices', 'grandTotal', {
      type: Sequelize.DECIMAL(15, 4),
      allowNull: false,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn('vendor_invoices', 'grandTotal', {
      type: Sequelize.DECIMAL(15, 2),
      allowNull: false,
    });
  }
};
