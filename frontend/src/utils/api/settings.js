// Settings APIs: global settings, billing classes, retention, country codes
import { API_BASE_URL, getAuthHeaders, handleResponse, extractApiErrorMessage, requestNotificationsRefresh } from './client';

export const getGlobalSettings = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings`, {
      headers: getAuthHeaders()
    });
    const data = await handleResponse(response);
    // Backwards-compatible: server may return { settings, sections }
    if (data && typeof data === 'object' && (data.settings || data.sections)) {
      return data.settings || {};
    }
    return data;
  } catch (error) {
    console.error('Error fetching global settings:', error);
    throw error;
  }
};

export const fetchBillingClassProfiles = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings/billing-classes`, {
      headers: getAuthHeaders(),
    });
    const data = await handleResponse(response);
    if (Array.isArray(data?.billingClasses)) {
      return data.billingClasses;
    }
    return [];
  } catch (error) {
    console.error('Error fetching billing class profiles:', error);
    throw error;
  }
};

export const updateBillingClassProfile = async (tag, profile) => {
  try {
    const normalizedTag = String(tag || '').trim().toLowerCase();
    if (!normalizedTag) {
      throw new Error('Billing class tag is required');
    }

    const response = await fetch(`${API_BASE_URL}/settings/billing-classes/${encodeURIComponent(normalizedTag)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(profile || {}),
    });

    const data = await handleResponse(response);
    return data?.billingClass || data;
  } catch (error) {
    console.error('Error updating billing class profile:', error);
    throw error;
  }
};

export const deleteBillingClassProfile = async (tag, reassignTo = '') => {
  try {
    const normalizedTag = String(tag || '').trim().toLowerCase();
    if (!normalizedTag) {
      throw new Error('Billing class tag is required');
    }

    const response = await fetch(`${API_BASE_URL}/settings/billing-classes/${encodeURIComponent(normalizedTag)}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({
        reassignTo: String(reassignTo || '').trim().toLowerCase(),
      }),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(extractApiErrorMessage(payload, `HTTP error! status: ${response.status}`));
      error.status = response.status;
      error.payload = payload;
      throw error;
    }

    return payload;
  } catch (error) {
    console.error('Error deleting billing class profile:', error);
    throw error;
  }
};

export const getSettingsSections = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings`, {
      headers: getAuthHeaders(),
    });
    const data = await handleResponse(response);
    if (data && typeof data === 'object') return data.sections || null;
    return null;
  } catch (error) {
    console.error('Error fetching settings sections:', error);
    throw error;
  }
};

export const updateSettingsSections = async (sections) => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(sections),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error updating settings sections:', error);
    throw error;
  }
};

export const updateGlobalSettings = async (settings) => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify(settings),
    });
    const data = await handleResponse(response);
    requestNotificationsRefresh();
    return data;
  } catch (error) {
    console.error('Error updating global settings:', error);
    throw error;
  }
};

export const runRetentionCleanup = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings/retention/run`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const data = await handleResponse(response);
    requestNotificationsRefresh();
    return data;
  } catch (error) {
    console.error('Error running retention cleanup:', error);
    throw error;
  }
};

export const sendTestEmail = async ({ profile = 'management', to } = {}) => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings/test-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ profile, to }),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error sending test email:', error);
    throw error;
  }
};

export const uploadCountryCodes = async (formData) => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings/country-codes/upload`, {
      method: 'POST',
      headers: {
        ...getAuthHeaders()
      },
      body: formData,
    });
    const data = await handleResponse(response);
    requestNotificationsRefresh();
    return data;
  } catch (error) {
    console.error('Error uploading country codes:', error);
    throw error;
  }
};

export const fetchCountryCodes = async ({ search = '', page = 1, limit = 50 } = {}) => {
  try {
    const params = new URLSearchParams();
    if (String(search).trim()) {
      params.set('search', String(search).trim());
    }
    if (Number.isFinite(Number(page)) && Number(page) > 0) {
      params.set('page', String(Math.floor(Number(page))));
    }
    if (Number.isFinite(Number(limit)) && Number(limit) > 0) {
      params.set('limit', String(Math.min(Number(limit), 100)));
    }

    const response = await fetch(`${API_BASE_URL}/settings/country-codes?${params.toString()}`, {
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching country codes:', error);
    throw error;
  }
};

export const addCountryCode = async (payload) => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings/country-codes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify(payload),
    });
    const data = await handleResponse(response);
    requestNotificationsRefresh();
    return data;
  } catch (error) {
    console.error('Error adding country code:', error);
    throw error;
  }
};

export const deleteCountryCode = async (code) => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings/country-codes/${encodeURIComponent(code)}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const data = await handleResponse(response);
    requestNotificationsRefresh();
    return data;
  } catch (error) {
    console.error('Error deleting country code:', error);
    throw error;
  }
};

export const downloadCountryCodeSample = async () => {
  try {
    const response = await fetch(
      `${API_BASE_URL}/settings/country-codes/sample`,
      {
        method: 'GET',
        headers: getAuthHeaders(),
      }
    );

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(
        extractApiErrorMessage(
          data,
          `HTTP error! status: ${response.status}`
        )
      );
    }

    const blob = await response.blob();

    const url = window.URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = 'country-codes-sample.xlsx';

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Error downloading country code sample:', error);
    throw error;
  }
};


export const downloadCountryCodesSheet = async ({ search = '' } = {}) => {
  try {
    const params = new URLSearchParams();
    if (String(search).trim()) {
      params.set('search', String(search).trim());
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/country-codes/download?${params.toString()}`,
      {
        method: 'GET',
        headers: getAuthHeaders(),
      }
    );

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(
        extractApiErrorMessage(
          data,
          `HTTP error! status: ${response.status}`
        )
      );
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = 'country-codes.xlsx';

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Error downloading country codes sheet:', error);
    throw error;
  }
};
export const setExposureStartAt = async (exposureStartAt) => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings/exposure-start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ exposureStartAt }),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error setting exposure start date:', error);
    throw error;
  }
};
