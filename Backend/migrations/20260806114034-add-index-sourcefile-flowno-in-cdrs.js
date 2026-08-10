'use strict';
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addIndex('cdrs', ['flowno'], {
      name: 'cdrs_flowno_idx',
    });

    await queryInterface.addIndex('cdrs', ['source_file', 'flowno'], {
      name: 'cdrs_source_file_flowno_unique',
      unique: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('cdrs', 'cdrs_source_file_flowno_unique');
    await queryInterface.removeIndex('cdrs', 'cdrs_flowno_idx');
  },
};