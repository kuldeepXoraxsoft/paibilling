const { DataTypes } = require('sequelize');
const sequelize = require('./db');

const CDR = sequelize.define('CDR', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    defaultValue: () => `cdr_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  },
   //caller details
  callere164: DataTypes.STRING,
  calleraccesse164: DataTypes.STRING,

   // callee details
  calleee164: DataTypes.STRING,
  calleeaccesse164: DataTypes.STRING,

   // caller details
  callerip: DataTypes.STRING,
  callercodec: DataTypes.STRING,
  callergatewayid: DataTypes.STRING,
  callerproductid: DataTypes.STRING,
  callertogatewaye164: DataTypes.STRING,
  callertype: DataTypes.STRING,

   // callee details
  calleeip: DataTypes.STRING,
  calleecodec: DataTypes.STRING,
  calleegatewayid: DataTypes.STRING,
  calleeproductid: DataTypes.STRING,
  calleetogatewaye164: DataTypes.STRING,
  calleetype: DataTypes.STRING,

   // billing and call details
  billingmode: DataTypes.STRING,
  calllevel: DataTypes.STRING,

  //time
  agentfeetime: DataTypes.STRING,
  starttime_old_str: DataTypes.STRING,
  stoptime_old_str: DataTypes.STRING,
  starttime: {
    type: DataTypes.BIGINT,
    allowNull: true,
  },
  stoptime: {
    type: DataTypes.BIGINT,
    allowNull: true,
  },

  callerpdd: DataTypes.STRING,
  calleepdd: DataTypes.STRING,
  holdtime: DataTypes.STRING,
  callerareacode: DataTypes.STRING,
  feetime: DataTypes.STRING,
  fee: DataTypes.STRING,
  tax: DataTypes.STRING,
  suitefee: DataTypes.STRING,
  suitefeetime: DataTypes.STRING,
  incomefee: DataTypes.STRING,
  incometax: DataTypes.STRING,

  customeraccount: DataTypes.STRING,
  customername: DataTypes.STRING,
  calleeareacode: DataTypes.STRING,
  agentfee: DataTypes.STRING,
  agenttax: DataTypes.STRING,
  agentsuitefee: DataTypes.STRING,
  agentsuitefeetime: DataTypes.STRING,
  agentaccount: DataTypes.STRING,
  agentname: DataTypes.STRING,
  flowno: DataTypes.STRING,
  softswitchname: DataTypes.STRING,
  softswitchcallid: DataTypes.STRING,
  callercallid: DataTypes.STRING,
  calleroriginalcallid: DataTypes.STRING,
  rtpforward: DataTypes.STRING,
  enddirection: DataTypes.STRING,
  endreason: DataTypes.STRING,
  billingtype: DataTypes.STRING,
  cdrlevel: DataTypes.STRING,
  agentcdr_id: DataTypes.STRING,
  source_file: DataTypes.STRING,
  isAggregated: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  aggregatedAt: {
    type: DataTypes.DATE,
    allowNull: true
  },
  customerExposureProcessed: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  vendorExposureProcessed: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
}, {
  tableName: 'cdrs',
  timestamps: true,
  indexes: [
    { name: 'cdrs_flowno_idx', fields: ['flowno'] },
    { name: 'cdrs_source_file_flowno_unique', unique: true, fields: ['source_file', 'flowno'] },
    { name: 'cdrs_starttime_idx', fields: ['starttime'] },
  ],
});

module.exports = CDR;