// Internal API used ONLY by the invoice service (protected by x-internal-key).
import { Router } from 'express';
import mongoose from 'mongoose';
import { Client } from '../models/Client.js';
import { Project } from '../models/Project.js';
import { TimeEntry } from '../models/TimeEntry.js';
import { HttpError, requireInternal } from '../lib/middleware.js';
import { lockEntries, unlockEntries } from '../services/locking.js';

const router = Router();
router.use('/internal', requireInternal);

async function withProjectInfo(entries, userId) {
  const projects = await Project.find({ userId }, { name: 1, hourlyRate: 1 }).lean();
  const pMap = new Map(projects.map((p) => [String(p._id), p]));
  return entries.map((e) => ({
    ...e,
    projectName: pMap.get(String(e.projectId))?.name || 'Project',
    hourlyRate: pMap.get(String(e.projectId))?.hourlyRate || 0,
  }));
}

// GET /internal/entries/unbilled?userId=&clientId=
router.get('/internal/entries/unbilled', async (req, res) => {
  const { userId, clientId } = req.query;
  if (!userId) throw new HttpError(400, 'userId is required');
  const filter = { userId, isRunning: false, billable: true, billed: false };
  if (clientId) filter.clientId = new mongoose.Types.ObjectId(String(clientId));
  const entries = await TimeEntry.find(filter).sort({ startTime: 1 }).lean();
  res.json(await withProjectInfo(entries, userId));
});

// POST /internal/entries/lookup { userId, ids } -> entries with project rate
router.post('/internal/entries/lookup', async (req, res) => {
  const { userId, ids = [] } = req.body || {};
  const entries = await TimeEntry.find({ userId, _id: { $in: ids } }).lean();
  res.json(await withProjectInfo(entries, userId));
});

// POST /internal/entries/lock { userId, invoiceId, ids }
// Synchronous lock while the invoice is being created: guarantees an hour
// can never end up on two invoices, even if two requests race.
router.post('/internal/entries/lock', async (req, res) => {
  const { userId, invoiceId, ids = [] } = req.body || {};
  const result = await lockEntries({ userId, invoiceId, ids });
  if (!result.ok) throw new HttpError(409, 'Some time entries are already billed or no longer exist');
  res.json(result);
});

// POST /internal/entries/unlock { userId, invoiceId, ids? }
router.post('/internal/entries/unlock', async (req, res) => {
  const { userId, invoiceId, ids } = req.body || {};
  res.json(await unlockEntries({ userId, invoiceId, ids }));
});

// GET /internal/clients/:id?userId=  -> used for the invoice "Bill to" snapshot
router.get('/internal/clients/:id', async (req, res) => {
  const client = await Client.findOne({ _id: req.params.id, userId: req.query.userId }).lean();
  if (!client) throw new HttpError(404, 'Client not found');
  res.json(client);
});

export default router;
