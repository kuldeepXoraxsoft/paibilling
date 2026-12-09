const { DataTypes } = require('sequelize');
const sequelize = require('./db');
const User = require('./User');
const crypto = require('crypto');

const Account = sequelize.define('Account', {
  // Primary Key & Account Identifiers
  accountId: {
    type: DataTypes.STRING,
    allowNull: false,
    comment: 'Unique account ID for mapping with CDRs'
  },
  
  // Account Role & Type (CRITICAL for CDR billing)
  accountRole: {
    type: DataTypes.ENUM('customer', 'vendor', 'both'),
    defaultValue: 'customer',
    allowNull: false,
    comment: 'Determines billing direction in CDR processing'
  },
  
  
  accountStatus: {
    type: DataTypes.ENUM('active', 'inactive'),
    defaultValue: 'active',
    allowNull: false
  },
  
  // CDR Mapping Fields (CRITICAL - maps to CDR records)
  customerCode: {
    type: DataTypes.STRING,
    index: true,
    comment: 'Maps to customeraccount field in CDRs'
  },
  
  vendorCode: {
    type: DataTypes.STRING,
    index: true,
    comment: 'Maps to agentaccount field in CDRs'
  },
  
  gatewayId: {
    type: DataTypes.STRING,
    comment: 'Gateway identifier for CDR routing'
  },
  
  
  
  // Authentication Fields (NEW - from JSX)
  customerauthenticationType: {
    type: DataTypes.ENUM('ip', 'custom'),
    defaultValue: 'ip',
    comment: 'Method to authenticate account in CDR matching'
  },
  
  customerauthenticationValue: {
    type: DataTypes.JSONB,
    defaultValue: [],
    comment: 'Array of IP addresses or custom field values for customer authentication'
  },

  vendorauthenticationType: {
    type: DataTypes.ENUM('ip', 'custom'),
    defaultValue: 'ip',
    comment: 'Method to authenticate account in CDR matching'
  },
  
  vendorauthenticationValue: {
    type: DataTypes.JSONB,
    defaultValue: [],
    comment: 'Array of IP addresses or custom field values for vendor authentication'
  },
  
  // Trunk/Prefix Mappings (NEW - from JSX)
  customerTrunks: {
  type: DataTypes.JSONB,
  defaultValue: [],
  comment: 'Customer trunks/prefix mappings: [{ name: string, prefix: string }]'
  },

  vendorTrunks: {
  type: DataTypes.JSONB,
  defaultValue: [],
  comment: 'Vendor trunks/prefix mappings: [{ name: string, prefix: string }]'
  },
  
  // Basic Account Information
  accountName: {
    type: DataTypes.STRING,
    allowNull: false,
    index: true,
    comment: 'Company/Account name'
  },
  
  accountOwner: {
    type: DataTypes.INTEGER,
    allowNull: true,
    comment: 'User ID of the account owner (references Users.id)'
  },
  
  contactPerson: {
    type: DataTypes.STRING,
    comment: 'Primary contact person name'
  },
  
  contactPersonEmail: {
    type: DataTypes.STRING,
    validate: {
      isEmail: true
    },
    comment: 'Email of the primary contact person'
  },

  contactPersonPhone: {
    type: DataTypes.STRING,
    comment: 'Phone number of the primary contact person'
  },
  
  // Contact Information
  email: {
    type: DataTypes.STRING,
    allowNull: false,
    validate: {
      isEmail: true
    }
  },
  
  billingEmail: {
    type: DataTypes.STRING,
    validate: {
      isEmail: true
    }
  },

  ratesEmails: {
    type: DataTypes.JSONB,
    defaultValue: [],
    comment: 'Comma-separated rates team email list'
  },

  billingEmails: {
    type: DataTypes.JSONB,
    defaultValue: [],
    comment: 'Comma-separated billing email list'
  },
  
  soaEmail: {
    type: DataTypes.STRING,
    validate: {
      isEmail: true
    },
    comment: 'Email for Statement of Account delivery'
  },
  
  disputeEmail: {
    type: DataTypes.STRING,
    validate: {
      isEmail: true
    },
    comment: 'Email for dispute notifications'
  },

  disputeEmails: {
    type: DataTypes.JSONB,
    defaultValue: [],
    comment: 'Comma-separated dispute notification email list'
  },
  
  nocEmail: {
    type: DataTypes.STRING,
    validate: {
      isEmail: true
    },
    comment: 'Email for Network Operations Center notifications'
  },

  nocEmails: {
    type: DataTypes.JSONB,
    defaultValue: [],
    comment: 'Comma-separated NOC email list'
  },

  documents: {
    type: DataTypes.JSONB,
    defaultValue: [],
    comment: 'Array of document objects: { id, title, filePath, originalName, uploadedAt }'
  },
  
  phone: {
    type: DataTypes.STRING,
    allowNull: false,
    index: true
  },
  
  vendorFax: {
    type: DataTypes.STRING
  },
  
  // Account Status & Verification
  active: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
    index: true
  },
  
  vatNumber: {
    type: DataTypes.STRING,
    comment: 'VAT/Tax ID for invoicing'
  },
  
  
  
  // Reseller Information
  resellerAccount: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  
  reseller: {
    type: DataTypes.STRING,
    comment: 'Parent reseller name if applicable'
  },
  
  // Financial Settings (CRITICAL for billing)
  currency: {
    type: DataTypes.STRING(3),
    defaultValue: 'USD',
    allowNull: false
  },
  
  creditLimit: {
    type: DataTypes.DECIMAL(15, 4),
    defaultValue: 10000.00,
    comment: 'Maximum credit/prepaid balance allowed'
  },

  originalCreditLimit: {
    type: DataTypes.DECIMAL(15, 4),
    defaultValue: 10000.00,
    comment: 'Original credit limit to reset to when invoice is paid (for postpaid accounts)'
  },

  balance: {
    type: DataTypes.DECIMAL(15, 4),
    defaultValue: 0.00,
    comment: 'Current account balance'
  },
  
  outstandingAmount: {
    type: DataTypes.DECIMAL(15, 4),
    defaultValue: 0.00,
    comment: 'Unpaid invoices total'
  },
  
  nominalCode: {
    type: DataTypes.STRING,
    comment: 'GL/accounting code'
  },
  
  // Address Information
  addressLine1: {
    type: DataTypes.STRING,
    allowNull: false
  },
  
  addressLine2: {
    type: DataTypes.STRING
  },
  
  addressLine3: {
    type: DataTypes.STRING
  },
  
  city: {
    type: DataTypes.STRING,
    allowNull: false
  },
  
  state: {
    type: DataTypes.STRING
  },
  
  postalCode: {
    type: DataTypes.STRING,
    allowNull: false
  },
  
  country: {
    type: DataTypes.STRING(10),
    allowNull: false,
    defaultValue: 'US'
  },
  
  countryCode: {
    type: DataTypes.STRING(10),
    comment: 'Country code or calling code'
  },
  
  // Billing Configuration (CRITICAL)
  billingClass: {
    type: DataTypes.STRING,
    allowNull: false
  },
  
  billingType: {
    type: DataTypes.ENUM('prepaid', 'postpaid'),
    defaultValue: 'prepaid'
  },
  
  billingTimezone: {
    type: DataTypes.STRING,
    defaultValue: 'UTC'
  },
  
  billingStartDate: {
    type: DataTypes.DATEONLY,
    allowNull: false,
    defaultValue: DataTypes.NOW
  },
  
  billingCycle: {
    type: DataTypes.ENUM('daily', 'weekly','biweekly', 'monthly', 'quarterly', 'annually'),
    defaultValue: 'monthly'
  },

  lastbillingdate: {
    type: DataTypes.DATEONLY,
    allowNull: true,
    comment: 'Date of the last billing process'
  },

  customerLastBillingDate: {
    type: DataTypes.DATEONLY,
    allowNull: true,
    comment: 'Last billing date for customer invoices'
  },

  customerNextBillingDate: {
    type: DataTypes.DATEONLY,
    allowNull: true,
    comment: 'Next billing date for customer invoices'
  },

  nextbillingdate: {
    type: DataTypes.DATEONLY,
    allowNull: true,
    comment: 'Date of the next scheduled billing process'
  },
  
  // Payment Settings
  sendInvoiceEmail: {
    type: DataTypes.BOOLEAN,
    defaultValue: true
  },
  
  lateFeeEnabled: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    comment: 'Enable late fees for postpaid accounts'
  },
  
  // Localization
  timezone: {
    type: DataTypes.STRING,
    defaultValue: 'UTC'
  },
  
  languages: {
    type: DataTypes.STRING,
    defaultValue: 'en',
    comment: 'Preferred language code'
  },
  
  // Audit Fields
  createdBy: {
    type: DataTypes.STRING
  },
  
  updatedBy: {
    type: DataTypes.STRING
  }
}, {
  tableName: 'accounts',
  timestamps: true,
  indexes: [
    { unique: true, fields: ['accountId'] },
    { unique: true, fields: ['email'] },
    { fields: ['accountName'] },
    { fields: ['phone'] },
    { fields: ['accountRole'] },
    { fields: ['accountStatus'] },
    { fields: ['customerCode'] },
    { fields: ['vendorCode'] },
    { fields: ['active'] },
    { fields: ['country'] },
    { fields: ['billingCycle'] },
    { fields: ['customerauthenticationType'] },
    { fields: ['vendorauthenticationType'] }
  ]
});

