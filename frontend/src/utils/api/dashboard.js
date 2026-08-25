// Dashboard APIs
import { API_BASE_URL, getAuthHeaders, handleResponse } from './client';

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