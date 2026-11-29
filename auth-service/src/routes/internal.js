// Internal routes: only other services may call these (x-internal-key).
// The gateway refuses any public request containing "/internal".
import { Router } from 'express';
import { User } from '../models/User.js';
import { HttpError, requireInternal } from '../lib/middleware.js';

const router = Router();
router.use('/internal', requireInternal);

// Used by the invoice service to snapshot the sender's business details
router.get('/internal/users/:id', async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new HttpError(404, 'User not found');
  res.json(user);
});

export default router;
