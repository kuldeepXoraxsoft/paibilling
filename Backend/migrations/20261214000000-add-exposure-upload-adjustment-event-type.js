"use strict";

const ENUM_NAME = "enum_account_exposure_audit_eventType";
const VALUE     = "EXPOSURE_UPLOAD_ADJUSTMENT";

module.exports = {
  async up(queryInterface) {
    const sequelize = queryInterface.sequelize;

    // Fresh DB: the type doesn't exist yet. The model's ENUM list (which now
    // includes this value) will create it with the value already in place.
    const [types] = await sequelize.query(
      `SELECT 1 FROM pg_type WHERE typname = :name`,
      { replacements: { name: ENUM_NAME } },
    );
    if (types.length === 0) {
      console.log(`[migration] ${ENUM_NAME} does not exist yet, skipping.`);
      return;
    }

    // Deliberately NOT inside a transaction: on PostgreSQL < 12,
    // ALTER TYPE ... ADD VALUE cannot run in a transaction block.
    await sequelize.query(
      `ALTER TYPE "${ENUM_NAME}" ADD VALUE IF NOT EXISTS '${VALUE}'`,
    );
    console.log(`[migration] ${VALUE} added to ${ENUM_NAME}.`);
  },

  async down() {
    // PostgreSQL cannot remove a single value from an enum. Rolling this back
    // would mean recreating the whole type and rewriting every audit row, and
    // audit history must not be touched, so this is intentionally a no-op.
  },
};