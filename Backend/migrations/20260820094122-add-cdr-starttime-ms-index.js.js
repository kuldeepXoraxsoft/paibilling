// migrations/20260820130000-add-cdr-starttime-ms-index.js
'use strict';

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(
      'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_cdr_starttime_ms ON cdrs (starttime_ms);'
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_cdr_cust_start ON cdrs (customeraccount, starttime_ms);'
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_cdr_agent_start ON cdrs (agentaccount, starttime_ms);'
    );
  },
  async down(queryInterface) {
    await queryInterface.sequelize.query('DROP INDEX CONCURRENTLY IF EXISTS idx_cdr_starttime_ms;');
    await queryInterface.sequelize.query('DROP INDEX CONCURRENTLY IF EXISTS idx_cdr_cust_start;');
    await queryInterface.sequelize.query('DROP INDEX CONCURRENTLY IF EXISTS idx_cdr_agent_start;');
  },
};