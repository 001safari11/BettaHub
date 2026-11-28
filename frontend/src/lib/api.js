import axios from 'axios';

export const TOKEN_KEY = 'bettahub.token';

// Same-origin '/api' in development (Vite proxies it to the backend).
// Set VITE_API_URL when the API is hosted elsewhere, e.g. on Render.
export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? '/api', timeout: 15000 });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/** A human sentence for any API failure, including "the server is not running". */
export function errorMessage(err) {
  if (err?.response?.data?.error?.message) return err.response.data.error.message;
  if (err?.code === 'ECONNABORTED') return 'The server took too long to answer. Please try again.';
  if (err?.request && !err.response) return 'Cannot reach the BettaHub server. Check that the backend is running, then try again.';
  if (err?.response?.status >= 500) return 'The server had a problem. Please try again in a moment.';
  return 'Something went wrong. Please try again.';
}

export const fieldErrors = (err) => err?.response?.data?.error?.fields ?? {};
