import { format } from 'date-fns';

export function formatMoney(n, currency = 'INR') {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(Number(n) || 0);
}

/** Compact money for chart axes: ₹1.2L, ₹45K */
export function formatMoneyShort(n, currency = 'INR') {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(Number(n) || 0);
}

/** 135 -> "2h 15m" */
export function formatDuration(minutes) {
  const m = Math.round(minutes || 0);
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (!h) return `${rest}m`;
  return `${h}h ${String(rest).padStart(2, '0')}m`;
}

export const formatHours = (minutes) => ((minutes || 0) / 60).toFixed(2);

/** seconds -> "01:02:03" */
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export const formatDate = (d) => (d ? format(new Date(d), 'dd MMM yyyy') : '-');
export const formatTime = (d) => (d ? format(new Date(d), 'HH:mm') : '-');

/** For <input type="date"> */
export const toDateInput = (d) => format(new Date(d), 'yyyy-MM-dd');

/** For <input type="datetime-local"> */
export const toDateTimeInput = (d) => format(new Date(d), "yyyy-MM-dd'T'HH:mm");

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];
