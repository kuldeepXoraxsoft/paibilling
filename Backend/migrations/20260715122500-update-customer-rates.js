"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
const table = await queryInterface.describeTable("customerrates");

if (!table.destination) {
  await queryInterface.addColumn("customerrates", "destination", {
    type: Sequelize.STRING,
    allowNull: true,
  });
}

if (!table.areaName) {
  await queryInterface.addColumn("customerrates", "areaName", {
    type: Sequelize.STRING,
    allowNull: false,
    defaultValue: "",
  });
}

if (!table.areaPrefix) {
  await queryInterface.addColumn("customerrates", "areaPrefix", {
    type: Sequelize.STRING,
    allowNull: false,
    defaultValue: "",
  });
}

if (!table.rate) {
  await queryInterface.addColumn("customerrates", "rate", {
    type: Sequelize.DECIMAL(15, 7),
    allowNull: false,
    defaultValue: 0,
  });
}

if (!table.initialIncrement) {
  await queryInterface.addColumn("customerrates", "initialIncrement", {
    type: Sequelize.INTEGER,
    defaultValue: 60,
  });
}

if (!table.subsequentIncrement) {
  await queryInterface.addColumn("customerrates", "subsequentIncrement", {
    type: Sequelize.INTEGER,
    defaultValue: 60,
  });
}

if (!table.versionId) {
  await queryInterface.addColumn("customerrates", "versionId", {
    type: Sequelize.INTEGER,
    allowNull: false,
    references: {
      model: "customer_rate_versions",
      key: "id",
    },
    onDelete: "CASCADE",
  });
}

    await queryInterface.addIndex("customerrates", [
      "accountId",
      "trunk",
      "areaPrefix",
    ], {
      unique: true,
    });

    await queryInterface.addIndex("customerrates", [
      "versionId",
    ]);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn(
      "customerrates",
      "versionId"
    );
    await queryInterface.removeColumn("customerrates", "destination");
    await queryInterface.removeColumn("customerrates", "areaName");
    await queryInterface.removeColumn("customerrates", "areaPrefix");
    await queryInterface.removeColumn("customerrates", "rate");
    await queryInterface.removeColumn(
      "customerrates",
      "initialIncrement"
    );
    await queryInterface.removeColumn(
      "customerrates",
      "subsequentIncrement"
    );
  },
};