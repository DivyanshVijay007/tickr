import { Router } from 'express';
import { Invoice } from '../models/Invoice.js';
import { round2 } from '../services/calc.js';
import { cached } from '../lib/cache.js';

const router = Router();
// (requireUser is applied to /dashboard in routes/invoices.js)

// GET /dashboard/summary -> money totals + counts per status
router.get('/dashboard/summary', (req, res) => cached(req, res, 'summary', () => loadSummary(req.userId)));

async function loadSummary(userId) {
  const rows = await Invoice.aggregate([
    { $match: { userId } },
    { $group: { _id: '$status', amount: { $sum: '$total' }, count: { $sum: 1 } } },
  ]);
  const by = Object.fromEntries(rows.map((r) => [r._id, r]));
  const amt = (s) => by[s]?.amount || 0;

  return {
    totalInvoiced: round2(amt('sent') + amt('paid') + amt('overdue')), // drafts are not invoiced yet
    totalPaid: round2(amt('paid')),
    outstanding: round2(amt('sent') + amt('overdue')),
    overdueAmount: round2(amt('overdue')),
    draftAmount: round2(amt('draft')),
    counts: { draft: by.draft?.count || 0, sent: by.sent?.count || 0, paid: by.paid?.count || 0, overdue: by.overdue?.count || 0 },
  };
}

// GET /dashboard/revenue?months=6 -> [{ month: "2026-06", invoiced, paid }]
router.get('/dashboard/revenue', (req, res) => {
  const months = Math.min(Math.max(Number(req.query.months) || 6, 1), 24);
  return cached(req, res, `revenue:${months}`, () => loadRevenue(req.userId, months));
});

async function loadRevenue(userId, months) {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));

  const [invoiced, paid] = await Promise.all([
    Invoice.aggregate([
      { $match: { userId, status: { $ne: 'draft' }, issueDate: { $gte: start } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$issueDate' } }, amount: { $sum: '$total' } } },
    ]),
    Invoice.aggregate([
      { $match: { userId, status: 'paid', paidAt: { $gte: start } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$paidAt' } }, amount: { $sum: '$total' } } },
    ]),
  ]);
  const inv = new Map(invoiced.map((r) => [r._id, r.amount]));
  const pd = new Map(paid.map((r) => [r._id, r.amount]));

  // Include months with zero so the chart has no gaps
  const result = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    result.push({ month: key, invoiced: round2(inv.get(key) || 0), paid: round2(pd.get(key) || 0) });
  }
  return result;
}

// GET /dashboard/recent -> last 5 invoices
router.get('/dashboard/recent', (req, res) =>
  cached(req, res, 'recent', () =>
    Invoice.find({ userId: req.userId }, { lineItems: 0, senderSnapshot: 0 }).sort({ createdAt: -1 }).limit(5).lean(),
  ),
);

export default router;
