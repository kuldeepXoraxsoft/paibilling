'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.removeColumn('payments', 'customerGatewayId');
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.addColumn('payments', 'customerGatewayId', {
      type: Sequelize.STRING(100),
      allowNull: false
    });
  }
};