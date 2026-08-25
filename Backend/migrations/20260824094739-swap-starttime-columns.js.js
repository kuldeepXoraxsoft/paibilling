// migrations/20260821090000-swap-starttime-columns.js
'use strict';

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (t) => {
      await queryInterface.renameColumn('cdrs', 'starttime', 'starttime_old_str', { transaction: t });
      await queryInterface.renameColumn('cdrs', 'starttime_ms', 'starttime', { transaction: t });
      await queryInterface.renameColumn('cdrs', 'stoptime', 'stoptime_old_str', { transaction: t });
      await queryInterface.renameColumn('cdrs', 'stoptime_ms', 'stoptime', { transaction: t });
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (t) => {
      await queryInterface.renameColumn('cdrs', 'starttime', 'starttime_ms', { transaction: t });
      await queryInterface.renameColumn('cdrs', 'starttime_old_str', 'starttime', { transaction: t });
      await queryInterface.renameColumn('cdrs', 'stoptime', 'stoptime_ms', { transaction: t });
      await queryInterface.renameColumn('cdrs', 'stoptime_old_str', 'stoptime', { transaction: t });
    });
  },
};