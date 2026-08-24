// migrations/20260820120000-add-starttime-ms-columns.js
'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('cdrs', 'starttime_ms', {
      type: Sequelize.BIGINT,
      allowNull: true,
    });
    await queryInterface.addColumn('cdrs', 'stoptime_ms', {
      type: Sequelize.BIGINT,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('cdrs', 'starttime_ms');
    await queryInterface.removeColumn('cdrs', 'stoptime_ms');
  },
};