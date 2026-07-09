"use strict";

module.exports = {
  async up(queryInterface) {
    await queryInterface.addConstraint(
      "account_exposure_snapshot",
      {
        fields: ["accountId", "snapshotDate"],
        type: "unique",
        name: "uq_account_exposure_snapshot",
      }
    );
  },

  async down(queryInterface) {
    await queryInterface.removeConstraint(
      "account_exposure_snapshot",
      "uq_account_exposure_snapshot"
    );
  },
};