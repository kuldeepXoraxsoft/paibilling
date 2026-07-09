"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("cdrs", "customerExposureProcessed", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });

    await queryInterface.addColumn("cdrs", "vendorExposureProcessed", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });

    await queryInterface.addIndex(
      "cdrs",
      ["isAggregated", "customerExposureProcessed", "vendorExposureProcessed"],
      {
        name: "idx_cdr_exposure_processing",
      }
    );
  },
  

  async down(queryInterface) {
    await queryInterface.removeIndex(
      "cdrs",
      "idx_cdr_exposure_processing"
    );

    await queryInterface.removeColumn(
      "cdrs",
      "customerExposureProcessed"
    );

    await queryInterface.removeColumn(
      "cdrs",
      "vendorExposureProcessed"
    );
  },
};