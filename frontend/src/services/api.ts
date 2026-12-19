import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';

// Create base Axios instance configured for FastAPI Backend
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
});

// Interceptor for attaching Auth Token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const normalizeVietnamese = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

const stripValueErrorPrefix = (message: string): string =>
  message.replace(/^Value error,\s*/i, '');

// Global 401 / inactive-account handler: clear expired or locked session and redirect to /login
api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const requestUrl = error.config?.url || '';
      const isAuthEndpoint = requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');
      const detail = (error.response?.data as { detail?: unknown } | undefined)?.detail;
      const normalizedDetail = typeof detail === 'string' ? normalizeVietnamese(detail) : '';
      const isInactiveError =
        (status === 400 || status === 403) && normalizedDetail.includes('vo hieu hoa');

      if (!isAuthEndpoint && (status === 401 || isInactiveError)) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        if (
          typeof window !== 'undefined' &&
          !window.location.pathname.startsWith('/login') &&
          !window.location.pathname.startsWith('/register')
        ) {
          window.location.replace('/login');
        }
      }
    }
    return Promise.reject(error);
  },
);

export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const detail = (error.response?.data as { detail?: unknown } | undefined)?.detail;
    if (typeof detail === 'string' && detail.trim()) {
      return stripValueErrorPrefix(detail.trim());
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: unknown };
      if (typeof first?.msg === 'string' && first.msg.trim()) {
        return stripValueErrorPrefix(first.msg.trim());
      }
    }
    if (typeof detail === 'object' && detail !== null && 'message' in detail) {
      const msg = (detail as { message?: unknown }).message;
      if (typeof msg === 'string' && msg.trim()) {
        return stripValueErrorPrefix(msg.trim());
      }
    }
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export function resolveAssetUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:8000';
    const origin = new URL(API_BASE_URL, base).origin;
    return `${origin}${normalized}`;
  } catch {
    return normalized;
  }
}

export default api;
