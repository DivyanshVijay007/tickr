import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Project } from '../models/Project.js';
import { Client } from '../models/Client.js';
import { TimeEntry, minutesBetween } from '../models/TimeEntry.js';
import { HttpError, requireUser, validate } from '../lib/middleware.js';

const router = Router();
router.use('/time', requireUser);

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');

const entrySchema = z
  .object({
    projectId: objectId,
    description: z.string().trim().max(500).default(''),
    startTime: z.coerce.date(),
    endTime: z.coerce.date(),
    billable: z.boolean().default(true),
  })
  .refine((e) => e.endTime > e.startTime, { message: 'End time must be after start time', path: ['endTime'] })
  .refine((e) => e.endTime - e.startTime <= 24 * 3600 * 1000, { message: 'An entry cannot be longer than 24 hours', path: ['endTime'] });

const startSchema = z.object({
  projectId: objectId,
  description: z.string().trim().max(500).default(''),
  billable: z.boolean().default(true),
});

const listSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  projectId: objectId.optional(),
  clientId: objectId.optional(),
  billed: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(50),
});

async function findOwnProject(projectId, userId) {
  const project = await Project.findOne({ _id: projectId, userId });
  if (!project) throw new HttpError(400, 'Project not found', { projectId: ['Pick one of your projects'] });
  return project;
}

async function findOwnEntry(id, userId) {
  const entry = await TimeEntry.findOne({ _id: id, userId });
  if (!entry) throw new HttpError(404, 'Time entry not found');
  return entry;
}

/** The core rule of Tickr: billed entries are locked. */
function assertNotLocked(entry) {
  if (entry.billed) throw new HttpError(409, 'Entry is locked because it has been invoiced');
}

/** Adds projectName / projectColor / clientName / hourlyRate to entries. */
async function decorate(entries, userId) {
  const [projects, clients] = await Promise.all([
    Project.find({ userId }, { name: 1, color: 1, hourlyRate: 1 }).lean(),
    Client.find({ userId }, { name: 1 }).lean(),
  ]);
  const pMap = new Map(projects.map((p) => [String(p._id), p]));
  const cMap = new Map(clients.map((c) => [String(c._id), c]));
  return entries.map((e) => {
    const p = pMap.get(String(e.projectId));
    return {
      ...e,
      projectName: p?.name || 'Deleted project',
      projectColor: p?.color || '#94a3b8',
      hourlyRate: p?.hourlyRate || 0,
      clientName: cMap.get(String(e.clientId))?.name || 'Unknown client',
    };
  });
}

