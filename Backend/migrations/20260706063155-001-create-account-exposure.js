"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("account_exposure", {
      id: {
        type:          Sequelize.INTEGER,
        primaryKey:    true,
        autoIncrement: true,
      },
      accountId: {
        type:      Sequelize.STRING(100),
        allowNull: false,
        unique:    true,
      },
      // AR = customer invoices − customer payments
      arExposure: {
        type:         Sequelize.DECIMAL(18, 4),
        defaultValue: 0,
        allowNull:    false,
      },
      // AP = vendor invoices − vendor payments
      apExposure: {
        type:         Sequelize.DECIMAL(18, 4),
        defaultValue: 0,
        allowNull:    false,
      },
      // CDR revenue accumulated but not yet invoiced to customer
      unbilledCustomerUsage: {
        type:         Sequelize.DECIMAL(18, 4),
        defaultValue: 0,
        allowNull:    false,
      },
      // CDR cost accumulated but not yet invoiced from vendor
      unbilledVendorUsage: {
        type:         Sequelize.DECIMAL(18, 4),
        defaultValue: 0,
        allowNull:    false,
      },
      lastUsageAggregationAt: {
        type:         Sequelize.DATE,
        allowNull:    true,
        defaultValue: null,
      },
      createdAt: {
        type:         Sequelize.DATE,
        allowNull:    false,
        defaultValue: Sequelize.literal("NOW()"),
      },
      updatedAt: {
        type:         Sequelize.DATE,
        allowNull:    false,
        defaultValue: Sequelize.literal("NOW()"),
      },
    });

    await queryInterface.addIndex("account_exposure", ["accountId"], {
      name:   "idx_account_exposure_account_id",
      unique: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("account_exposure");
  },
};