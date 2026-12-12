// src/auth/authApi.js
const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const isLocalHost = typeof window !== 'undefined' && LOCAL_HOSTNAMES.has(window.location.hostname);
const isLocalRuntime = import.meta.env.DEV || isLocalHost;

export const BACKEND_URL = isLocalRuntime
  ? import.meta.env.VITE_LOCAL_BACKEND_URL || 'http://localhost:5000'
  : import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

let csrfToken = null;
let csrfPromise = null;

export async function fetchCsrfToken() {
  if (csrfToken) return csrfToken;
  if (csrfPromise) return csrfPromise;

  csrfPromise = (async () => {
    try {
      let response;
      try {
        response = await fetch(`${BACKEND_URL}/api/auth/csrf`, {
          method: 'GET',
          credentials: 'include',
        });
      } catch (error) {
        if (error instanceof TypeError) {
          throw new Error(
            `Cannot reach the backend at ${BACKEND_URL}. Check that it is running and allows this frontend origin in FRONTEND_URLS.`,
            { cause: error }
          );
        }
        throw error;
      }
      if (!response.ok) {
        throw new Error(`CSRF bootstrap failed with HTTP ${response.status}. Check the backend CORS allowlist.`);
      }
      const data = await response.json();
      if (typeof data.csrfToken !== 'string' || !data.csrfToken) {
        throw new Error('The backend did not return a valid CSRF token.');
      }
      csrfToken = data.csrfToken;
      return csrfToken;
    } finally {
      csrfPromise = null;
    }
  })();

  return csrfPromise;
}

const PUBLIC_ENDPOINTS = [
  '/api/auth/csrf', '/api/auth/login', '/api/auth/register',
  '/api/auth/verify-otp', '/api/auth/resend-otp', '/api/auth/forgot-password',
  '/api/auth/verify-reset-otp', '/api/auth/reset-password', '/api/auth/accept-invite',
  '/api/platform-billing/pricing', '/api/platform-billing/purchases', '/api/platform-billing/donations',
  '/api/individual-learning/certificates/verify/',
];

export async function secureFetch(endpoint, options = {}) {
  const url = endpoint.startsWith('http') ? endpoint : `${BACKEND_URL}${endpoint}`;
  const headers = { ...options.headers };
  const isFormData = options.body instanceof FormData;
  const method = (options.method || 'GET').toUpperCase();
  let requestUrl;
  let backendUrl;
  try {
    requestUrl = new URL(url, window.location.origin);
    backendUrl = new URL(BACKEND_URL, window.location.origin);
  } catch (error) {
    throw new Error('Invalid request URL.', { cause: error });
  }
  if (requestUrl.origin !== backendUrl.origin) {
    throw new Error('Secure requests must target the configured backend.');
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const token = await fetchCsrfToken();
    if (token) headers['X-CSRF-Token'] = token;
  }

  const authToken = localStorage.getItem('auth_token');
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  if (options.body && !isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const isPublic = PUBLIC_ENDPOINTS.some((p) => url.includes(p));
  if (response.status === 401 && !isPublic) {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user_data');
    if (!window.location.pathname.startsWith('/login')) {
      window.location.href = '/login';
    }
  }

  return response;
}