'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    // customerName -> AccountName
    await queryInterface.renameColumn(
      'payments',
      'customerName',
      'AccountName'
    );

    // customerCode -> accountId
    await queryInterface.renameColumn(
      'payments',
      'customerCode',
      'accountId'
    );
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.renameColumn(
      'payments',
      'AccountName',
      'customerName'
    );

    await queryInterface.renameColumn(
      'payments',
      'accountId',
      'customerCode'
    );
  }
};