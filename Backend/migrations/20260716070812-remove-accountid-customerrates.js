"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable("customerrates");

    // Remove old columns
    if (table.accountId) {
      await queryInterface.removeColumn("customerrates", "accountId");
    }

    if (table.trunk) {
      await queryInterface.removeColumn("customerrates", "trunk");
    }

    if (table.customerRateVersionId) {
      await queryInterface.removeColumn(
        "customerrates",
        "customerRateVersionId"
      );
    }

    // Add versionId
    if (!table.versionId) {
      await queryInterface.addColumn("customerrates", "versionId", {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "customer_rate_versions",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      });
    }

    // Existing indexes
    const indexes = await queryInterface.showIndex("customerrates");

    // Remove old unique index if exists
    if (
      indexes.some(
        (i) => i.name === "customerrates_account_id_trunk_area_prefix"
      )
    ) {
      await queryInterface.removeIndex(
        "customerrates",
        "customerrates_account_id_trunk_area_prefix"
      );
    }

    // versionId index
    if (
      !indexes.some((i) => i.name === "customerrates_versionId")
    ) {
      await queryInterface.addIndex("customerrates", ["versionId"], {
        name: "customerrates_versionId",
      });
    }

    // Unique index
    if (
      !indexes.some(
        (i) => i.name === "customerrates_version_prefix_name_unique"
      )
    ) {
      await queryInterface.addIndex(
        "customerrates",
        ["versionId", "areaPrefix", "areaName"],
        {
          unique: true,
          name: "customerrates_version_prefix_name_unique",
        }
      );
    }
  },

  async down(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable("customerrates");

    const indexes = await queryInterface.showIndex("customerrates");

    if (
      indexes.some((i) => i.name === "customerrates_version_prefix_name_unique")
    ) {
      await queryInterface.removeIndex(
        "customerrates",
        "customerrates_version_prefix_name_unique"
      );
    }

    if (
      indexes.some((i) => i.name === "customerrates_versionId")
    ) {
      await queryInterface.removeIndex(
        "customerrates",
        "customerrates_versionId"
      );
    }

    if (table.versionId) {
      await queryInterface.removeColumn("customerrates", "versionId");
    }

    if (!table.accountId) {
      await queryInterface.addColumn("customerrates", "accountId", {
        type: Sequelize.INTEGER,
      });
    }

    if (!table.trunk) {
      await queryInterface.addColumn("customerrates", "trunk", {
        type: Sequelize.STRING(255),
      });
    }

    const updatedIndexes = await queryInterface.showIndex("customerrates");

    if (
      !updatedIndexes.some(
        (i) => i.name === "customerrates_account_id_trunk_area_prefix"
      )
    ) {
      await queryInterface.addIndex(
        "customerrates",
        ["accountId", "trunk", "areaPrefix"],
        {
          unique: true,
          name: "customerrates_account_id_trunk_area_prefix",
        }
      );
    }
  },
};