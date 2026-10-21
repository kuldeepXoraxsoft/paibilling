import { API_BASE_URL, fetchWithTokenRefresh } from "./client";


const parseResponse = async (response, fallbackMessage) => {
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.error || fallbackMessage);
    error.status = response.status;
    throw error;
  }

  return data;
};
// Logged-in user ke endpoints (token refresh wala wrapper)
const post = async (path, body) => {
  return fetchWithTokenRefresh(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
};

// Public endpoints (login/refresh) ke liye plain fetch.
// 401 par token refresh trigger nahi hona chahiye, warna loop ban sakta hai.
const publicPost = async (path, body, headers = {}) => {
  return fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
};

export const login = async (email, password) => {
  const response = await publicPost("/auth/login", { email, password });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Login failed");
  }

  return data; // { accessToken, refreshToken, user }
};

export const refreshToken = async (token) => {
  if (!token) {
    throw new Error("No refresh token available");
  }

  const response = await publicPost("/auth/refresh", { refreshToken: token });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Token refresh failed");
  }

  return data; // { accessToken, refreshToken, user }
};

// Logout ke liye access token argument me aata hai (plain fetch, taaki
// expired token par refresh loop na bane). Error throw nahi karta,
// kyunki client ko backend fail hone par bhi clear karna hai.
export const logout = async (accessToken) => {
  if (!accessToken) return;

  await publicPost(
    "/auth/logout",
    {},
    { Authorization: `Bearer ${accessToken}` }
  );
};

export const forgotPassword = async (email) => {
  const response = await publicPost("/auth/forgot-password", { email });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Failed to send reset link");
  }

  return data;
};

export const resetPassword = async (token, newPassword) => {
  const response = await publicPost("/auth/reset-password", { token, newPassword });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Failed to reset password");
  }

  return data;
};