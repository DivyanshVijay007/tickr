// Builds the payloads for invoice events published to RabbitMQ.
import { config } from '../config.js';
import { publish } from '../lib/rabbit.js';

export function publicPdfUrl(invoice) {
  return invoice.publicToken ? `${config.publicBaseUrl}/api/invoices/public/${invoice.publicToken}/pdf` : null;
}

/** invoice.sent / invoice.paid / invoice.overdue all carry what the email needs. */
export function publishInvoiceEvent(type, invoice) {
  return publish(type, {
    invoiceId: String(invoice._id),
    number: invoice.number,
    userId: invoice.userId,
    clientEmail: invoice.clientSnapshot?.email,
    clientName: invoice.clientSnapshot?.name,
    senderName: invoice.senderSnapshot?.businessName || invoice.senderSnapshot?.name,
    senderEmail: invoice.senderSnapshot?.email,
    total: invoice.total,
    currency: invoice.currency,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    paidAt: invoice.paidAt,
    pdfUrl: publicPdfUrl(invoice),
  });
}
