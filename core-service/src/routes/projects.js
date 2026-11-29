import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Client } from '../models/Client.js';
import { Project } from '../models/Project.js';
import { TimeEntry } from '../models/TimeEntry.js';
import { HttpError, requireUser, validate } from '../lib/middleware.js';
import { minutesByProject, PROJECT_COLORS } from '../utils.js';

const router = Router();
router.use('/projects', requireUser);

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');

const projectSchema = z.object({
  clientId: objectId,
  name: z.string().trim().min(1, 'Name is required').max(120),
  description: z.string().trim().max(500).default(''),
  hourlyRate: z.coerce.number().min(0, 'Rate cannot be negative').max(1_000_000),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

async function assertOwnClient(clientId, userId) {
  if (!(await Client.exists({ _id: clientId, userId }))) throw new HttpError(400, 'Client not found', { clientId: ['Pick one of your clients'] });
}

async function findOwnProject(id, userId) {
  const project = await Project.findOne({ _id: id, userId });
  if (!project) throw new HttpError(404, 'Project not found');
  return project;
}

// GET /projects?clientId=&archived=false
router.get('/projects', async (req, res) => {
  const filter = { userId: req.userId };
  if (req.query.archived !== 'all') filter.archived = req.query.archived === 'true';
  if (req.query.clientId) filter.clientId = req.query.clientId;

  const projects = await Project.find(filter).sort({ createdAt: -1 }).lean();
  const clients = await Client.find({ userId: req.userId }, { name: 1 }).lean();
  const clientNames = new Map(clients.map((c) => [String(c._id), c.name]));
  const minutes = await minutesByProject(req.userId);

  res.json(
    projects.map((p) => {
      const m = minutes.get(String(p._id)) || { total: 0, unbilled: 0 };
      return {
        ...p,
        clientName: clientNames.get(String(p.clientId)) || 'Unknown client',
        totalHours: +(m.total / 60).toFixed(2),
        unbilledHours: +(m.unbilled / 60).toFixed(2),
      };
    }),
  );
});

router.post('/projects', validate(projectSchema), async (req, res) => {
  await assertOwnClient(req.valid.body.clientId, req.userId);
  const count = await Project.countDocuments({ userId: req.userId });
  const project = await Project.create({
    color: PROJECT_COLORS[count % PROJECT_COLORS.length],
    ...req.valid.body,
    userId: req.userId,
  });
  res.status(201).json(project);
});

router.get('/projects/:id', async (req, res) => {
  res.json(await findOwnProject(req.params.id, req.userId));
});

router.put('/projects/:id', validate(projectSchema), async (req, res) => {
  const project = await findOwnProject(req.params.id, req.userId);
  if (String(project.clientId) !== req.valid.body.clientId) {
    await assertOwnClient(req.valid.body.clientId, req.userId);
    // keep the copied clientId on the project's unbilled entries in sync
    await TimeEntry.updateMany({ projectId: project._id, billed: false }, { clientId: req.valid.body.clientId });
  }
  Object.assign(project, req.valid.body);
  await project.save();
  res.json(project);
});

router.patch('/projects/:id/archive', async (req, res) => {
  const project = await findOwnProject(req.params.id, req.userId);
  project.archived = !project.archived;
  await project.save();
  res.json(project);
});

router.delete('/projects/:id', async (req, res) => {
  const project = await findOwnProject(req.params.id, req.userId);
  if (await TimeEntry.exists({ projectId: project._id })) {
    throw new HttpError(409, 'This project has time entries - archive it instead');
  }
  await project.deleteOne();
  res.status(204).end();
});

export default router;
