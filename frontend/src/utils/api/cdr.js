// CDR (Call Detail Records) APIs
import { API_BASE_URL, fetchWithTokenRefresh } from './client';

export const fetchCDRs = async () => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/cdr`);
  } catch (error) {
    console.error('Error fetching CDRs:', error);
    throw error;
  }
};

export const fetchCDRCount = async () => {
  try {
    const data = await fetchWithTokenRefresh(`${API_BASE_URL}/cdr/count`);
    return Number(data?.count || 0);
  } catch (error) {
    console.error('Error fetching CDR count:', error);
    throw error;
  }
};

export const downloadCDRCSV = async ({ startTime, endTime, accountId, cdrSide = 'all' }) => {
  try {
    const params = new URLSearchParams({ startTime, endTime });
    if (accountId && accountId !== 'all') {
      params.set('accountId', accountId);
    }
    if (cdrSide && cdrSide !== 'all') {
      params.set('cdrSide', cdrSide);
    }

    const blob = await fetchWithTokenRefresh(`${API_BASE_URL}/cdr/export?${params.toString()}`, {
      responseType: 'blob'
    });

    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cdrs_${startTime}_to_${endTime}.csv`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    a.remove();
    return { success: true };
  } catch (error) {
    console.error('Error downloading CDR CSV:', error);
    throw error;
  }
};

export const fetchMissingGateways = async ({ startDate, endDate, search = '', vendorReport = false, page = 1, limit = 25 } = {}) => {
  try {
    const params = new URLSearchParams();
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (search) params.set('search', search);
    if (vendorReport) params.set('vendorReport', 'true');
    params.set('page', String(page));
    params.set('limit', String(limit));

    return await fetchWithTokenRefresh(`${API_BASE_URL}/cdr/missing-gateways?${params.toString()}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      }
    });
  } catch (error) {
    console.error('Error fetching missing gateways:', error);
    throw error;
  }
};

export const createCDR = async (cdrData) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/cdr`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cdrData),
    });
  } catch (error) {
    console.error('Error creating CDR:', error);
    throw error;
  }
};

export const bulkCreateCDRs = async (cdrsData) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/cdr/bulk`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cdrsData),
    });
  } catch (error) {
    console.error('Error bulk creating CDRs:', error);
    throw error;
  }
};

export const updateCDR = async (id, cdrData) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/cdr/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cdrData),
    });
  } catch (error) {
    console.error('Error updating CDR:', error);
    throw error;
  }
};

export const deleteCDR = async (id) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/cdr/${id}`, {
      method: 'DELETE',
    });
  } catch (error) {
    console.error('Error deleting CDR:', error);
    throw error;
  }
};