const { DataTypes } = require('sequelize');
const sequelize = require('./db');

const CountryCode = sequelize.define('CountryCode', {
  code: {
    type: DataTypes.STRING(10),
    primaryKey: true,
    allowNull: false
  },
  country_name: {
    type: DataTypes.STRING(100),
    allowNull: false
  },
  initialIncrement: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1
  },
  subsequentIncrement: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1
  }
}, {
  tableName: 'country_codes',
  timestamps: false
});
module.exports = CountryCode;
