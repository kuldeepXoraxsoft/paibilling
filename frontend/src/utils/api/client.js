// Shared API client: base URL, auth headers, token refresh, response handling.
// Import from this file in every other api/*.js module.

export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
export const NOTIFICATIONS_REFRESH_EVENT = 'notifications-refresh-requested';

export const requestNotificationsRefresh = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_REFRESH_EVENT));
  }
};

let isRefreshing = false;
let refreshPromise = null;

export const extractApiErrorMessage = (payload, fallback) => {
  if (!payload || typeof payload !== 'object') return fallback;

  return (
    payload.message ||
    payload.error ||
    payload.detail ||
    payload.errors?.[0]?.message ||
    fallback
  );
};

export const getAuthHeaders = () => {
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

export const handleResponse = async (response, originalRequest) => {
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

export const fetchWithTokenRefresh = async (url, options = {}) => {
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