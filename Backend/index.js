const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const sequelize = require('./models/db');
const { DataTypes } = require('sequelize');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const logger = require('./utils/logger');

// ── Unhandled rejection / exception guards (must be first) ──────────────────
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled rejection', { reason, promise });
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { error: err.message, stack: err.stack });
  process.exit(1);
});

// ── Model registration ───────────────────────────────────────────────────────
require('./models/User');
require('./models/Account');
require('./models/CDR');
require('./models/Invoice');
require('./models/InvoiceItem');
require('./models/Payment');
require('./models/PaymentAllocation');
require('./models/Allocation');
require('./models/PendingCDR');
require('./models/CountryCode');
require('./models/Vendorinvoice');
require('./models/SystemSetting');
require('./models/Notification');
require('./models/CustomerRate');
require('./models/AccountExposure');
require('./models/AccountExposureSnapshot');
require('./models/AccountExposureAudit');
require('./models/RateUploadHistory');

// ── Worker registration ─────────────────────────────────────────────────────
require("./workers/cdrAggregationWorker");

require("./workers/nightlySnapshotWorker");
const { scheduleExposureJobs } = require("./schedulers/exposureScheduler");
scheduleExposureJobs();

require('./workers/rateSheetCleanupWorker');
// const { scheduleRateSheetCleanup } = require('./schedulers/rateSheetCleanupScheduler');
// scheduleRateSheetCleanup();

require('./workers/invoiceEmailWorker');

// ── Route imports ────────────────────────────────────────────────────────────
const accountRoutes        = require('./routes/accounts');
const exposureRoutes      = require('./routes/exposure');
const cdrRoutes            = require('./routes/cdr');
const reportRoutes         = require('./routes/reports');
const billingRoutes        = require('./routes/billing');
const dashboardRoutes      = require('./routes/dashboard');
const authRoutes           = require('./routes/auth');
const userRoutes           = require('./routes/users');
const vendorInvoiceRoutes  = require('./routes/vendorInvoices');
const customerRatesRoutes  = require('./routes/customerRates');
const vendorRatesRoutes    = require('./routes/vendorRates');   
const settingsRoutes       = require('./routes/settings');
const brandingRoutes       = require('./routes/branding');
const notificationRoutes   = require('./routes/notifications');
const emailTemplateRoutes  = require('./routes/emailTemplate');
const authMiddleware       = require('./middleware/auth');
const uploadCdr            = require('./api/upload-cdr');
const { MySQLCDRFetcher }  = require('./services/cdr-auto-fetch');
const BillingScheduler     = require('./schedulers/BillingScheduler');
const CDRRetentionService  = require('./services/cdr-retention-service');
const NotificationRetentionService = require('./services/notification-retention-service');
const { vendorInvoiceUploadDir, accountDocumentUploadDir, brandingUploadDir, ensureDirSync } = require('./config/storage');
const brandingController = require('./controllers/brandingController');

// ── App setup ────────────────────────────────────────────────────────────────
const app     = express();
const PORT    = process.env.PORT;
const NODE_ENV = process.env.NODE_ENV;

// ── CORS ─────────────────────────────────────────────────────────────────────
const allowedOrigins = (process.env.ALLOWED_ORIGINS)
  .split(',')
  .map(o => o.trim());

app.use(
  cors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  }),
);

// ── Request logging ──────────────────────────────────────────────────────────
const morganStream = {
  write: (message) => logger.debug(message.trim()),
};
app.use(morgan(NODE_ENV === 'production' ? 'combined' : 'dev', {
  stream: morganStream,
}));

// ── Body parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// ── Upload directories ───────────────────────────────────────────────────────
ensureDirSync(vendorInvoiceUploadDir);
ensureDirSync(accountDocumentUploadDir);
ensureDirSync(brandingUploadDir);

// ── Public logo files ────────────────────────────────────────────────────────
// Must stay BEFORE the authenticated routes: an <img> tag can't send a Bearer token.
// File names contain a content hash, so a new logo = a new URL = safe to cache for a year.
app.use('/api/uploads/branding', express.static(brandingUploadDir, {
  maxAge: '365d',
  immutable: true,
  index: false,
  dotfiles: 'deny',
  setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff'),
}));
// Public: login page ko company name + logo chahiye (token ke bina)
app.get('/api/branding', brandingController.getBranding);

