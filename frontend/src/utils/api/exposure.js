// Account Exposure APIs
import { API_BASE_URL, fetchWithTokenRefresh } from './client';

/**
 * Server-side export of ALL accounts' exposure.
 * params: { accountOwner?, format: 'csv' | 'excel', filename? }
 */
export const exportAccountExposure = async ({ accountOwner, format = 'excel', filename } = {}) => {
  try {
    const blob = await fetchWithTokenRefresh(`${API_BASE_URL}/exposure/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountOwner: accountOwner || undefined, format, filename }),
      responseType: 'blob',
    });

    const url = window.URL.createObjectURL(blob);
    const a   = document.createElement('a');
    a.href     = url;
    a.download = `${filename || 'Account_Exposure'}.${format === 'excel' ? 'xlsx' : 'csv'}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    return { success: true };
  } catch (error) {
    console.error('Error exporting account exposure:', error);
    throw error;
  }
};

export const fetchLiveExposure = async (accountId) => {
  try {
    return await fetchWithTokenRefresh(
      `${API_BASE_URL}/exposure/${encodeURIComponent(accountId)}`
    );
  } catch (error) {
    console.error('Error fetching live exposure:', error);
    throw error;
  }
};

export const fetchBulkLiveExposure = async (accountIds = []) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/exposure/bulk`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ accountIds }),
    });
  } catch (error) {
    console.error('Error fetching bulk live exposure:', error);
    throw error;
  }
};

export const fetchExposureAuditTrail = async (
  accountId,
  { limit = 50, offset = 0, eventType } = {}
) => {
  try {
    const params = new URLSearchParams();
    params.set('limit', String(limit));
    params.set('offset', String(offset));
    if (eventType) params.set('eventType', eventType);

    return await fetchWithTokenRefresh(
      `${API_BASE_URL}/exposure/${encodeURIComponent(accountId)}/audit?${params.toString()}`
    );
  } catch (error) {
    console.error('Error fetching exposure audit trail:', error);
    throw error;
  }
};

export const fetchExposureHistory = async (accountId, { days = 30 } = {}) => {
  try {
    const params = new URLSearchParams();
    params.set('days', String(days));

    return await fetchWithTokenRefresh(
      `${API_BASE_URL}/exposure/${encodeURIComponent(accountId)}/history?${params.toString()}`
    );
  } catch (error) {
    console.error('Error fetching exposure history:', error);
    throw error;
  }
};

export const fetchAllAccountExposure = async ({ accountOwner, page = 1, limit = 25 } = {}) => {
  try {
    const params = new URLSearchParams();
    if (accountOwner) params.set('accountOwner', accountOwner);
    params.set('page', String(page));
    params.set('limit', String(limit));

    return await fetchWithTokenRefresh(`${API_BASE_URL}/exposure?${params.toString()}`);
  } catch (error) {
    console.error('Error fetching all account exposure:', error);
    throw error;
  }
};