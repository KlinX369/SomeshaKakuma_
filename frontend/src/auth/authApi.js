// src/auth/authApi.js
export const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

let csrfToken = null;
let csrfPromise = null;

export async function fetchCsrfToken() {
  if (csrfToken) return csrfToken;
  if (csrfPromise) return csrfPromise;

  csrfPromise = (async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/auth/csrf`, {
        method: 'GET',
        credentials: 'include',
      });
      if (!response.ok) throw new Error('Failed to fetch CSRF token');
      const data = await response.json();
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
  '/api/auth/verify-reset-otp', '/api/auth/reset-password',
];

export async function secureFetch(endpoint, options = {}) {
  const url = endpoint.startsWith('http') ? endpoint : `${BACKEND_URL}${endpoint}`;
  const headers = { ...options.headers };
  
  // NEW: Check if we are uploading a file
  const isFormData = options.body instanceof FormData;

  const method = (options.method || 'GET').toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const token = await fetchCsrfToken();
    if (token) headers['X-CSRF-Token'] = token;
  }

  const authToken = localStorage.getItem('auth_token');
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  // NEW: Only set JSON content type if it's NOT a file upload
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