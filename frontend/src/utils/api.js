const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
const NOTIFICATIONS_REFRESH_EVENT = 'notifications-refresh-requested';

const requestNotificationsRefresh = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_REFRESH_EVENT));
  }
};


let isRefreshing = false;
let refreshPromise = null;

const extractApiErrorMessage = (payload, fallback) => {
  if (!payload || typeof payload !== 'object') return fallback;

  return (
    payload.message ||
    payload.error ||
    payload.detail ||
    payload.errors?.[0]?.message ||
    fallback
  );
};

const getAuthHeaders = () => {
  const accessToken = localStorage.getItem('accessToken') || sessionStorage.getItem('accessToken');
  return accessToken ? { 'Authorization': `Bearer ${accessToken}` } : {};
};

const refreshAccessToken = async () => {
  try {
    const refreshToken = localStorage.getItem('refreshToken') || sessionStorage.getItem('refreshToken');
    if (!refreshToken) {
      throw new Error('No refresh token available');
    }

    const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Token refresh failed');
    }

    // Determine which storage was used
    const storage = localStorage.getItem('accessToken') ? localStorage : sessionStorage;
    storage.setItem('accessToken', data.accessToken);
    if (data.refreshToken) {
      storage.setItem('refreshToken', data.refreshToken);
    }

    return data.accessToken;
  } catch (error) {
    console.error('Token refresh error:', error);
    // Clear auth and redirect to login
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    sessionStorage.removeItem('accessToken');
    sessionStorage.removeItem('refreshToken');
    sessionStorage.removeItem('user');
    window.location.href = '/';
    throw error;
  }
};

const handleResponse = async (response, originalRequest) => {
  if (response.status === 401) {
    // Try to refresh token if we haven't already
    if (!isRefreshing) {
      isRefreshing = true;
      try {
        refreshPromise = refreshAccessToken();
        await refreshPromise;
        isRefreshing = false;
        refreshPromise = null;
        
        // Retry original request with new token
        if (originalRequest) {
          const retryResponse = await fetch(originalRequest.url, {
            ...originalRequest.options,
            headers: {
              ...originalRequest.options.headers,
              ...getAuthHeaders(),
            },
          });
          return await handleResponse(retryResponse);
        }
      } catch (error) {
        isRefreshing = false;
        refreshPromise = null;
        throw error;
      }
    } else if (refreshPromise) {
      // Wait for ongoing refresh
      try {
        await refreshPromise;
        // Retry original request with new token
        if (originalRequest) {
          const retryResponse = await fetch(originalRequest.url, {
            ...originalRequest.options,
            headers: {
              ...originalRequest.options.headers,
              ...getAuthHeaders(),
            },
          });
          return await handleResponse(retryResponse);
        }
      } catch (error) {
        throw error;
      }
    }
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: 'Network error' }));
    const err = new Error(
      extractApiErrorMessage(body, `HTTP error! status: ${response.status}`),
    );

    err.status = response.status;
    err.rowErrors = body?.rowErrors;
    err.body = body;
    throw err;
  }
  return response.json();
};

