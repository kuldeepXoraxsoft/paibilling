// Billing APIs: invoices, payments, vendor invoices, billing automation
import { API_BASE_URL, getAuthHeaders, handleResponse, fetchWithTokenRefresh, requestNotificationsRefresh, extractApiErrorMessage } from './client';

// ---- Invoices ----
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

// ---- Payments ----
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
export const deletePayment = async (id) => {
  try {
    const response = await fetch(`${API_BASE_URL}/billing/payments/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    const data = await handleResponse(response);
    requestNotificationsRefresh();
    return data;
  } catch (error) {
    console.error(`Error deleting payment ${id}:`, error);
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

// ---- Vendor Invoices ----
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