import axios from 'axios';
import { auth } from './firebase';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
});

// Customer token interceptor (refreshes Firebase ID token automatically before expiry)
api.interceptors.request.use(async (config) => {
  if (!config.headers.Authorization) {
    if (auth.currentUser) {
      try {
        const freshToken = await auth.currentUser.getIdToken();
        localStorage.setItem('customerToken', freshToken);
        config.headers.Authorization = `Bearer ${freshToken}`;
      } catch {
        const fallback = localStorage.getItem('customerToken');
        if (fallback) config.headers.Authorization = `Bearer ${fallback}`;
      }
    } else {
      const token = localStorage.getItem('customerToken');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const originalRequest = err.config;
    if (err.response?.status === 401 && !originalRequest?._retry && auth.currentUser) {
      originalRequest._retry = true;
      try {
        const refreshed = await auth.currentUser.getIdToken(true);
        localStorage.setItem('customerToken', refreshed);
        originalRequest.headers.Authorization = `Bearer ${refreshed}`;
        return api(originalRequest);
      } catch {
        // Fall through to clearing session
      }
    }

    if (err.response?.status === 401) {
      localStorage.removeItem('customerToken');
      localStorage.removeItem('customer');
    }
    return Promise.reject(err);
  }
);

// Admin API (separate instance)
const adminApi = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
});

adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('adminToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

adminApi.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('shopkeeper');
      if (window.location.pathname !== '/admin/login') {
        window.location.href = '/admin/login';
      }
    }
    return Promise.reject(err);
  }
);

export { api, adminApi };