const fetchWithTokenRefresh = async (url, options = {}) => {
  const { responseType = 'json', ...fetchOptions } = options;
  
  const response = await fetch(url, {
    ...fetchOptions,
    headers: {
      ...getAuthHeaders(),
      ...fetchOptions.headers,
    },
  });

  // Handle 401 with token refresh
  if (response.status === 401) {
    if (!isRefreshing) {
      isRefreshing = true;
      try {
        refreshPromise = refreshAccessToken();
        await refreshPromise;
        isRefreshing = false;
        refreshPromise = null;
        
        // Retry original request with new token
        const retryResponse = await fetch(url, {
          ...fetchOptions,
          headers: {
            ...getAuthHeaders(),
            ...fetchOptions.headers,
          },
        });
        
        if (retryResponse.status === 401) {
          throw new Error('Unauthorized');
        }
        
        if (!retryResponse.ok) {
          const error = await retryResponse.json().catch(() => ({ error: 'Network error' }));
          throw new Error(extractApiErrorMessage(error, `HTTP error! status: ${retryResponse.status}`));
        }
        
        return responseType === 'blob' ? await retryResponse.blob() : await retryResponse.json();
      } catch (error) {
        isRefreshing = false;
        refreshPromise = null;
        throw error;
      }
    } else if (refreshPromise) {
      // Wait for ongoing refresh
      try {
        await refreshPromise;
        const retryResponse = await fetch(url, {
          ...fetchOptions,
          headers: {
            ...getAuthHeaders(),
            ...fetchOptions.headers,
          },
        });
        
        if (retryResponse.status === 401) {
          throw new Error('Unauthorized');
        }
        
        if (!retryResponse.ok) {
          const error = await retryResponse.json().catch(() => ({ error: 'Network error' }));
          throw new Error(extractApiErrorMessage(error, `HTTP error! status: ${retryResponse.status}`));
        }
        
        return responseType === 'blob' ? await retryResponse.blob() : await retryResponse.json();
      } catch (error) {
        throw error;
      }
    }
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Network error' }));
    throw new Error(extractApiErrorMessage(error, `HTTP error! status: ${response.status}`));
  }

  return responseType === 'blob' ? await response.blob() : await response.json();
};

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

export const fetchMissingGateways = async ({ startDate, endDate, search = '',vendorReport = false, page = 1, limit = 25 } = {}) => {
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

export const fetchCustomers = async (params = {}) => {
  try {
    const query = new URLSearchParams(params).toString();
    const url = query ? `${API_BASE_URL}/customers?${query}` : `${API_BASE_URL}/customers`;
    const data = await fetchWithTokenRefresh(url);
    return {
      accounts: data.accounts || [],
      total: Number(data.total || 0),
      page: Number(data.page || 1),
      limit: Number(data.limit || params.limit || 50),
      totalPages: Number(data.totalPages || 1),
    };
  } catch (error) {
    console.error('Error fetching customers:', error);
    throw error;
  }
};

export const fetchVendors = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/accounts?role=vendor&role=both`, {
      headers: getAuthHeaders()
    });
    const data = await handleResponse(response);
    return data.accounts || [];
  } catch (error) {
    console.error('Error fetching vendors:', error);
    throw error;
  }
};

export const createCustomer = async (customerData) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(customerData),
    });
  } catch (error) {
    console.error('Error creating customer:', error);
    throw error;
  }
};

export const sendTestEmail = async ({ profile = 'management', to } = {}) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/settings/test-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ profile, to }),
    });
  } catch (error) {
    console.error('Error sending test email:', error);
    throw error;
  }
};

export const bulkCreateCustomers = async ({ accounts, continueOnError = true }) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/customers/bulk`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ accounts, continueOnError }),
    });
  } catch (error) {
    console.error('Error bulk creating customers:', error);
    throw error;
  }
};

export const updateCustomer = async (id, customerData) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/customers/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(customerData),
    });
  } catch (error) {
    console.error('Error updating customer:', error);
    throw error;
  }
};

export const uploadAccountDocument = async (accountId, { title, file }) => {
  try {
    const formData = new FormData();
    formData.append('title', title);
    formData.append('file', file);

    return await fetchWithTokenRefresh(`${API_BASE_URL}/customers/${accountId}/documents`, {
      method: 'POST',
      body: formData,
    });
  } catch (error) {
    console.error('Error uploading account document:', error);
    throw error;
  }
};

