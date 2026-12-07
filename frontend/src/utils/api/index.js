// Barrel file — re-exports everything so existing imports like
// `import { fetchCDRs, fetchInvoices } from '../api'` keep working
// unchanged even though the implementation now lives in separate files.

export * from './client';
export * from './cdr';
export * from './customers';
export * from './reports';
export * from './exposure';
export * from './billing';
export * from './dashboard';
export * from './users';
export * from './settings';
export * from './branding';
export * from './notifications';
export * from './rates';
export * from "./auth";
export * from "./emailtemplate";
export * from "./areaprefixes";