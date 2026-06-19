module.exports = {
  // Tax Settings
  tax: {
    defaultRate: 18, // Default tax rate percentage
    enabled: true
  },

  // Payment Terms
  payment: {
    defaultDueInDays: 30,
    gracePeriodDays: 5, // Days after due date before marking overdue
    lateFeePercentage: 2, // Late fee if implemented
    earlyPaymentDiscountPercentage: 2 // Early payment discount if implemented
  },

  // Invoice Numbering
  invoiceNumbering: {
    prefix: 'INV',
    format: 'INV-YYYY-MM-NNNN', // Year-Month-Sequential
  },
  // Email Settings (for future implementation)
  email: {    
    reminderDaysBefore: 3, // Days before due date to send reminder
    overdueReminderDays: [7, 14, 30] // Days after due to send overdue reminders
  },

  // Billing Periods
  billingPeriods: [
    { value: 'daily', label: 'Daily' },
    { value: 'weekly', label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' },
    { value: 'quarterly', label: 'Quarterly' },
    { value: 'yearly', label: 'Yearly' }
  ],

  // Aging Report Buckets
  agingBuckets: [
    { label: 'Current', days: 0 },
    { label: '1-30 Days', days: 30 },
    { label: '31-60 Days', days: 60 },
    { label: '61-90 Days', days: 90 },
    { label: '90+ Days', days: 91 }
  ],

  // Scheduler Settings
  scheduler: {
    monthlyBillingEnabled: true,
    monthlyBillingSchedule: '0 2 1 * *', // 1st of month at 2 AM
    
    overdueCheckEnabled: true,
    overdueCheckSchedule: '0 1 * * *', // Daily at 1 AM
    
    paymentRemindersEnabled: true,
    paymentRemindersSchedule: '0 9 * * *', // Daily at 9 AM
    
    agingReportEnabled: true,
    agingReportSchedule: '0 8 * * 1' // Mondays at 8 AM
  },
};