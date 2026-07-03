'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      try {
        await queryInterface.sequelize.query(
          `ALTER TABLE invoice_items ALTER COLUMN prefix DROP DEFAULT;`,
          { transaction }
        );

        await queryInterface.sequelize.query(
          `ALTER TABLE invoice_items 
           ALTER COLUMN prefix TYPE VARCHAR(20) 
           USING CASE 
             WHEN prefix IS NOT NULL THEN '+' || prefix::TEXT 
             ELSE NULL 
           END;`,
          { transaction }
        );

        await queryInterface.sequelize.query(
          `COMMENT ON COLUMN invoice_items.prefix IS 'Country dialing prefix e.g. +1, +44';`,
          { transaction }
        );

        console.log('[Migration] invoice_items.prefix successfully converted from INTEGER to VARCHAR(20)');
      } catch (error) {
        console.error('[Migration] Failed to convert prefix column:', error.message);
        throw error;
      }
    });
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      try {
        await queryInterface.sequelize.query(
          `ALTER TABLE invoice_items 
           ALTER COLUMN prefix TYPE INTEGER 
           USING CASE 
             WHEN prefix IS NOT NULL AND prefix ~ '^\\+?[0-9]+$' 
             THEN REPLACE(prefix, '+', '')::INTEGER 
             ELSE NULL 
           END;`,
          { transaction }
        );

        await queryInterface.sequelize.query(
          `COMMENT ON COLUMN invoice_items.prefix IS 'Call prefix';`,
          { transaction }
        );

        console.log('[Migration] invoice_items.prefix successfully reverted from VARCHAR(20) to INTEGER');
      } catch (error) {
        console.error('[Migration] Failed to revert prefix column:', error.message);
        throw error;
      }
    });
  },
};