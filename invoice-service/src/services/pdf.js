// Builds the invoice PDF with PDFKit and streams it to the response.
// Generated on request - nothing is stored on disk.
import PDFDocument from 'pdfkit';

// PDFKit's built-in fonts have no "₹" glyph, so the PDF uses the currency code.
function money(n, currency) {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${currency} ${Number(n).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');

const COLORS = { accent: '#4f46e5', text: '#111827', muted: '#6b7280', line: '#e5e7eb', shade: '#f5f7ff' };
const STATUS_COLORS = { draft: '#6b7280', sent: '#2563eb', paid: '#059669', overdue: '#dc2626' };

export function streamInvoicePdf(invoice, res) {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Invoice ${invoice.number}`, Author: 'Tickr' } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${invoice.number}.pdf"`);
  doc.pipe(res);

  const left = 50;
  const right = doc.page.width - 50;
  const width = right - left;
  const sender = invoice.senderSnapshot || {};
  const client = invoice.clientSnapshot || {};

  // ---- Header band --------------------------------------------------------
  doc.rect(0, 0, doc.page.width, 8).fill(COLORS.accent);
  doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(20).text(sender.businessName || sender.name || 'Freelancer', left, 45, { width: width / 2 });
  doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted);
  const senderLines = [sender.address, sender.email, sender.phone, sender.taxId ? `Tax ID: ${sender.taxId}` : null].filter(Boolean);
  doc.text(senderLines.join('\n'), left, doc.y + 4, { width: width / 2 });
  const afterSender = doc.y;

  doc.font('Helvetica-Bold').fontSize(26).fillColor(COLORS.accent).text('INVOICE', left + width / 2, 42, { width: width / 2, align: 'right' });
  doc.font('Helvetica').fontSize(11).fillColor(COLORS.text).text(invoice.number, left + width / 2, 74, { width: width / 2, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(9).fillColor(STATUS_COLORS[invoice.status] || COLORS.muted)
    .text(invoice.status.toUpperCase(), left + width / 2, 92, { width: width / 2, align: 'right' });

  // ---- Bill to + dates -------------------------------------------------------
  let y = Math.max(afterSender, 120) + 25;
  doc.moveTo(left, y).lineTo(right, y).strokeColor(COLORS.line).stroke();
  y += 15;

  doc.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.muted).text('BILL TO', left, y);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(COLORS.text).text(client.name || '', left, y + 12, { width: 250 });
  doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted).text([client.company, client.address, client.email].filter(Boolean).join('\n'), left, doc.y + 2, { width: 250 });
  const afterClient = doc.y;

  const meta = [
    ['Issue date', date(invoice.issueDate)],
    ['Due date', date(invoice.dueDate)],
    ...(invoice.paidAt ? [['Paid on', date(invoice.paidAt)]] : []),
  ];
  meta.forEach(([label, value], i) => {
    const my = y + i * 16;
    doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted).text(label, right - 200, my, { width: 90 });
    doc.font('Helvetica-Bold').fillColor(COLORS.text).text(value, right - 110, my, { width: 110, align: 'right' });
  });

  // ---- Line items table ---------------------------------------------------
  y = Math.max(afterClient, y + meta.length * 16) + 25;
  const cols = [
    { label: 'DESCRIPTION', x: left + 8, w: 255, align: 'left' },
    { label: 'HOURS', x: left + 265, w: 55, align: 'right' },
    { label: 'RATE', x: left + 325, w: 80, align: 'right' },
    { label: 'AMOUNT', x: left + 410, w: width - 418, align: 'right' },
  ];
  doc.rect(left, y, width, 22).fill(COLORS.accent);
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff');
  cols.forEach((c) => doc.text(c.label, c.x, y + 7, { width: c.w, align: c.align }));
  y += 22;

  doc.font('Helvetica').fontSize(9);
  invoice.lineItems.forEach((li, i) => {
    const descHeight = doc.heightOfString(li.description, { width: cols[0].w });
    const rowH = Math.max(22, descHeight + 12);
    if (y + rowH > doc.page.height - 160) {
      doc.addPage();
      y = 50;
    }
    if (i % 2 === 1) doc.rect(left, y, width, rowH).fill(COLORS.shade);
    doc.fillColor(COLORS.text);
    doc.text(li.description, cols[0].x, y + 6, { width: cols[0].w });
    doc.text(li.quantity.toFixed(2), cols[1].x, y + 6, { width: cols[1].w, align: 'right' });
    doc.text(money(li.rate, invoice.currency), cols[2].x, y + 6, { width: cols[2].w, align: 'right' });
    doc.text(money(li.amount, invoice.currency), cols[3].x, y + 6, { width: cols[3].w, align: 'right' });
    y += rowH;
  });
  doc.moveTo(left, y).lineTo(right, y).strokeColor(COLORS.line).stroke();

  // ---- Totals -------------------------------------------------------------
  y += 12;
  const totals = [
    ['Subtotal', money(invoice.subtotal, invoice.currency)],
    ...(invoice.discount > 0 ? [['Discount', `- ${money(invoice.discount, invoice.currency)}`]] : []),
    [`Tax (${invoice.taxRate}%)`, money(invoice.taxAmount, invoice.currency)],
  ];
  totals.forEach(([label, value]) => {
    doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted).text(label, right - 240, y, { width: 110 });
    doc.fillColor(COLORS.text).text(value, right - 130, y, { width: 130, align: 'right' });
    y += 16;
  });
  y += 4;
  doc.rect(right - 250, y, 250, 30).fill(COLORS.shade);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(COLORS.accent).text('Total due', right - 240, y + 10, { width: 110 });
  doc.text(money(invoice.total, invoice.currency), right - 140, y + 10, { width: 130, align: 'right' });
  y += 50;

  // ---- Notes + footer -----------------------------------------------------
  if (invoice.notes) {
    doc.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.muted).text('NOTES', left, y);
    doc.font('Helvetica').fontSize(9).fillColor(COLORS.text).text(invoice.notes, left, y + 12, { width: width * 0.6 });
  }

  // Writing inside the bottom margin would make PDFKit add a new page, so drop the margin first
  doc.page.margins.bottom = 0;
  doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted)
    .text('Generated by Tickr - Keep the hours ticking.', left, doc.page.height - 50, { width, align: 'center', lineBreak: false });

  doc.end();
}
