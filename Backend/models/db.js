const { Sequelize } = require('sequelize');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const environment = process.env.NODE_ENV;
const allConfig = require('../config/config');
const config = allConfig[environment] || {};

const database = config.database;
const username = config.username;
const password = config.password;
const host =  config.host;
const dialect = config.dialect;
const port = Number(config.port);

if (!database || !username) {
  throw new Error('Database configuration is incomplete. Set DB_NAME and DB_USER in environment variables.');
}

const sequelize = new Sequelize(
  database,
  username,
  password,
  {
    host,
    dialect,
    port,
    logging: false, 
  }
);

module.exports = sequelize;
