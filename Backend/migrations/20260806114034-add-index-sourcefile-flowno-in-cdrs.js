'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const indexes = await queryInterface.showIndex('cdrs');

    const flownoIndexExists = indexes.some(
      (index) => index.name === 'cdrs_flowno_idx'
    );

    if (!flownoIndexExists) {
      await queryInterface.addIndex('cdrs', ['flowno'], {
        name: 'cdrs_flowno_idx',
      });
    }

    const uniqueIndexExists = indexes.some(
      (index) => index.name === 'cdrs_source_file_flowno_unique'
    );

    if (!uniqueIndexExists) {
      await queryInterface.addIndex(
        'cdrs',
        ['source_file', 'flowno'],
        {
          name: 'cdrs_source_file_flowno_unique',
          unique: true,
        }
      );
    }
  },

  async down(queryInterface) {
    const indexes = await queryInterface.showIndex('cdrs');

    const uniqueIndexExists = indexes.some(
      (index) => index.name === 'cdrs_source_file_flowno_unique'
    );

    if (uniqueIndexExists) {
      await queryInterface.removeIndex(
        'cdrs',
        'cdrs_source_file_flowno_unique'
      );
    }
  },
};
