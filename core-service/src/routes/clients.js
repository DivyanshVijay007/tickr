import { Router } from 'express';
import { z } from 'zod';
import { Client } from '../models/Client.js';
import { Project } from '../models/Project.js';
import { TimeEntry } from '../models/TimeEntry.js';
import { HttpError, requireUser, validate } from '../lib/middleware.js';
import { escapeRegex, unbilledMinutesBy } from '../utils.js';

const router = Router();
router.use('/clients', requireUser);

const clientSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  company: z.string().trim().max(120).default(''),
  address: z.string().trim().max(300).default(''),
  phone: z.string().trim().max(30).default(''),
  paymentTermsDays: z.coerce.number().int().min(0).max(365).default(15),
  notes: z.string().trim().max(1000).default(''),
});

async function findOwnClient(id, userId) {
  const client = await Client.findOne({ _id: id, userId });
  if (!client) throw new HttpError(404, 'Client not found');
  return client;
}

// GET /clients?archived=false&search=acme
router.get('/clients', async (req, res) => {
  const filter = { userId: req.userId, archived: req.query.archived === 'true' };
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    filter.$or = [{ name: rx }, { company: rx }, { email: rx }];
  }
  const clients = await Client.find(filter).sort({ name: 1 }).lean();

  // Attach project count + unbilled hours for each client
  const [projectCounts, unbilled] = await Promise.all([
    Project.aggregate([{ $match: { userId: req.userId, archived: false } }, { $group: { _id: '$clientId', count: { $sum: 1 } } }]),
    unbilledMinutesBy(req.userId, '$clientId'),
  ]);
  const countMap = new Map(projectCounts.map((p) => [String(p._id), p.count]));

  res.json(
    clients.map((c) => ({
      ...c,
      projectCount: countMap.get(String(c._id)) || 0,
      unbilledHours: +((unbilled.get(String(c._id)) || 0) / 60).toFixed(2),
    })),
  );
});

router.post('/clients', validate(clientSchema), async (req, res) => {
  const client = await Client.create({ ...req.valid.body, userId: req.userId });
  res.status(201).json(client);
});

router.get('/clients/:id', async (req, res) => {
  const client = await findOwnClient(req.params.id, req.userId);
  res.json(client);
});

router.put('/clients/:id', validate(clientSchema), async (req, res) => {
  const client = await findOwnClient(req.params.id, req.userId);
  Object.assign(client, req.valid.body);
  await client.save();
  res.json(client);
});

// Archive / unarchive (toggle). Archived clients are hidden from pickers.
router.patch('/clients/:id/archive', async (req, res) => {
  const client = await findOwnClient(req.params.id, req.userId);
  client.archived = !client.archived;
  await client.save();
  res.json(client);
});

// Hard delete is only allowed for a client with no projects and no time.
router.delete('/clients/:id', async (req, res) => {
  const client = await findOwnClient(req.params.id, req.userId);
  if ((await Project.exists({ clientId: client._id })) || (await TimeEntry.exists({ clientId: client._id }))) {
    throw new HttpError(409, 'This client has projects or time entries - archive it instead');
  }
  await client.deleteOne();
  res.status(204).end();
});

export default router;
