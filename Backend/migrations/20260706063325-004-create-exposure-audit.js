"use strict";


module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("account_exposure_audit", {
      id: {
        type:          Sequelize.BIGINT,
        primaryKey:    true,
        autoIncrement: true,
      },
      accountId: {
        type:      Sequelize.STRING(100),
        allowNull: false,
      },
      eventType: {
        type:      Sequelize.ENUM(
          "CUSTOMER_INVOICE_CREATED",  "CUSTOMER_INVOICE_REVERSED",
          "VENDOR_INVOICE_CREATED",    "VENDOR_INVOICE_REVERSED",
          "CUSTOMER_PAYMENT_RECEIVED", "CUSTOMER_PAYMENT_REVERSED",
          "VENDOR_PAYMENT_SENT",       "VENDOR_PAYMENT_REVERSED",
          "CDR_AGGREGATION",
        ),
        allowNull: false,
      },
      referenceId: {
        type:      Sequelize.STRING(200),
        allowNull: true,
      },
      // Signed deltas applied in this event
      deltaAr:               { type: Sequelize.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
      deltaAp:               { type: Sequelize.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
      deltaUnbilledCustomer: { type: Sequelize.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
      deltaUnbilledVendor:   { type: Sequelize.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
      // Running balances AFTER this event (for instant history reconstruction)
      balanceAfterAr:               { type: Sequelize.DECIMAL(18, 4), allowNull: false },
      balanceAfterAp:               { type: Sequelize.DECIMAL(18, 4), allowNull: false },
      balanceAfterUnbilledCustomer: { type: Sequelize.DECIMAL(18, 4), allowNull: false },
      balanceAfterUnbilledVendor:   { type: Sequelize.DECIMAL(18, 4), allowNull: false },
      cdrCount: {
        type:      Sequelize.INTEGER,
        allowNull: true,
      },
      metadata: {
        type:      Sequelize.JSONB,
        allowNull: true,
      },
      // No updatedAt — audit rows are immutable
      createdAt: {
        type:         Sequelize.DATE,
        allowNull:    false,
        defaultValue: Sequelize.literal("NOW()"),
      },
    });

    await queryInterface.addIndex("account_exposure_audit", ["accountId", "createdAt"], {
      name: "idx_audit_account_created",
    });
    await queryInterface.addIndex("account_exposure_audit", ["referenceId"], {
      name: "idx_audit_reference_id",
    });
    await queryInterface.addIndex("account_exposure_audit", ["eventType"], {
      name: "idx_audit_event_type",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("account_exposure_audit");
    await queryInterface.sequelize.query(`DROP TYPE IF EXISTS "enum_account_exposure_audit_eventType"`);
  },
};
