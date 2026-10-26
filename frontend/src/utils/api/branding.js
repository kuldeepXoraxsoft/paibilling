// Branding APIs: company name + logo (sidebar), and per-billing-class logos (invoices / emails).
import { API_BASE_URL, getAuthHeaders, handleResponse } from './client';

const API_ORIGIN = /^https?:\/\//i.test(API_BASE_URL)
  ? new URL(API_BASE_URL).origin
  : window.location.origin;

// Backend returns paths like "/api/uploads/branding/company-3fa9c1b2e0.png".
// <img> can't send an Authorization header, so these files are served publicly
// (a logo isn't a secret). This makes the path absolute when the API is on another origin.
export const resolveAssetUrl = (url) => {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return `${API_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
};

// Lightweight: only { companyName, logoUrl }. Never use getGlobalSettings() for this;
// it returns everything (SMTP settings etc.) and is meant for the Settings page only.
export const getBranding = async () => {
  const response = await fetch(`${API_BASE_URL}/branding`, { headers: getAuthHeaders() });
  const data = await handleResponse(response);
  return {
    companyName: String(data?.companyName || '').trim(),
    logoUrl: resolveAssetUrl(data?.logoUrl),
  };
};

const postLogo = async (path, file) => {
  const form = new FormData();
  form.append('logo', file);
  // Do NOT set Content-Type here: the browser adds the multipart boundary itself.
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: form,
  });
  return handleResponse(response);
};

const deleteLogo = async (path) => {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  return handleResponse(response); // backend must reply with JSON, e.g. { ok: true }
};

// Company logo (sidebar + default fallback for invoices/emails)
export const uploadCompanyLogo = (file) => postLogo('/branding/logo', file);
export const deleteCompanyLogo = () => deleteLogo('/branding/logo');

// Per billing-class logo (used on that class's invoices/emails)
const billingLogoPath = (tag) =>
  `/settings/billing-classes/${encodeURIComponent(String(tag || '').trim().toLowerCase())}/logo`;
export const uploadBillingClassLogo = (tag, file) => postLogo(billingLogoPath(tag), file);
export const deleteBillingClassLogo = (tag) => deleteLogo(billingLogoPath(tag));
