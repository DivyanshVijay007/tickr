// Public PDF link used in the client's email. No login needed: the 64-char
// random token in the URL is the secret. Drafts are never public.
import { Router } from 'express';
import { Invoice } from '../models/Invoice.js';
import { HttpError } from '../lib/middleware.js';
import { streamInvoicePdf } from '../services/pdf.js';

const router = Router();

router.get('/invoices/public/:token/pdf', async (req, res) => {
  const { token } = req.params;
  if (!/^[a-f0-9]{64}$/.test(token)) throw new HttpError(404, 'Invoice not found');
  const invoice = await Invoice.findOne({ publicToken: token, status: { $ne: 'draft' } });
  if (!invoice) throw new HttpError(404, 'Invoice not found');
  streamInvoicePdf(invoice, res);
});

export default router;
