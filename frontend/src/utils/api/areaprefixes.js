// Area prefix APIs: list, add/update, delete, bulk upload, sample sheet, download sheet
import { API_BASE_URL, getAuthHeaders, handleResponse, extractApiErrorMessage, requestNotificationsRefresh } from './client';

export const uploadAreaPrefixes = async (formData) => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings/area-prefixes/upload`, {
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
    console.error('Error uploading area prefixes:', error);
    throw error;
  }
};

export const fetchAreaPrefixes = async ({ search = '', page = 1, limit = 50 } = {}) => {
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

    const response = await fetch(`${API_BASE_URL}/settings/area-prefixes?${params.toString()}`, {
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching area prefixes:', error);
    throw error;
  }
};

export const addAreaPrefix = async (payload) => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings/area-prefixes`, {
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
    console.error('Error adding area prefix:', error);
    throw error;
  }
};

export const deleteAreaPrefix = async (prefix) => {
  try {
    const response = await fetch(`${API_BASE_URL}/settings/area-prefixes/${encodeURIComponent(prefix)}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const data = await handleResponse(response);
    requestNotificationsRefresh();
    return data;
  } catch (error) {
    console.error('Error deleting area prefix:', error);
    throw error;
  }
};

export const downloadAreaPrefixSample = async () => {
  try {
    const response = await fetch(
      `${API_BASE_URL}/settings/area-prefixes/sample`,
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
    link.download = 'area-prefixes-sample.xlsx';

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Error downloading area prefix sample:', error);
    throw error;
  }
};

export const downloadAreaPrefixesSheet = async ({ search = '' } = {}) => {
  try {
    const params = new URLSearchParams();
    if (String(search).trim()) {
      params.set('search', String(search).trim());
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/area-prefixes/download?${params.toString()}`,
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
    link.download = 'area-prefixes.xlsx';

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Error downloading area prefixes sheet:', error);
    throw error;
  }
};