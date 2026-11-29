// Email templates: each returns { to, subject, html, text } for an event.
import { config } from './config.js';

const money = (n, currency = 'INR') =>
  new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency }).format(n || 0);
const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function layout(title, bodyHtml) {
  return `<!doctype html><html><body style="margin:0;background:#f4f5fb;font-family:Arial,Helvetica,sans-serif;color:#111827">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
    <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb">
      <tr><td style="background:#4f46e5;padding:20px 28px;color:#ffffff;font-size:20px;font-weight:bold">⏱ Tickr</td></tr>
      <tr><td style="padding:28px">
        <h1 style="font-size:20px;margin:0 0 16px">${title}</h1>
        ${bodyHtml}
      </td></tr>
      <tr><td style="padding:16px 28px;background:#f9fafb;color:#6b7280;font-size:12px">Sent by Tickr - Keep the hours ticking.</td></tr>
    </table>
  </td></tr></table></body></html>`;
}

const button = (href, label) =>
  `<p style="margin:24px 0"><a href="${esc(href)}" style="background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;display:inline-block">${label}</a></p>`;

function invoiceBox(d) {
  return `<table cellpadding="0" cellspacing="0" style="width:100%;background:#f5f7ff;border-radius:8px;padding:16px;margin:16px 0">
    <tr><td style="color:#6b7280;padding:4px 0">Invoice</td><td align="right" style="font-weight:bold">${esc(d.number)}</td></tr>
    <tr><td style="color:#6b7280;padding:4px 0">Amount</td><td align="right" style="font-weight:bold">${money(d.total, d.currency)}</td></tr>
    <tr><td style="color:#6b7280;padding:4px 0">Due date</td><td align="right">${date(d.dueDate)}</td></tr>
  </table>`;
}

export function buildEmail(event) {
  const d = event.data || {};
  switch (event.type) {
    case 'user.registered':
      return {
        to: d.email,
        subject: 'Welcome to Tickr 👋',
        html: layout(
          `Welcome, ${esc(d.name)}!`,
          `<p>Your Tickr account is ready. Track your hours, turn them into invoices and get paid on time.</p>
           <ol style="padding-left:18px;line-height:1.7"><li>Add your business details in Settings</li><li>Create a client and a project</li><li>Start the timer and get to work</li></ol>
           ${button(`${config.appUrl}/dashboard`, 'Open Tickr')}`,
        ),
        text: `Welcome to Tickr, ${d.name}! Open ${config.appUrl}/dashboard to get started.`,
      };

    case 'invoice.sent':
      return {
        to: d.clientEmail,
        subject: `Invoice ${d.number} from ${d.senderName}`,
        html: layout(
          `New invoice from ${esc(d.senderName)}`,
          `<p>Hi ${esc(d.clientName)},</p><p>${esc(d.senderName)} has sent you an invoice.</p>${invoiceBox(d)}
           ${d.pdfUrl ? button(d.pdfUrl, 'View invoice (PDF)') : ''}
           <p style="color:#6b7280;font-size:13px">Questions? Reply to ${esc(d.senderEmail || d.senderName)}.</p>`,
        ),
        text: `Invoice ${d.number} from ${d.senderName}: ${money(d.total, d.currency)}, due ${date(d.dueDate)}. PDF: ${d.pdfUrl || '-'}`,
      };

    case 'invoice.paid':
      return {
        to: d.clientEmail,
        subject: `Payment received for ${d.number} - thank you!`,
        html: layout(
          'Payment received ✅',
          `<p>Hi ${esc(d.clientName)},</p><p>We've received your payment of <strong>${money(d.total, d.currency)}</strong> for invoice <strong>${esc(d.number)}</strong> on ${date(d.paidAt)}. Thank you!</p>
           ${d.pdfUrl ? button(d.pdfUrl, 'Download invoice') : ''}<p>- ${esc(d.senderName)}</p>`,
        ),
        text: `Payment of ${money(d.total, d.currency)} for invoice ${d.number} received. Thank you! - ${d.senderName}`,
      };

    case 'invoice.overdue':
      return {
        to: d.clientEmail,
        subject: `Reminder: invoice ${d.number} is overdue`,
        html: layout(
          'Friendly payment reminder',
          `<p>Hi ${esc(d.clientName)},</p><p>Invoice <strong>${esc(d.number)}</strong> from ${esc(d.senderName)} was due on <strong>${date(d.dueDate)}</strong> and is now overdue.</p>
           ${invoiceBox(d)}${d.pdfUrl ? button(d.pdfUrl, 'View invoice') : ''}
           <p style="color:#6b7280;font-size:13px">If you've already paid, please ignore this email.</p>`,
        ),
        text: `Reminder: invoice ${d.number} (${money(d.total, d.currency)}) was due on ${date(d.dueDate)} and is overdue. ${d.pdfUrl || ''}`,
      };

    default:
      return null;
  }
}
