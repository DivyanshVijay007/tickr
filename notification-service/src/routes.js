import { Router } from 'express';
import { EmailLog } from './models/EmailLog.js';
import { HttpError, requireUser } from './lib/middleware.js';
import { sendLoggedEmail } from './mailer.js';

const router = Router();
router.use('/notifications', requireUser);

// GET /notifications?page=&limit=  -> the user's email activity
router.get('/notifications', async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const filter = { userId: req.userId };
  const [items, total] = await Promise.all([
    EmailLog.find(filter, { html: 0, text: 0 }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    EmailLog.countDocuments(filter),
  ]);
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// POST /notifications/:id/retry -> resend a failed email now
router.post('/notifications/:id/retry', async (req, res) => {
  const log = await EmailLog.findOne({ _id: req.params.id, userId: req.userId });
  if (!log) throw new HttpError(404, 'Email not found');
  if (log.status === 'sent') throw new HttpError(409, 'This email was already sent');
  const updated = await sendLoggedEmail(log._id);
  const { html, text, ...rest } = updated.toObject();
  res.json(rest);
});

export default router;
