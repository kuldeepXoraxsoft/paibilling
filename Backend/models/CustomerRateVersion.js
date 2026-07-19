const { DataTypes } = require("sequelize");
const sequelize = require("./db");
const Account = require("./Account");
const User = require("./User");   // ADD THIS

const CustomerRateVersion = sequelize.define(
  "CustomerRateVersion",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },

    accountId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: Account,
        key: "id",
      },
    },

    trunk: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },

    effectiveDate: {
      type: DataTypes.DATE,
      allowNull: true,
    },

    uploadedAt: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
    },

    uploadedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {         
        model: User,
        key: "id",
      },
    },

    fileReference: {
      type: DataTypes.STRING(500),
    },

    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
  },
  {
    tableName: "customer_rate_versions",
    timestamps: true,
    indexes: [
      { fields: ["accountId"] },
      { fields: ["accountId", "trunk"] },
      { fields: ["isActive"] },
      { unique: true, fields: ["accountId", "trunk", "uploadedAt"] },
    ],
  }
);

CustomerRateVersion.belongsTo(Account, {
  foreignKey: "accountId",
  as: "account",
});

CustomerRateVersion.belongsTo(User, {         
  foreignKey: "uploadedBy",
  as: "uploader",
});

module.exports = CustomerRateVersion;