const generateUniqueValue = async (field, prefix, baseDigits, transaction) => {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const digits = baseDigits + Math.floor(attempt / 10);
    const min = 10 ** (digits - 1);
    const max = 10 ** digits;
    const candidate = `${prefix}${crypto.randomInt(min, max)}`;
    const exists = await Account.count({ where: { [field]: candidate }, transaction });
    if (!exists) return candidate;
  }
  throw new Error(`Could not generate a unique ${field}`);
};

Account.beforeValidate(async (account, options) => {
  if (!account.isNewRecord) return;
  const transaction = options?.transaction;
  const role = account.accountRole;

  if (!String(account.accountId || '').trim()) {
    account.accountId = await generateUniqueValue('accountId', 'ACC', 4, transaction);
  }
  if ((role === 'customer' || role === 'both') && !String(account.customerCode || '').trim()) {
    account.customerCode = await generateUniqueValue('customerCode', 'C_', 5, transaction);
  }
  if ((role === 'vendor' || role === 'both') && !String(account.vendorCode || '').trim()) {
    account.vendorCode = await generateUniqueValue('vendorCode', 'P_', 5, transaction);
  }
});

Account.belongsTo(User, {
  foreignKey: 'accountOwner',
  as: 'owner'
});

// For backward compatibility with any code expecting the associate method
Account.associate = function(models) {
  Account.belongsTo(models.User, {
    foreignKey: 'accountOwner',
    as: 'owner'
  });
};

Account.prototype.getFullAddress = function() {
  const parts = [
    this.addressLine1,
    this.addressLine2,
    this.addressLine3,
    this.city,
    this.state,
    this.postalCode,
    this.country
  ].filter(part => part && part.trim().length > 0);
  
  return parts.join(', ');
};

module.exports = Account;
