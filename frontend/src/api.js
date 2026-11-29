// One axios instance for the whole app. Every call goes to the API gateway.
import axios from 'axios';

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

// Token expired or invalid -> back to login
api.interceptors.response.use(
  (res) => res,
  (err) => {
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
  if (err?.message === 'Network Error') return 'Cannot reach the server - is the backend running?';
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