// GET /time/entries?from&to&projectId&clientId&billed&page&limit
router.get('/time/entries', validate(listSchema, 'query'), async (req, res) => {
  const q = req.valid.query;
  const filter = { userId: req.userId };
  if (q.from || q.to) {
    filter.startTime = {};
    if (q.from) filter.startTime.$gte = q.from;
    if (q.to) filter.startTime.$lte = q.to;
  }
  if (q.projectId) filter.projectId = new mongoose.Types.ObjectId(q.projectId);
  if (q.clientId) filter.clientId = new mongoose.Types.ObjectId(q.clientId);
  if (q.billed) filter.billed = q.billed === 'true';

  const [items, total, sum] = await Promise.all([
    TimeEntry.find(filter)
      .sort({ startTime: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    TimeEntry.countDocuments(filter),
    TimeEntry.aggregate([{ $match: { ...filter, isRunning: false } }, { $group: { _id: null, minutes: { $sum: '$durationMinutes' } } }]),
  ]);

  res.json({
    items: await decorate(items, req.userId),
    total,
    page: q.page,
    pages: Math.max(1, Math.ceil(total / q.limit)),
    totalMinutes: sum[0]?.minutes || 0,
  });
});

// Manual entry - "add time you forgot to track"
router.post('/time/entries', validate(entrySchema), async (req, res) => {
  const body = req.valid.body;
  const project = await findOwnProject(body.projectId, req.userId);
  const entry = await TimeEntry.create({
    ...body,
    userId: req.userId,
    clientId: project.clientId,
    durationMinutes: minutesBetween(body.startTime, body.endTime),
  });
  const [decorated] = await decorate([entry.toObject()], req.userId);
  res.status(201).json(decorated);
});

router.put('/time/entries/:id', validate(entrySchema), async (req, res) => {
  const entry = await findOwnEntry(req.params.id, req.userId);
  assertNotLocked(entry);
  if (entry.isRunning) throw new HttpError(409, 'Stop the timer before editing this entry');
  const body = req.valid.body;
  const project = await findOwnProject(body.projectId, req.userId);
  Object.assign(entry, body, { clientId: project.clientId, durationMinutes: minutesBetween(body.startTime, body.endTime) });
  await entry.save();
  const [decorated] = await decorate([entry.toObject()], req.userId);
  res.json(decorated);
});

router.delete('/time/entries/:id', async (req, res) => {
  const entry = await findOwnEntry(req.params.id, req.userId);
  assertNotLocked(entry);
  await entry.deleteOne();
  res.status(204).end();
});

// ---- Live timer -----------------------------------------------------------

router.get('/time/timer', async (req, res) => {
  const running = await TimeEntry.findOne({ userId: req.userId, isRunning: true }).lean();
  if (!running) return res.json(null);
  const [decorated] = await decorate([running], req.userId);
  res.json(decorated);
});

router.post('/time/timer/start', validate(startSchema), async (req, res) => {
  const project = await findOwnProject(req.valid.body.projectId, req.userId);
  if (project.archived) throw new HttpError(400, 'This project is archived');
  try {
    const entry = await TimeEntry.create({
      ...req.valid.body,
      userId: req.userId,
      clientId: project.clientId,
      startTime: new Date(),
      isRunning: true,
    });
    const [decorated] = await decorate([entry.toObject()], req.userId);
    res.status(201).json(decorated);
  } catch (err) {
    // The unique partial index rejects a second running timer
    if (err.code === 11000) throw new HttpError(409, 'A timer is already running - stop it first');
    throw err;
  }
});

router.post('/time/timer/stop', async (req, res) => {
  const entry = await TimeEntry.findOne({ userId: req.userId, isRunning: true });
  if (!entry) throw new HttpError(404, 'No timer is running');
  entry.endTime = new Date();
  entry.isRunning = false;
  entry.durationMinutes = minutesBetween(entry.startTime, entry.endTime);
  await entry.save();
  const [decorated] = await decorate([entry.toObject()], req.userId);
  res.json(decorated);
});

// ---- Summary for charts: minutes per day and per project -------------------
router.get('/time/summary', async (req, res) => {
  const to = req.query.to ? new Date(req.query.to) : new Date();
  const from = req.query.from ? new Date(req.query.from) : new Date(to.getTime() - 6 * 24 * 3600 * 1000);
  const match = { userId: req.userId, isRunning: false, startTime: { $gte: from, $lte: to } };
  const tz = typeof req.query.tz === 'string' && req.query.tz.length < 40 ? req.query.tz : 'UTC';

  const [perDay, perProject, unbilled] = await Promise.all([
    TimeEntry.aggregate([
      { $match: match },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$startTime', timezone: tz } }, minutes: { $sum: '$durationMinutes' } } },
      { $sort: { _id: 1 } },
    ]),
    TimeEntry.aggregate([{ $match: match }, { $group: { _id: '$projectId', minutes: { $sum: '$durationMinutes' } } }, { $sort: { minutes: -1 } }]),
    TimeEntry.aggregate([
      { $match: { userId: req.userId, isRunning: false, billable: true, billed: false } },
      { $lookup: { from: 'projects', localField: 'projectId', foreignField: '_id', as: 'project' } },
      { $unwind: '$project' },
      {
        $group: {
          _id: null,
          minutes: { $sum: '$durationMinutes' },
          amount: { $sum: { $multiply: [{ $divide: ['$durationMinutes', 60] }, '$project.hourlyRate'] } },
        },
      },
    ]),
  ]);

  const projects = await Project.find({ userId: req.userId }, { name: 1, color: 1 }).lean();
  const pMap = new Map(projects.map((p) => [String(p._id), p]));

  res.json({
    from,
    to,
    perDay: perDay.map((d) => ({ date: d._id, minutes: d.minutes })),
    perProject: perProject.map((p) => ({
      projectId: p._id,
      name: pMap.get(String(p._id))?.name || 'Deleted project',
      color: pMap.get(String(p._id))?.color || '#94a3b8',
      minutes: p.minutes,
    })),
    totalMinutes: perDay.reduce((s, d) => s + d.minutes, 0),
    unbilledMinutes: unbilled[0]?.minutes || 0,
    unbilledAmount: +(unbilled[0]?.amount || 0).toFixed(2),
  });
});

export default router;
