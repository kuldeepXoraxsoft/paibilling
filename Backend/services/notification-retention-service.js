const cron = require('node-cron');
const { Op } = require('sequelize');
const Notification = require('../models/Notification');
const NotificationRead = require('../models/NotificationRead');
const logger = require('../utils/logger');

class NotificationRetentionService {
  constructor() {
    this.started = false;
    this.retentionDays = 5;
  }

  start() {
    if (this.started) return;
    this.started = true;

    // Runs every day at 01:20 server time.
    cron.schedule('20 1 * * *', async () => {
      await this.runCleanup();
    },
    {
      timezone: 'UTC',
    }
  );

    // Run once shortly after startup.
    setTimeout(() => {
      this.runCleanup().catch((error) => {
        logger.error('Initial notification retention cleanup failed:', error.message);
      });
    }, 20000);

  }

  async runCleanup() {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - this.retentionDays);

    const staleNotifications = await Notification.findAll({
      where: {
        createdAt: {
          [Op.lt]: cutoff,
        },
      },
      attributes: ['id'],
      raw: true,
    });

    const staleIds = staleNotifications.map((row) => row.id);

    if (staleIds.length > 0) {
      await NotificationRead.destroy({
        where: {
          notificationId: {
            [Op.in]: staleIds,
          },
        },
      });
    }

    const deletedCount = await Notification.destroy({
      where: {
        createdAt: {
          [Op.lt]: cutoff,
        },
      },
    });

    if (deletedCount > 0) {
      logger.debug(`Notification retention cleanup: deleted ${deletedCount} records older than ${this.retentionDays} days`);
    }

    return {
      deletedCount,
      retentionDays: this.retentionDays,
      cutoff: cutoff.toISOString(),
    };
  }
}

module.exports = NotificationRetentionService;
