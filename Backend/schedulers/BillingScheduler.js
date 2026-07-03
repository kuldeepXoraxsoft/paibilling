
const cron = require('node-cron');
const billingConfig = require('../config/Billingconfig');
const BillingAutomationService = require('../services/BillingAutomationService');
const InvoiceService = require('../services/InvoiceService');
const logger = require('../utils/logger');

class BillingScheduler {
  constructor() {
    this.init();
  }

  init() {
    // Run every day at midnight (02:00)
    cron.schedule('0 2 * * *', async () => {
      logger.info('--- Starting Daily Billing Automation ---');
      try {
        const results = await BillingAutomationService.runAutomation();
        logger.info('--- Daily Billing Automation Completed ---');
        logger.info(`Processed: ${results.processed}, Succeeded: ${results.succeeded}, Failed: ${results.failed}`);
      } catch (error) {
        logger.error('--- Daily Billing Automation Failed ---');
        logger.error(error);
      }
    },
    {
      timezone: 'UTC',
    }
  );

    if (billingConfig.scheduler?.overdueCheckEnabled) {
      cron.schedule(billingConfig.scheduler.overdueCheckSchedule, async () => {
        logger.info('--- Starting Overdue Invoice Status Sync ---');
        try {
          const results = await InvoiceService.syncOverdueInvoiceStatuses();
          logger.info('--- Overdue Invoice Status Sync Completed ---');
          logger.info(`Checked: ${results.checked}, Updated: ${results.updated}`);
        } catch (error) {
          logger.error('--- Overdue Invoice Status Sync Failed ---');
          logger.error(error);
        }
      },
      {
        timezone: 'UTC',
      }
    );

      logger.info(`Billing overdue status sync initialized: ${billingConfig.scheduler.overdueCheckSchedule}`);
    }

    logger.info('Billing Scheduler initialized: Daily at 02:00');
  }
}

module.exports = BillingScheduler;
