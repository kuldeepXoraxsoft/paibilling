// Notifications APIs
import { API_BASE_URL, getAuthHeaders, handleResponse, requestNotificationsRefresh } from './client';

export const fetchNotifications = async ({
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

export const markNotificationRead = async (id) => {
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

export const markAllNotificationsRead = async () => {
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

export const deleteNotification = async (id) => {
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

export const deleteAllNotifications = async () => {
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

export const createTestNotification = async (payload = {}) => {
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