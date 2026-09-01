// Customer / Vendor Rates APIs (RATE_BASE switches endpoint by rateType)
import { API_BASE_URL, getAuthHeaders, handleResponse, fetchWithTokenRefresh } from './client';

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

// export const sendCustomerRatesEmail = async (accountId, trunk, { recipients = [], cc = [] } = {}) => {
//   try {
//     const response = await fetch(
//       `${API_BASE_URL}/customer-rates/${accountId}/${encodeURIComponent(trunk)}/send-email`,
//       {
//         method: 'POST',
//         headers: {
//           ...getAuthHeaders(),
//           'Content-Type': 'application/json',
//         },
//         body: JSON.stringify({ recipients, cc }),
//       }
//     );
//     return await handleResponse(response);
//   } catch (error) {
//     console.error(`Error sending customer rates email for account ${accountId}, trunk ${trunk}:`, error);
//     throw error;
//   }
// };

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
// api.js — dono ye same naye route ko hit karenge
export const bulkCommonUpdateCustomerRatesBySelector = async ({ selector, fields, effectiveDate, rateType = "customer" }) => {
  return await fetchWithTokenRefresh(`${API_BASE_URL}/${RATE_BASE(rateType)}/rate/bulk-common`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selector, fields, effectiveDate, rateType }),
  });
};

export const bulkCommonUpdateCustomerRates = async (rateIds, fields, effectiveDate, rateType = "customer") => {
  return await fetchWithTokenRefresh(`${API_BASE_URL}/${RATE_BASE(rateType)}/rate/bulk-common`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rateIds, fields, effectiveDate, rateType }),
  });
};

export const bulkDeleteCustomerRatesBySelector = async ({ selector, mode = "now", cutoffDate, rateType = "customer" }) => {
  return await fetchWithTokenRefresh(`${API_BASE_URL}/${RATE_BASE(rateType)}/rate/bulk`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selector, mode, cutoffDate, rateType }),
  });
};

export const sendCustomerRatesEmail = async (accountId, trunk, { recipients = [], cc = [], billingExceptions } = {}) => {
  try {
    const response = await fetch(
      `${API_BASE_URL}/customer-rates/${accountId}/${encodeURIComponent(trunk)}/send-email`,
      {
        method: 'POST',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ recipients, cc, billingExceptions }),
      }
    );
    return await handleResponse(response);
  } catch (error) {
    console.error(`Error sending customer rates email for account ${accountId}, trunk ${trunk}:`, error);
    throw error;
  }
};

export const fetchDefaultBillingExceptions = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/customer-rates/billing-exceptions/default`, {
      headers: getAuthHeaders(),
    });
    return await handleResponse(response);
  } catch (error) {
    console.error('Error fetching default billing exceptions:', error);
    throw error;
  }
};
