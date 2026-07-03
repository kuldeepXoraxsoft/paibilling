'use strict';

const redis = require('../redis/connection');
const ExposureService = require('./ExposureService');

module.exports = new ExposureService(redis);