export const deleteAccountDocument = async (accountId, documentId) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/customers/${accountId}/documents/${documentId}`, {
      method: 'DELETE',
    });
  } catch (error) {
    console.error('Error deleting account document:', error);
    throw error;
  }
};

export const downloadAccountDocument = async (accountId, documentId, documentName) => {
  try {
    const blob = await fetchWithTokenRefresh(`${API_BASE_URL}/customers/${accountId}/documents/${documentId}/download`, {
      method: 'GET',
      responseType: 'blob',
    });

    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = documentName || `document-${documentId}`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  } catch (error) {
    console.error('Error downloading account document:', error);
    throw error;
  }
};

export const viewAccountDocument = (accountId, documentId) => {
  try {
    const token = localStorage.getItem('authToken');
    const url = `${API_BASE_URL}/customers/${accountId}/documents/${documentId}/view`;
    const documentUrl = token ? `${url}?token=${encodeURIComponent(token)}` : url;
    window.open(documentUrl, '_blank', 'noopener,noreferrer');
  } catch (error) {
    console.error('Error opening document viewer:', error);
    throw error;
  }
};

export const deleteCustomer = async (id) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/customers/${id}`, {
      method: 'DELETE',
    });
  } catch (error) {
    console.error('Error deleting customer:', error);
    throw error;
  }
};

// Report APIs
export const fetchReportAccounts = async () => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/reports/accounts`);
  } catch (error) {
    console.error('Error fetching report accounts:', error);
    throw error;
  }
};

export const generateReport = async (type, params) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/reports/${type}`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params)
    });
  } catch (error) {
    console.error(`Error generating ${type}:`, error);
    throw error;
  }
};

export const exportReport = async (data, format, fileName, meta = {}) => {
  try {
    const response = await fetch(`${API_BASE_URL}/reports/export-report`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify({ data, format, fileName, meta })
    });
    
    if (response.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('user');
      window.location.href = '/';
      return;
    }

    if (!response.ok) throw new Error('Export failed');
    
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName || 'report'}.${format === 'excel' ? 'xlsx' : 'csv'}`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    a.remove();
    return { success: true };
  } catch (error) {
    console.error('Error exporting report:', error);
    throw error;
  }
};

export const exportSOA = async (params) => {
  try {
    const response = await fetch(`${API_BASE_URL}/reports/export-soa`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify(params)
    });
    
    if (response.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('user');
      window.location.href = '/';
      return;
    }

    if (!response.ok) throw new Error('Export failed');
    
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SOA_${params.account?.accountName || 'Report'}.xlsx`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    a.remove();
    return { success: true };
  } catch (error) {
    console.error('Error exporting SOA:', error);
    throw error;
  }
};

export const exportAccountExposure = async (params) => {
  try {
    const blob = await fetchWithTokenRefresh(`${API_BASE_URL}/exposure/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),   // { data, format, filename, startDate, endDate }
      responseType: 'blob',
    });

    const url  = window.URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `${params.filename || 'Account_Exposure'}.${params.format === 'excel' ? 'xlsx' : 'csv'}`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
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

export const fetchAllAccountExposure = async ({ accountOwner, page = 1, limit = 10 } = {}) => {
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

export const sendSOAEmail = async (params) => {
  try {
    const response = await fetch(`${API_BASE_URL}/reports/send-soa-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify(params),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error sending SOA email:', error);
    throw error;
  }
};
 


// Billing APIs
export const fetchInvoices = async (params = {}) => {
  try {
    // Remove null/undefined/empty values before serializing
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([_, v]) => v != null && v !== '')
    );
    const query = new URLSearchParams(cleanParams).toString();
    const url = query
      ? `${API_BASE_URL}/billing/invoices?${query}`
      : `${API_BASE_URL}/billing/invoices`;

    const response = await fetch(url, { headers: getAuthHeaders() });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching invoices:', error);
    throw error;
  }
};

export const searchInvoicesByAccountName = async (accountName, params = {}) => {
  try {
    const cleanParams = Object.fromEntries(
      Object.entries({ accountName, ...params }).filter(([_, v]) => v != null && v !== '')
    );
    const query = new URLSearchParams(cleanParams).toString();
    const url = `${API_BASE_URL}/billing/invoices/search?${query}`;

    const response = await fetch(url, { headers: getAuthHeaders() });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error searching invoices by account name:', error);
    throw error;
  }
};

