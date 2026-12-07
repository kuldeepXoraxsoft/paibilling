// Email template APIs  (re-export from utils/api/index.js:  export * from './emailTemplates';)
import { API_BASE_URL, fetchWithTokenRefresh } from './client';

const base = `${API_BASE_URL}/email-templates`;
const jsonHeaders = { 'Content-Type': 'application/json' };

export const fetchEmailTemplates = async () => {
  try {
    return await fetchWithTokenRefresh(base);
  } catch (error) {
    console.error('Error fetching email templates:', error);
    throw error;
  }
};

export const fetchEmailTemplate = async (key) => {
  try {
    return await fetchWithTokenRefresh(`${base}/${encodeURIComponent(key)}`);
  } catch (error) {
    console.error(`Error fetching email template ${key}:`, error);
    throw error;
  }
};

export const saveEmailTemplate = async (key, payload) => {
  try {
    return await fetchWithTokenRefresh(`${base}/${encodeURIComponent(key)}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify(payload), // { subject, bodyHtml, footerHtml, isActive }
    });
  } catch (error) {
    console.error(`Error saving email template ${key}:`, error);
    throw error;
  }
};

export const resetEmailTemplate = async (key) => {
  try {
    return await fetchWithTokenRefresh(`${base}/${encodeURIComponent(key)}`, { method: 'DELETE' });
  } catch (error) {
    console.error(`Error resetting email template ${key}:`, error);
    throw error;
  }
};

export const previewEmailTemplate = async (key, draft) => {
  try {
    return await fetchWithTokenRefresh(`${base}/${encodeURIComponent(key)}/preview`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify(draft),
    });
  } catch (error) {
    console.error(`Error previewing email template ${key}:`, error);
    throw error;
  }
};

export const sendEmailTemplateTest = async (key, { to, ...draft }) => {
  try {
    return await fetchWithTokenRefresh(`${base}/${encodeURIComponent(key)}/test`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ to, ...draft }),
    });
  } catch (error) {
    console.error(`Error sending test for email template ${key}:`, error);
    throw error;
  }
};