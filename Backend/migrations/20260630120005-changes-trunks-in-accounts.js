module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('accounts', 'customerTrunks', {
      type: Sequelize.JSONB,
      defaultValue: []
    });

    await queryInterface.addColumn('accounts', 'vendorTrunks', {
      type: Sequelize.JSONB,
      defaultValue: []
    });

    await queryInterface.sequelize.query(`
      UPDATE accounts
      SET "customerTrunks" = trunks
      WHERE trunks IS NOT NULL
    `);

    await queryInterface.removeColumn('accounts', 'trunks');
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.addColumn('accounts', 'trunks', {
      type: Sequelize.JSONB,
      defaultValue: []
    });

    await queryInterface.sequelize.query(`
      UPDATE accounts
      SET trunks = "customerTrunks"
    `);

    await queryInterface.removeColumn('accounts', 'customerTrunks');
    await queryInterface.removeColumn('accounts', 'vendorTrunks');
  }
};