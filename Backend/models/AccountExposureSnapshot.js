  "use strict";

  const { DataTypes } = require("sequelize");
  const sequelize     = require("../config/db");

  const AccountExposureSnapshot = sequelize.define(
    "AccountExposureSnapshot",
    {
      id:           { type: DataTypes.INTEGER,     primaryKey: true, autoIncrement: true },
      accountId:    { type: DataTypes.STRING(100), allowNull: false },
      snapshotDate: { type: DataTypes.DATEONLY,    allowNull: false },

      arExposure:            { type: DataTypes.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
      apExposure:            { type: DataTypes.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
      unbilledCustomerUsage: { type: DataTypes.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
      unbilledVendorUsage:   { type: DataTypes.DECIMAL(18, 4), defaultValue: 0, allowNull: false },
    },
    
    { tableName: "account_exposure_snapshot", timestamps: true,
      indexes: [
                {unique: true, fields: ["accountId", "snapshotDate"], },
               ]
     }
  );

  module.exports = AccountExposureSnapshot;