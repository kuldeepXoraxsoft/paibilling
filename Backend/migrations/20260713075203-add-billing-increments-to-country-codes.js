'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('country_codes', 'initialIncrement', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 60,
    });

    await queryInterface.addColumn('country_codes', 'subsequentIncrement', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 60,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn(
      'country_codes',
      'initialIncrement'
    );

    await queryInterface.removeColumn(
      'country_codes',
      'subsequentIncrement'
    );
  },
};                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            