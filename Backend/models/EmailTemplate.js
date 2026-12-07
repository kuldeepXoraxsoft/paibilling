"use strict";

const { DataTypes } = require("sequelize");
const sequelize = require("./db");

/**
 * One row per customised template. No row => the built-in EJS template is used.
 * templateKey matches the EJS file name in templates/email (e.g. "invoice-notification").
 */
const EmailTemplate = sequelize.define(
  "EmailTemplate",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    templateKey: { type: DataTypes.STRING(60), allowNull: false, unique: true },
    subject: { type: DataTypes.STRING(500), allowNull: false },
    bodyHtml: { type: DataTypes.TEXT, allowNull: false },
    footerHtml: { type: DataTypes.TEXT, allowNull: false, defaultValue: "" },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    updatedBy: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: "email_templates", timestamps: true },
);

module.exports = EmailTemplate;