export const fetchLiteInvoices = async (params = {}) => {
  try {
    const query = new URLSearchParams(params).toString();
    const url = query
      ? `${API_BASE_URL}/billing/invoices/lite?${query}`
      : `${API_BASE_URL}/billing/invoices/lite`;

    const response = await fetch(url, {
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching lite invoices:', error);
    throw error;
  }
};

export const fetchInvoiceById = async (id) => {
  try {
    const response = await fetch(`${API_BASE_URL}/billing/invoices/${id}`, {
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`Error fetching invoice ${id}:`, error);
    throw error;
  }
};

export const fetchInvoiceItems = async (id) => {
  try {
    const response = await fetch(`${API_BASE_URL}/billing/invoices/${id}/items`, {
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`Error fetching items for invoice ${id}:`, error);
    throw error;
  }
};

export const generateInvoice = async (invoiceData) => {
  try {
    const response = await fetch(`${API_BASE_URL}/billing/invoices/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify(invoiceData),
    });
    const data = await handleResponse(response);
    requestNotificationsRefresh();
    return data;
  } catch (error) {
    console.error('Error generating invoice:', error);
    throw error;
  }
};

export const updateInvoiceStatus = async (id, statusData) => {
  try {
    const response = await fetch(`${API_BASE_URL}/billing/invoices/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify(statusData),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`Error updating invoice ${id}:`, error);
    throw error;
  }
};

export const getEmailJobsStatus = async (jobIds) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/billing/invoices/email-jobs/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobIds }),
    });
  } catch (error) {
    console.error('Error fetching email job statuses:', error);
    throw error;
  }
};

export const deleteInvoice = async (id) => {
  try {
    const response = await fetch(`${API_BASE_URL}/billing/invoices/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`Error deleting invoice ${id}:`, error);
    throw error;
  }
};

export const deleteInvoices = async (invoiceIds) => {
  try {
    const response = await fetch(`${API_BASE_URL}/billing/invoices/bulk-delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ invoiceIds }),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error deleting invoices:', error);
    throw error;
  }
};

export const downloadInvoice = async (id, invoiceNumber) => {
  try {
    const response = await fetch(`${API_BASE_URL}/billing/invoices/${id}/download`, {
      headers: getAuthHeaders()
    });

    if (response.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('user');
      window.location.href = '/';
      return;
    }

    if (!response.ok) {
      // Try to extract error message from response
      let errorMsg = 'Download failed';
      const contentType = response.headers.get('content-type');
      
      if (contentType && contentType.includes('application/json')) {
        try {
          const errorData = await response.json();
          errorMsg = errorData.error || errorMsg;
        } catch (e) {
          errorMsg = response.statusText || errorMsg;
        }
      } else {
        errorMsg = response.statusText || errorMsg;
      }
      
      throw new Error(errorMsg);
    }
    
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Invoice_${invoiceNumber || id}.pdf`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    a.remove();
    return { success: true };
  } catch (error) {
    console.error(`Error downloading invoice ${id}:`, error);
    throw error;
  }
};

export const sendInvoiceEmail = async (id, payload = {}) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/billing/invoices/${id}/send-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),   // { recipients, cc }
    });
  } catch (error) {
    console.error(`Error sending email for invoice ${id}:`, error);
    throw error;
  }
};

export const bulkSendInvoiceEmails = async (invoiceIds) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/billing/invoices/bulk-send-emails`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoiceIds }),
    });
  } catch (error) {
    console.error('Error bulk sending invoice emails:', error);
    throw error;
  }
};

