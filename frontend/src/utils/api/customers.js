// Customer / Account APIs (customers, vendors, account documents)
import { API_BASE_URL, getAuthHeaders, handleResponse, fetchWithTokenRefresh } from './client';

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


//
//   Bulk upload (backend-driven Excel template)
//
export const downloadAccountBulkTemplate = async () => {
  try {
    // Returns a Blob (same pattern as downloadAccountDocument)
    return await fetchWithTokenRefresh(`${API_BASE_URL}/customers/bulk-template`, {
      method: 'GET',
      responseType: 'blob',
    });
  } catch (error) {
    console.error('Error downloading bulk template:', error);
    throw error;
  }
};

export const uploadAccountsBulk = async (file) => {
  try {
    const formData = new FormData();
    formData.append('file', file);

    // No Content-Type header: browser sets the multipart boundary
    return await fetchWithTokenRefresh(`${API_BASE_URL}/customers/bulk-upload`, {
      method: 'POST',
      body: formData,
    });
  } catch (error) {
    console.error('Error uploading bulk accounts:', error);
    throw error;
  }
};


//
//   Documents
//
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