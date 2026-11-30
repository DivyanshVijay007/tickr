import { Router } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import { Invoice, STATUSES, canTransition } from '../models/Invoice.js';
import { nextInvoiceNumber } from '../models/Counter.js';
import { HttpError, requireUser, validate } from '../lib/middleware.js';
import { publish } from '../lib/rabbit.js';
import { coreApi, authApi } from '../services/remote.js';
import { computeTotals, lineItemsFromEntries, addDays, round2 } from '../services/calc.js';
import { publishInvoiceEvent, publicPdfUrl } from '../services/events.js';
import { streamInvoicePdf } from '../services/pdf.js';
import { runOverdueCheck } from '../services/overdue.js';
import { invalidateDashboard } from '../lib/cache.js';

const router = Router();
router.use(['/invoices', '/dashboard'], requireUser);

// Redis cache: once a create/update/send/pay/delete succeeds, the user's
// cached dashboard is out of date, so drop it.
router.use('/invoices', (req, res, next) => {
  if (req.method !== 'GET') {
    res.on('finish', () => {
      if (res.statusCode < 400) invalidateDashboard(req.userId);
    });
  }
  next();
});

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const manualItem = z.object({
  description: z.string().trim().min(1, 'Description is required').max(300),
  quantity: z.coerce.number().min(0).max(100000),
  rate: z.coerce.number().min(0).max(10_000_000),
});

const createSchema = z.object({
  clientId: z.string().min(1, 'Choose a client'),
  timeEntryIds: z.array(z.string()).default([]),
  extraLineItems: z.array(manualItem).default([]),
  taxRate: z.coerce.number().min(0).max(100).optional(),
  discount: z.coerce.number().min(0).default(0),
  notes: z.string().trim().max(2000).default(''),
  issueDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
});

const updateSchema = z.object({
  lineItems: z.array(manualItem.extend({ timeEntryIds: z.array(z.string()).default([]) })).min(1, 'Add at least one line item'),
  taxRate: z.coerce.number().min(0).max(100),
  discount: z.coerce.number().min(0).default(0),
  notes: z.string().trim().max(2000).default(''),
  issueDate: z.coerce.date(),
  dueDate: z.coerce.date(),
});

const listSchema = z.object({
  status: z.enum(STATUSES).optional(),
  clientId: z.string().optional(),
  search: z.string().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

async function findOwnInvoice(id, userId) {
  const invoice = await Invoice.findOne({ _id: id, userId });
  if (!invoice) throw new HttpError(404, 'Invoice not found');
  return invoice;
}

function assertTransition(invoice, to) {
  if (!canTransition(invoice.status, to)) {
    throw new HttpError(409, `Cannot change an invoice from "${invoice.status}" to "${to}"`);
  }
}

const withLink = (invoice) => ({ ...invoice.toObject(), publicPdfUrl: publicPdfUrl(invoice) });

// ---- Unbilled time for the "New invoice" screen ----------------------------
// GET /invoices/unbilled?clientId=  -> entries grouped by project
router.get('/invoices/unbilled', async (req, res) => {
  if (!req.query.clientId) throw new HttpError(400, 'clientId is required');
  const entries = await coreApi.unbilledEntries(req.userId, req.query.clientId);
  const groups = new Map();
  for (const e of entries) {
    const key = String(e.projectId);
    if (!groups.has(key)) groups.set(key, { projectId: key, projectName: e.projectName, hourlyRate: e.hourlyRate, totalMinutes: 0, entries: [] });
    const g = groups.get(key);
    g.entries.push(e);
    g.totalMinutes += e.durationMinutes;
  }
  res.json([...groups.values()].map((g) => ({ ...g, totalHours: round2(g.totalMinutes / 60), amount: round2((g.totalMinutes / 60) * g.hourlyRate) })));
});

// ---- Create a draft invoice ----------------------------------------------------
router.post('/invoices', validate(createSchema), async (req, res) => {
  const body = req.valid.body;
  const userId = req.userId;
  const ids = [...new Set(body.timeEntryIds)];

  const [client, user] = await Promise.all([coreApi.client(userId, body.clientId), authApi.user(userId)]);

  // 1. Check the selected entries are billable, finished, unbilled and for this client
  let entries = [];
  if (ids.length) {
    entries = await coreApi.lookupEntries(userId, ids);
    const bad = entries.length !== ids.length || entries.some((e) => e.billed || e.isRunning || !e.billable || String(e.clientId) !== String(client._id));
    if (bad) throw new HttpError(409, 'Some selected time entries are no longer available to bill - refresh and try again');
  }

  const lineItems = [...lineItemsFromEntries(entries), ...body.extraLineItems.map((li) => ({ ...li, timeEntryIds: [] }))];
  if (lineItems.length === 0) throw new HttpError(400, 'Select time entries or add at least one line item');

  const issueDate = body.issueDate || new Date();
  const totals = computeTotals(lineItems, body.taxRate ?? user.defaultTaxRate ?? 0, body.discount);

  const invoice = new Invoice({
    userId,
    clientId: String(client._id),
    status: 'draft',
    issueDate,
    dueDate: body.dueDate || addDays(issueDate, client.paymentTermsDays ?? 15),
    ...totals,
    currency: user.currency || 'INR',
    notes: body.notes,
    clientSnapshot: { name: client.name, email: client.email, company: client.company, address: client.address },
    senderSnapshot: {
      name: user.name,
      businessName: user.business?.name || user.name,
      address: user.business?.address,
      taxId: user.business?.taxId,
      email: user.email,
      phone: user.business?.phone,
    },
    timeEntryIds: ids,
  });

  // 2. Lock the entries in core BEFORE saving (core returns 409 if any is already billed)
  if (ids.length) await coreApi.lockEntries(userId, String(invoice._id), ids);

  // 3. Number + save. If saving fails, release the lock again.
  try {
    invoice.number = await nextInvoiceNumber(userId, user.invoicePrefix || 'INV');
    await invoice.save();
  } catch (err) {
    if (ids.length) await coreApi.unlockEntries(userId, String(invoice._id), ids).catch(() => {});
    throw err;
  }

  publish('invoice.created', { invoiceId: String(invoice._id), userId, number: invoice.number, timeEntryIds: ids });
  res.status(201).json(withLink(invoice));
});

// ---- List / read -----------------------------------------------------------------
router.get('/invoices', validate(listSchema, 'query'), async (req, res) => {
  const q = req.valid.query;
  const filter = { userId: req.userId };
  if (q.status) filter.status = q.status;
  if (q.clientId) filter.clientId = q.clientId;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ number: rx }, { 'clientSnapshot.name': rx }, { 'clientSnapshot.company': rx }];
  }
  const [items, total] = await Promise.all([
    Invoice.find(filter, { lineItems: 0, senderSnapshot: 0 })
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Invoice.countDocuments(filter),
  ]);
  res.json({ items, total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)) });
});