export const invoicePayment = async (paymentData) => {
  try {
    const data = await fetchWithTokenRefresh(`${API_BASE_URL}/billing/invoice-payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(paymentData),
    });
    requestNotificationsRefresh();
    return data;
  } catch (error) {
    console.error('Error recording payment:', error);
    throw error;
  }
};



export const fetchPayments = async (params = {}) => {
  try {
    const query = new URLSearchParams(params).toString();
    const url = query
      ? `${API_BASE_URL}/billing/payments?${query}`
      : `${API_BASE_URL}/billing/payments`;

    const response = await fetch(url, {
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching payments:', error);
    throw error;
  }
};

export const fetchCustomerOutstanding = async (customerId) => {
  try {
    const response = await fetch(`${API_BASE_URL}/billing/customers/${customerId}/outstanding`, {
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`Error fetching outstanding for customer ${customerId}:`, error);
    throw error;
  }
};

export const fetchVendorUsage = async (payload) => {
  try {
    const response = await fetch(`${API_BASE_URL}/billing/vendor-usage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify(payload),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching vendor usage:', error);
    throw error;
  }
};

export const runBillingAutomation = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/billing/automation/run`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error running billing automation:', error);
    throw error;
  }
};

// Dashboard APIs
export const fetchDashboardStats = async (params = {}) => {
  try {
    const query = new URLSearchParams(params).toString();
    const url = query
      ? `${API_BASE_URL}/dashboard/stats?${query}`
      : `${API_BASE_URL}/dashboard/stats`;
    const response = await fetch(url, {
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching dashboard stats:', error);
    throw error;
  }
};

export const fetchTopDestinations = async (params = {}) => {
  try {
    const query = new URLSearchParams(params).toString();
    const url = query
      ? `${API_BASE_URL}/dashboard/top-destinations?${query}`
      : `${API_BASE_URL}/dashboard/top-destinations`;
    const response = await fetch(url, {
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching top destinations:', error);
    throw error;
  }
};

// User APIs
export const createUser = async (userData) => {
  try {
    const response = await fetch(`${API_BASE_URL}/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify(userData),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error creating user:', error);
    throw error;
  }
};
export const fetchUsers = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/users`, {
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching users:', error);
    throw error;
  }
};

export const deleteUser = async (id) => {
  try {
    const response = await fetch(`${API_BASE_URL}/users/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error deleting user:', error);
    throw error;
  }
};

export const updateUser = async (id, userData) => {
  try {
    const response = await fetch(`${API_BASE_URL}/users/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify(userData),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error updating user:', error);
    throw error;
  }
};

export const uploadVendorInvoice = async (formData) => {
  try {
    const response = await fetch(`${API_BASE_URL}/vendor-invoices`, {
      method: 'POST',
      headers: {
        ...getAuthHeaders()
      },
      body: formData,
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error uploading vendor invoice:', error);
    throw error;
  }
};

export const previewVendorInvoiceUsage = async (payload) => {
  try {
    const response = await fetch(`${API_BASE_URL}/vendor-invoices/usage-preview`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(payload),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error previewing vendor invoice usage:', error);
    throw error;
  }
};

export const fetchVendorInvoices = async (params = {}) => {
  try {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([_, v]) => v != null && v !== '')
    );
    const query = new URLSearchParams(cleanParams).toString();
    const url = query
      ? `${API_BASE_URL}/vendor-invoices?${query}`
      : `${API_BASE_URL}/vendor-invoices`;

    const response = await fetch(url, {
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching vendor invoices:', error);
    throw error;
  }
};

export const markInvoiceAsPaid = async (id) => {
  try {
    const response = await fetch(`${API_BASE_URL}/vendor-invoices/${id}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify({ status: 'paid' }),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`Error marking vendor invoice ${id} as paid:`, error);
    throw error;
  }
};

