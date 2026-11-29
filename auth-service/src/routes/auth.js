import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.js';
import { User } from '../models/User.js';
import { publish } from '../lib/rabbit.js';
import { HttpError, requireUser, validate } from '../lib/middleware.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  business: z.object({
    name: z.string().trim().max(120).default(''),
    address: z.string().trim().max(300).default(''),
    taxId: z.string().trim().max(40).default(''),
    phone: z.string().trim().max(30).default(''),
  }),
  currency: z.enum(['INR', 'USD', 'EUR', 'GBP']),
  defaultTaxRate: z.coerce.number().min(0).max(100),
  invoicePrefix: z.string().trim().toUpperCase().regex(/^[A-Z]{1,6}$/, '1-6 letters only'),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(100),
});

function signToken(user) {
  return jwt.sign({ sub: user.id, email: user.email }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

router.post('/auth/register', validate(registerSchema), async (req, res) => {
  const { name, email, password } = req.valid.body;
  if (await User.exists({ email })) throw new HttpError(409, 'An account with this email already exists');

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({ name, email, passwordHash, business: { name } });

  // Async: the notification service sends the welcome email
  publish('user.registered', { userId: user.id, name: user.name, email: user.email });

  res.status(201).json({ token: signToken(user), user });
});

router.post('/auth/login', validate(loginSchema), async (req, res) => {
  const { email, password } = req.valid.body;
  const user = await User.findOne({ email });
  // Same message for "no such user" and "wrong password" - do not leak which one
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, 'Invalid email or password');
  }
  res.json({ token: signToken(user), user });
});

router.get('/auth/me', requireUser, async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) throw new HttpError(404, 'User not found');
  res.json(user);
});

router.put('/auth/me', requireUser, validate(profileSchema), async (req, res) => {
  const user = await User.findByIdAndUpdate(req.userId, req.valid.body, { new: true, runValidators: true });
  if (!user) throw new HttpError(404, 'User not found');
  res.json(user);
});

router.put('/auth/me/password', requireUser, validate(passwordSchema), async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) throw new HttpError(404, 'User not found');
  if (!(await bcrypt.compare(req.valid.body.currentPassword, user.passwordHash))) {
    throw new HttpError(400, 'Current password is incorrect', { currentPassword: ['Current password is incorrect'] });
  }
  user.passwordHash = await bcrypt.hash(req.valid.body.newPassword, 10);
  await user.save();
  res.json({ message: 'Password updated' });
});

export default router;
