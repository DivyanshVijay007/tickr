// One axios instance for the whole app. Every call goes to the API gateway.
import axios from 'axios';
import toast from 'react-hot-toast';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');

export const api = axios.create({ baseURL: `${API_URL}/api`, timeout: 70000 });

export const TOKEN_KEY = 'tickr_token';
export const USER_KEY = 'tickr_user';

// Attach the JWT to every request
api.interceptors.request.use((cfg) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

// Render's free plan puts services to sleep after ~15 min; waking one takes
// 20-50s and meanwhile Render answers 502/503/504 (without CORS headers, so the
// browser reports a network error). Safe requests (GETs and login) are retried
// for about a minute, with a toast so the user knows what is happening.
const WAKE_STATUSES = [502, 503, 504];
const MAX_RETRIES = 12;
const RETRY_DELAY_MS = 5000;
const WAKE_TOAST_ID = 'waking-server';
function shouldRetry(err) {
  const cfg = err.config;
  if (!cfg) return false;
  const safe = cfg.method === 'get' || /\/auth\/login$/.test(cfg.url || '');
  const waking = WAKE_STATUSES.includes(err.response?.status) || err.message === 'Network Error';
  return safe && waking && (cfg.__retries || 0) < MAX_RETRIES;
}

/** Wakes the gateway and (through its /health) all services in parallel. */
export function wakeServer() {
  fetch(`${API_URL}/health`).catch(() => {});
}

// Token expired or invalid -> back to login
api.interceptors.response.use(
  (res) => {
    if (res.config.__retries) toast.dismiss(WAKE_TOAST_ID);
    return res;
  },
  async (err) => {
    if (shouldRetry(err)) {
      err.config.__retries = (err.config.__retries || 0) + 1;
      toast.loading('Waking up the server, this can take up to a minute...', { id: WAKE_TOAST_ID });
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      return api.request(err.config);
    }
    if (err.config?.__retries) toast.dismiss(WAKE_TOAST_ID);
    const url = err.config?.url || '';
    if (err.response?.status === 401 && !/\/auth\/(login|register)/.test(url)) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      if (!window.location.pathname.startsWith('/login')) window.location.href = '/login?expired=1';
    }
    return Promise.reject(err);
  },
);

/** Human-readable message from an API error. */
export function errMsg(err, fallback = 'Something went wrong') {
  if (err?.response?.data?.error?.message) return err.response.data.error.message;
  if (err?.code === 'ECONNABORTED') return 'The server is taking too long - please try again';
  if (err?.message === 'Network Error' || [502, 503, 504].includes(err?.response?.status))
    return 'The server is still waking up - please try again in a moment';
  return fallback;
}

/** Field errors from a 400 validation response: { field: [messages] } */
export const fieldErrors = (err) => err?.response?.data?.error?.details || {};

/** Downloads an invoice PDF (needs the JWT, so we fetch it as a blob). */
export async function downloadInvoicePdf(id, number) {
  const res = await api.get(`/invoices/${id}/pdf`, { responseType: 'blob' });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${number}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