export const recordVendorInvoicePayment = async (id, payload = {}) => {
  try {
    const response = await fetch(`${API_BASE_URL}/vendor-invoices/${id}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify({
        status: 'paid',
        ...payload,
      }),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`Error recording payment for vendor invoice ${id}:`, error);
    throw error;
  }
};

export const fetchVendorInvoiceFiles = async (id) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/vendor-invoices/${id}/files`, {
      method: 'GET',
    });
  } catch (error) {
    console.error(`Error fetching files for vendor invoice ${id}:`, error);
    throw error;
  }
};

export const downloadVendorInvoiceFileBlob = async (id, fileIndex, disposition = 'attachment') => {
  try {
    const query = new URLSearchParams({ disposition }).toString();
    return await fetchWithTokenRefresh(`${API_BASE_URL}/vendor-invoices/${id}/files/${fileIndex}/download?${query}`, {
      method: 'GET',
      responseType: 'blob',
    });
  } catch (error) {
    console.error(`Error downloading file ${fileIndex} for vendor invoice ${id}:`, error);
    throw error;
  }
};

export const deleteVendorInvoiceFile = async (id, fileIndex) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/vendor-invoices/${id}/files/${fileIndex}`, {
      method: 'DELETE',
    });
  } catch (error) {
    console.error(`Error deleting file ${fileIndex} for vendor invoice ${id}:`, error);
    throw error;
  }
};

export const updateVendorInvoice = async (id, payload) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/vendor-invoices/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    console.error(`Error updating vendor invoice ${id}:`, error);
    throw error;
  }
};

export const uploadFilesToVendorInvoice = async (id, formData) => {
  try {
    const response = await fetch(`${API_BASE_URL}/vendor-invoices/${id}/files`, {
      method: 'POST',
      headers: {
        ...getAuthHeaders(),
      },
      body: formData,
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`Error uploading files to vendor invoice ${id}:`, error);
    throw error;
  }
};

export const recordPayment = async (paymentData) => {
  try {
    const response = await fetch(`${API_BASE_URL}/billing/account/record-payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify(paymentData),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error processing topup:', error);
    throw error;
  }
};

