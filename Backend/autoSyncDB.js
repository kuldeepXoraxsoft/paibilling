const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
import logger from './utils/logger.js';
const sequelize = require('./models/db');

function loadAllModels() {
  const modelsDir = path.join(__dirname, 'models');
  const modelFiles = fs
    .readdirSync(modelsDir)
    .filter((file) => file.endsWith('.js'))
    .filter((file) => !['db.js', 'index.js'].includes(file));

  for (const file of modelFiles) {
    require(path.join(modelsDir, file));
  }

  logger.info(`Loaded ${modelFiles.length} model files`);
}

function tableToString(tableName) {
  if (!tableName) return 'unknown_table';
  if (typeof tableName === 'string') return tableName;
  if (typeof tableName === 'object') {
    if (tableName.schema) {
      return `${tableName.schema}.${tableName.tableName}`;
    }
    return tableName.tableName || 'unknown_table';
  }
  return String(tableName);
}

function sanitizeAttributeForAddColumn(attribute) {
  const definition = {
    ...attribute,
  };

  // Remove sequelize-internal keys that QueryInterface.addColumn does not need.
  delete definition.Model;
  delete definition.fieldName;
  delete definition._modelAttribute;
  delete definition.field;
  delete definition.values;
  delete definition.referencesModel;
  delete definition.parent;
  delete definition.options;
  delete definition.typeOptions;

  // Avoid generating invalid Postgres SQL in ALTER TYPE statements.
  // Unique constraints are added separately through indexes/constraints.
  if (definition.unique === true) {
    delete definition.unique;
  }

  return definition;
}

async function applyMissingColumnsAndIndexes() {
  const queryInterface = sequelize.getQueryInterface();
  const models = sequelize.modelManager.models;

  let addedColumns = 0;
  let addedIndexes = 0;

  for (const model of models) {
    const tableName = model.getTableName();
    const tableLabel = tableToString(tableName);
    const attributes = model.rawAttributes;

    let tableDescription;
    try {
      tableDescription = await queryInterface.describeTable(tableName);
    } catch (error) {
      logger.info(`[${tableLabel}] table missing, creating via sync`);
      await model.sync({ alter: false });
      tableDescription = await queryInterface.describeTable(tableName);
    }

    for (const [attrName, attribute] of Object.entries(attributes)) {
      const columnName = attribute.field || attrName;

      if (!tableDescription[columnName]) {
        const columnDefinition = sanitizeAttributeForAddColumn(attribute);
        await queryInterface.addColumn(tableName, columnName, columnDefinition);
        addedColumns += 1;
        logger.info(`[${tableLabel}] added missing column: ${columnName}`);
      }
    }

    const modelIndexes = model.options.indexes || [];
    if (modelIndexes.length === 0) {
      continue;
    }

    const existingIndexes = await queryInterface.showIndex(tableName);
    const existingIndexNames = new Set(existingIndexes.map((index) => index.name));

    for (const indexDef of modelIndexes) {
      if (!indexDef || !indexDef.name) {
        continue;
      }

      if (existingIndexNames.has(indexDef.name)) {
        continue;
      }

      try {
        await queryInterface.addIndex(tableName, indexDef);
        addedIndexes += 1;
        logger.info(`[${tableLabel}] added missing index: ${indexDef.name}`);
      } catch (error) {
        const msg = String(error && error.message ? error.message : error);
        if (msg.includes('already exists') || msg.includes('duplicate')) {
          logger.info(`[${tableLabel}] index exists, skipped: ${indexDef.name}`);
        } else {
          throw error;
        }
      }
    }
  }

  logger.info(`Additive sync summary: ${addedColumns} column(s), ${addedIndexes} index(es) added.`);
}


async function autoSyncDatabase() {
  try {
    logger.info('Starting AUTO database sync...');
    logger.info(`Target DB: ${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`);

    loadAllModels();

    await sequelize.authenticate();
    logger.info('Database connection OK');

    // Step 1: Ensure all tables exist.
    await sequelize.sync({ force: false, alter: false });
    logger.info('Base table sync completed');

    const pendingCdrModel = sequelize.models.PendingCDR;
    if (pendingCdrModel) {
      await pendingCdrModel.sync({ alter: true });
      logger.info('✓ pending_cdrs table synced');
    }

    // Step 2: Add any missing columns/indexes from model definitions.
    await applyMissingColumnsAndIndexes();

    logger.info('SUCCESS Auto sync finished with latest additive schema updates.');
    process.exit(0);
  } catch (error) {
    logger.error('ERROR Auto sync failed:', error);
    process.exit(1);
  }
}

autoSyncDatabase();
