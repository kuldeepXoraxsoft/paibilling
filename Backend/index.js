const express = require('express');
const cors = require('cors');
const sequelize = require('./models/db');
const { DataTypes } = require('sequelize');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

// Load all models first to ensure associations are properly set up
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
require("./workers/invoiceEmailWorker");

const accountRoutes = require('./routes/accounts');
const cdrRoutes = require('./routes/cdr');
const reportRoutes = require('./routes/reports');
const billingRoutes = require('./routes/billing');
const dashboardRoutes = require('./routes/dashboard');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const vendorInvoiceRoutes = require('./routes/vendorInvoices');
const customerRatesRoutes = require('./routes/customerRates');
const settingsRoutes = require('./routes/settings');
const notificationRoutes = require('./routes/notifications');
const authMiddleware = require('./middleware/auth');
const uploadCdr = require('./api/upload-cdr');
const { MySQLCDRFetcher } = require('./services/cdr-auto-fetch');
const BillingScheduler = require('./schedulers/BillingScheduler');
const CDRRetentionService = require('./services/cdr-retention-service');
const NotificationRetentionService = require('./services/notification-retention-service');
const { vendorInvoiceUploadDir, accountDocumentUploadDir, ensureDirSync } = require('./config/storage');

const app = express();
const PORT = process.env.PORT;

// Middleware
app.use(
  cors({
    origin: process.env.BASE_API_URL.split(","),
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  }),
);

// Request Loggers
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.url}`);
  next();
});

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Ensure upload directories are available before handling requests.
ensureDirSync(vendorInvoiceUploadDir);
ensureDirSync(accountDocumentUploadDir);

// Public Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', authMiddleware, userRoutes);

// Protected Routes
app.use('/api/accounts', authMiddleware, accountRoutes);
app.use('/api/customers', authMiddleware, accountRoutes);
app.use('/api/customer', authMiddleware, accountRoutes);
app.use('/api/cdr', authMiddleware, cdrRoutes);
app.use('/api/reports', authMiddleware, reportRoutes);
app.use('/api/billing', authMiddleware, billingRoutes);
app.use('/api/dashboard', authMiddleware, dashboardRoutes);
app.use('/api/vendor-invoices', authMiddleware, vendorInvoiceRoutes);
app.use('/api/customer-rates', authMiddleware, customerRatesRoutes);
app.use('/api/settings', authMiddleware, settingsRoutes);
app.use('/api/notifications', authMiddleware, notificationRoutes);
app.post('/api/upload-cdr', authMiddleware, uploadCdr);

// 404 Handler
app.use((req, res) => {
  console.log(`404 - Not Found: ${req.method} ${req.url}`);
  res.status(404).json({ error: `Cannot ${req.method} ${req.url}` });
});

// Start server and sync database
const ensureBillingClassColumnIsString = async () => {
  const queryInterface = sequelize.getQueryInterface();
  const tableNames = ['accounts', 'Accounts', 'customers', 'Customers'];

  for (const tableName of tableNames) {
    try {
      // Prefer the canonical accounts table, but keep a fallback for older schemas.
      // If the column is already a STRING this is a no-op on supported dialects.
      await queryInterface.changeColumn(tableName, 'billingClass', {
        type: DataTypes.STRING,
        allowNull: false,
      });
      return;
    } catch (error) {
      // Try the next table name; ignore missing-table/column mismatches.
      if (!/does not exist|cannot be cast|unknown column|missing/i.test(error.message || '')) {
        throw error;
      }
    }
  }
};

sequelize.sync().then(async () => {
  await ensureBillingClassColumnIsString();

  new MySQLCDRFetcher();
  new BillingScheduler();
  new CDRRetentionService().start();
  new NotificationRetentionService().start();

  app.listen(PORT, () => {
  });
}).catch(err => {
  console.error('DB connection error:', err);
});