// Protected: logo upload/delete (admin only)
app.use('/api/branding', authMiddleware, brandingRoutes);

// ── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/auth',            authRoutes);
app.use('/api/users',           authMiddleware, userRoutes);
app.use('/api/accounts',        authMiddleware, accountRoutes);
app.use('/api/exposure',        authMiddleware, exposureRoutes);
app.use('/api/customers',       authMiddleware, accountRoutes);
app.use('/api/customer',        authMiddleware, accountRoutes);
app.use('/api/cdr',             authMiddleware, cdrRoutes);
app.use('/api/reports',         authMiddleware, reportRoutes);
app.use('/api/billing',         authMiddleware, billingRoutes);
app.use('/api/dashboard',       authMiddleware, dashboardRoutes);
app.use('/api/vendor-invoices', authMiddleware, vendorInvoiceRoutes);
app.use('/api/customer-rates', authMiddleware, customerRatesRoutes);
app.use('/api/vendor-rates',   authMiddleware, vendorRatesRoutes);
app.use('/api/settings',        authMiddleware, settingsRoutes);
app.use('/api/branding',        authMiddleware, brandingRoutes);
app.use('/api/notifications',   authMiddleware, notificationRoutes);
app.use('/api/email-templates',  authMiddleware, emailTemplateRoutes);
app.post('/api/upload-cdr',     authMiddleware, uploadCdr);

// ── 404 handler ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  logger.warn('Route not found', { method: req.method, url: req.url });
  res.status(404).json({ success: false, error: `Cannot ${req.method} ${req.url}` });
});

// ── Global error handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  logger.error('Unhandled request error', {
    method: req.method,
    url: req.url,
    error: err.message,
    stack: NODE_ENV !== 'production' ? err.stack : undefined,
  });
  res.status(err.status || 500).json({
    success: false,
    error: NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
});

// ── DB schema guard ──────────────────────────────────────────────────────────
const ensureBillingClassColumnIsString = async () => {
  const queryInterface = sequelize.getQueryInterface();
  const tableNames = ['accounts', 'Accounts', 'customers', 'Customers'];

  for (const tableName of tableNames) {
    try {
      await queryInterface.changeColumn(tableName, 'billingClass', {
        type: DataTypes.STRING,
        allowNull: false,
      });
      return;
    } catch (error) {
      if (!/does not exist|cannot be cast|unknown column|missing/i.test(error.message || '')) {
        throw error;
      }
    }
  }
};

// ── Bootstrap ────────────────────────────────────────────────────────────────
const bootstrap = async () => {
  try {
    if (NODE_ENV !== 'production') {
      await sequelize.sync();
      logger.info('[DB] Synced successfully');
    } else {
      await sequelize.authenticate();
      logger.info('[DB] Connection established successfully');
    }

    await ensureBillingClassColumnIsString();

    try {
      new MySQLCDRFetcher();
      new BillingScheduler();
      new CDRRetentionService().start();
      new NotificationRetentionService().start();
      logger.info('[Services] Background services started');
    } catch (err) {
      logger.error('[Services] Failed to start background services', {
        error: err.message,
        stack: err.stack,
      });
    }

    const server = app.listen(PORT, () => {
      logger.warn(`[Server] Running on port ${PORT} in ${NODE_ENV} mode`);
    });

    // ── Graceful shutdown ──────────────────────────────────────────────────
    const shutdown = async (signal) => {
      logger.info(`[Server] ${signal} received, shutting down gracefully...`);
      server.close(async () => {
        try {
          await sequelize.close();
          logger.info('[DB] Connection closed');
        } catch (err) {
          logger.error('[DB] Error closing connection', { error: err.message });
        }
        process.exit(0);
      });

      setTimeout(() => {
        logger.error('[Server] Forced shutdown after timeout');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT',  () => shutdown('SIGINT'));

  } catch (err) {
    logger.error('[Bootstrap] Failed to start server', {
      error: err.message,
      stack: err.stack,
    });
    process.exit(1);
  }
};

bootstrap();