router.get('/invoices/:id', async (req, res) => {
  res.json(withLink(await findOwnInvoice(req.params.id, req.userId)));
});

// ---- Edit a draft ----------------------------------------------------------------
router.put('/invoices/:id', validate(updateSchema), async (req, res) => {
  const invoice = await findOwnInvoice(req.params.id, req.userId);
  if (invoice.status !== 'draft') throw new HttpError(409, 'Only draft invoices can be edited');
  const body = req.valid.body;
  if (body.dueDate < body.issueDate) throw new HttpError(400, 'Due date must be after the issue date', { dueDate: ['Must be after the issue date'] });

  // Entries can only be removed in an edit (never added). Removed ones are unlocked.
  const original = new Set(invoice.timeEntryIds);
  const lineItems = body.lineItems.map((li) => ({ ...li, timeEntryIds: li.timeEntryIds.filter((id) => original.has(id)) }));
  const kept = new Set(lineItems.flatMap((li) => li.timeEntryIds));
  const removed = invoice.timeEntryIds.filter((id) => !kept.has(id));

  Object.assign(invoice, computeTotals(lineItems, body.taxRate, body.discount), {
    notes: body.notes,
    issueDate: body.issueDate,
    dueDate: body.dueDate,
    timeEntryIds: [...kept],
  });
  await invoice.save();

  if (removed.length) {
    await coreApi.unlockEntries(req.userId, String(invoice._id), removed).catch(() => {});
    publish('invoice.deleted', { invoiceId: String(invoice._id), userId: req.userId, timeEntryIds: removed });
  }
  res.json(withLink(invoice));
});

// ---- Delete a draft (its time entries become billable again) ------------------
router.delete('/invoices/:id', async (req, res) => {
  const invoice = await findOwnInvoice(req.params.id, req.userId);
  if (invoice.status !== 'draft') throw new HttpError(409, 'Only draft invoices can be deleted');
  await invoice.deleteOne();
  if (invoice.timeEntryIds.length) {
    await coreApi.unlockEntries(req.userId, String(invoice._id), invoice.timeEntryIds).catch(() => {});
  }
  publish('invoice.deleted', { invoiceId: String(invoice._id), userId: req.userId, timeEntryIds: invoice.timeEntryIds });
  res.status(204).end();
});

// ---- Lifecycle: send, mark paid -------------------------------------------------
router.post('/invoices/:id/send', async (req, res) => {
  const invoice = await findOwnInvoice(req.params.id, req.userId);
  assertTransition(invoice, 'sent');
  invoice.status = 'sent';
  invoice.sentAt = new Date();
  invoice.publicToken = crypto.randomBytes(32).toString('hex'); // unguessable link for the client
  await invoice.save();
  publishInvoiceEvent('invoice.sent', invoice); // -> email to the client with the PDF link

  // If it was already past due when sent, flag it straight away
  if (invoice.dueDate < new Date()) await runOverdueCheck({ _id: invoice._id });
  res.json(withLink(await Invoice.findById(invoice._id)));
});

const paidSchema = z.object({
  paidAt: z.coerce
    .date()
    .refine((d) => d <= new Date(Date.now() + 60000), 'Cannot be in the future')
    .optional(),
});

router.post('/invoices/:id/mark-paid', validate(paidSchema), async (req, res) => {
  const invoice = await findOwnInvoice(req.params.id, req.userId);
  assertTransition(invoice, 'paid');
  invoice.status = 'paid';
  invoice.paidAt = req.valid.body.paidAt || new Date();
  await invoice.save();
  publishInvoiceEvent('invoice.paid', invoice); // -> payment confirmation email
  res.json(withLink(invoice));
});

// Demo helper: run the daily overdue job now, for this user's invoices only
router.post('/invoices/run-overdue-check', async (req, res) => {
  const marked = await runOverdueCheck({ userId: req.userId });
  res.json({ marked });
});

// ---- PDF (authenticated) ----------------------------------------------------------
router.get('/invoices/:id/pdf', async (req, res) => {
  const invoice = await findOwnInvoice(req.params.id, req.userId);
  streamInvoicePdf(invoice, res);
});

export default router;
