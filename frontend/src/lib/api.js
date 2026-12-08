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

// Access tokens last 15 minutes. On a 401, trade the httpOnly refresh cookie for a new one
// once and retry. Parallel 401s share a single refresh, since each refresh rotates the cookie.
let refreshing = null;
const NO_REFRESH = /^\/?(auth\/(login|signup|refresh|logout|password)|ride\/)/; // a rider link's 401 means the link expired
api.interceptors.response.use(undefined, async (err) => {
  const req = err.config;
  if (err.response?.status !== 401 || !req || req._retried || NO_REFRESH.test(req.url)) throw err;
  refreshing ??= api.post('/auth/refresh')
    .then((res) => { localStorage.setItem(TOKEN_KEY, res.data.token); return true; })
    .catch(() => { localStorage.removeItem(TOKEN_KEY); return false; })
    .finally(() => { refreshing = null; });
  if (!(await refreshing)) throw err;
  req._retried = true;
  return api(req);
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