export const deletevendorinvoice = async (id) => {
  try {
    const response = await fetch(`${API_BASE_URL}/vendor-invoices/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error(`Error deleting vendor invoice ${id}:`, error);
    throw error;
  }
};

// Settings and Notifications APIs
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
 //================= Notifications APIs ================//
const fetchNotifications = async ({
  page = 1,
  limit = 10,
  unreadOnly = false,
} = {}) => {
  const query = new URLSearchParams({
    page,
    limit,
    unreadOnly,
  }).toString();

  const response = await fetch(
    `${API_BASE_URL}/notifications?${query}`,
    {
      headers: getAuthHeaders(),
    }
  );

  return await handleResponse(response);
};

const markNotificationRead = async (id) => {
  try {
    const response = await fetch(`${API_BASE_URL}/notifications/${id}/read`, {
      method: 'PATCH',
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error marking notification read:', error);
    throw error;
  }
};

const markAllNotificationsRead = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/notifications/read-all`, {
      method: 'PATCH',
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error marking all notifications read:', error);
    throw error;
  }
};

const deleteNotification = async (id) => {
  try {
    const response = await fetch(`${API_BASE_URL}/notifications/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error deleting notification:', error);
    throw error;
  }
};

const deleteAllNotifications = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/notifications`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error deleting all notifications:', error);
    throw error;
  }
};
const createTestNotification = async (payload = {}) => {
  try {
    const response = await fetch(`${API_BASE_URL}/notifications/test`, {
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
    console.error('Error creating test notification:', error);
    throw error;
  }
};
export {
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  deleteAllNotifications,
  createTestNotification
};

const RATE_BASE = (rateType) =>
  rateType === "vendor" ? "vendor-rates" : "customer-rates";

export const uploadCustomerRates = async (accountId, trunk, file, rateType, options = {}) => {
  try {
    const { mode = "update", cutoffDate } = options;
    const formData = new FormData();
    formData.append("file", file);
    formData.append("accountId", accountId);
    formData.append("trunk", trunk);
    formData.append("rateType", rateType);
    formData.append("mode", mode);
    if (mode === "replace" && cutoffDate) {
      formData.append("cutoffDate", cutoffDate);
    }

    const response = await fetch(`${API_BASE_URL}/${RATE_BASE(rateType)}/upload`, {
      method: "POST",
      headers: getAuthHeaders(true), // apne existing multipart headers helper use karo
      body: formData,
    });
    return await handleResponse(response);
  } catch (error) {
    console.error("Error uploading customer rates:", error);
    throw error;
  }
};

export const createCustomerRate = async (payload) => {
  try {
    const { rateType = "customer" } = payload;
    return await fetchWithTokenRefresh(`${API_BASE_URL}/${RATE_BASE(rateType)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    console.error("Error creating rate:", error);
    throw error;
  }
};

export const fetchCustomerRates = async (params = {}) => {
  try {
    const { rateType = "customer", ...rest } = params;
    const cleanParams = Object.fromEntries(
      Object.entries({ ...rest, rateType }).filter(
        ([, v]) => v !== undefined && v !== null && v !== "",
      ),
    );
    const query = new URLSearchParams(cleanParams).toString();
    const url = query
      ? `${API_BASE_URL}/${RATE_BASE(rateType)}?${query}`
      : `${API_BASE_URL}/${RATE_BASE(rateType)}`;

    const response = await fetch(url, {
      headers: getAuthHeaders()
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching customer rates:', error);
    throw error;
  }
};

export const fetchCustomerRatesChanges = async (accountId, trunk, rateType = "customer") => {
  try {
    const response = await fetch(
      `${API_BASE_URL}/${RATE_BASE(rateType)}/${accountId}/${encodeURIComponent(trunk)}/changes`,
      { headers: getAuthHeaders() }
    );
    return await handleResponse(response);
  } catch (error) {
    console.error(`Error fetching ${rateType} rate changes for account ${accountId}, trunk ${trunk}:`, error);
    throw error;
  }
};

export const sendCustomerRatesEmail = async (accountId, trunk, { recipients = [], cc = [] } = {}) => {
  try {
    const response = await fetch(
      `${API_BASE_URL}/customer-rates/${accountId}/${encodeURIComponent(trunk)}/send-email`,
      {
        method: 'POST',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ recipients, cc }),
      }
    );
    return await handleResponse(response);
  } catch (error) {
    console.error(`Error sending customer rates email for account ${accountId}, trunk ${trunk}:`, error);
    throw error;
  }
};

export const patchCustomerRate = async (id, updatedFields, rateType = "customer") => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/${RATE_BASE(rateType)}/${id}/rate`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedFields),
    });
  } catch (error) {
    console.error(`Error patching ${rateType} rate ${id}:`, error);
    throw error;
  }
};

export const deleteCustomerRateRow = async (id, options = {}, rateType = "customer") => {
  try {
    const { mode = "now", cutoffDate, scope } = options;
    return await fetchWithTokenRefresh(`${API_BASE_URL}/${RATE_BASE(rateType)}/${id}/rate`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, cutoffDate, scope }),
    });
  } catch (error) {
    console.error(`Error deleting ${rateType} rate row ${id}:`, error);
    throw error;
  }
};

export const bulkDeleteCustomerRateRows = async (rateIds, options = {}, rateType = "customer") => {
  try {
    const { mode = "now", cutoffDate, scope } = options;
    return await fetchWithTokenRefresh(`${API_BASE_URL}/${RATE_BASE(rateType)}/rate/bulk`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rateIds, mode, cutoffDate, scope }),
    });
  } catch (error) {
    console.error(`Error bulk deleting ${rateType} rate rows:`, error);
    throw error;
  }
};

