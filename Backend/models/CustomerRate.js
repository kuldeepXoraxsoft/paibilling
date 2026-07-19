const { DataTypes } = require("sequelize");
const sequelize = require("./db");
const CustomerRateVersion = require("./CustomerRateVersion");

const CustomerRate = sequelize.define(
  "CustomerRate",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },

   versionId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: CustomerRateVersion,
        key: "id",
      },
      onDelete: "CASCADE",
    },

    destination: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },

    areaPrefix: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },

    areaName: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },

    rate: {
      type: DataTypes.DECIMAL(15, 7),
      allowNull: false,
      defaultValue: 0,
    },

    initialIncrement: {
      type: DataTypes.INTEGER,
      defaultValue: 60,
    },

    subsequentIncrement: {
      type: DataTypes.INTEGER,
      defaultValue: 60,
    },
  },
  {
    tableName: "customerrates",
    timestamps: true,
    indexes: [
      {
        fields: ["versionId"],
      },
      {
        fields: ["destination"],
      },
      {
        fields: ["areaPrefix"],
      },
      {
        fields: ["areaName"],
      },
      {
        fields: ["rate"],
      },
      {
        unique: true,
        fields: ["versionId", "areaPrefix", "areaName"],
      },
    ],
  }
);

CustomerRate.belongsTo(CustomerRateVersion, {
  foreignKey: "versionId",
  as: "version",
});

CustomerRateVersion.hasMany(CustomerRate, {
  foreignKey: "versionId",
  as: "rates",
  onDelete: "CASCADE",
});

module.exports = CustomerRate;