export const bulkPatchCustomerRates = async (rates, rateType = "customer") => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/${RATE_BASE(rateType)}/rate/bulk`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rates }),
    });
  } catch (error) {
    console.error(`Error bulk patching ${rateType} rates:`, error);
    throw error;
  }
};

export const fetchRateUploadHistory = async (params = {}) => {
  try {
    const { rateType = "customer", ...rest } = params;
    const query = new URLSearchParams(
      Object.fromEntries(
        Object.entries({ ...rest, rateType }).filter(([, v]) => v !== undefined && v !== ""),
      ),
    ).toString();
    const url = query
      ? `${API_BASE_URL}/${RATE_BASE(rateType)}/upload-history?${query}`
      : `${API_BASE_URL}/${RATE_BASE(rateType)}/upload-history`;

    const response = await fetch(url, { headers: getAuthHeaders() });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching rate upload history:', error);
    throw error;
  }
};

export const downloadRateUploadFile = async (historyId, suggestedFileName, rateType = "customer") => {
  try {
    const response = await fetch(
      `${API_BASE_URL}/${RATE_BASE(rateType)}/upload-history/${historyId}/download`,
      { headers: getAuthHeaders() },
    );
    if (!response.ok) {
      throw new Error(`Download failed with status ${response.status}`);
    }
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = suggestedFileName || `rate-upload-${historyId}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error(`Error downloading rate upload file ${historyId}:`, error);
    throw error;
  }
};

export const exportCustomerRates = async (accountId, trunk, search = "", rateType = "customer") => {
  try {
    const params = new URLSearchParams({ accountId, trunk });
    if (search) params.append("search", search);

    const response = await fetch(`${API_BASE_URL}/${RATE_BASE(rateType)}/export?${params.toString()}`, {
      headers: getAuthHeaders(),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({ error: "Export failed" }));
      const err = new Error(body?.error || `HTTP error! status: ${response.status}`);
      err.status = response.status;
      throw err;
    }

    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="?([^"]+)"?/);
    const filename = match ? match[1] : `rates_${Date.now()}.xlsx`;

    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error("Error exporting customer rates:", error);
    throw error;
  }
};

export const fetchRateHistory = async (accountId, areaPrefix, { trunk, rateType = "customer" } = {}) => {
  try {
    const query = new URLSearchParams(
      Object.fromEntries(
        Object.entries({ trunk, rateType }).filter(([, v]) => v !== undefined && v !== ""),
      ),
    ).toString();
    const url = `${API_BASE_URL}/${RATE_BASE(rateType)}/history/${accountId}/${encodeURIComponent(areaPrefix)}${query ? `?${query}` : ""}`;
    const response = await fetch(url, { headers: getAuthHeaders() });
    return await handleResponse(response);
  } catch (error) {
    console.error("Error fetching rate history:", error);
    throw error;
  }
};

export const bulkPatchCustomerRatesCommon = async (
  rateIds,
  fields,
  effectiveDate,
  rateType = "customer",
) => {
  try {
    return await fetchWithTokenRefresh(`${API_BASE_URL}/${RATE_BASE(rateType)}/rate/bulk`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rateIds, updatedFields: fields, effectiveDate }),
    });
  } catch (error) {
    console.error(`Error bulk-common patching ${rateType} rates:`, error);
    throw error;
  }
};

export const downloadSampleFile = async (rateType = "customer") => {
  try {
    const response = await fetch(`${API_BASE_URL}/${RATE_BASE(rateType)}/sample`, {
      headers: getAuthHeaders(),
    });
 
    if (!response.ok) {
      const body = await response.json().catch(() => ({ error: "Failed to download sample sheet" }));
      const err = new Error(body?.error || `HTTP error! status: ${response.status}`);
      err.status = response.status;
      throw err;
    }
 
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "rate_upload_sample.xlsx";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error("Error downloading sample sheet:", error);
    throw error;
  }
};