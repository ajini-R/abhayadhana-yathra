import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { pool } from '../../db/pool.js';
import { unauthorized } from '../../lib/errors.js';
import { clearLoginCookie, requireAdmin, setLoginCookie } from '../../middleware/auth.js';
import { limiter } from '../../middleware/rateLimit.js';
import { logAction } from '../audit/audit.service.js';

export const authRouter = Router();

export const BCRYPT_COST = env.NODE_ENV === 'test' ? 4 : 12;
// Used when the email is unknown, so the response takes the same time either way.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_COST);

const loginBody = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});

const loginLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  message: 'Too many login attempts. Please wait 15 minutes and try again.',
});

authRouter.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = loginBody.parse(req.body);
  const { rows } = await pool.query<{ id: number; email: string; name: string; password_hash: string }>(
    'SELECT id, email, name, password_hash FROM admins WHERE email = $1 AND is_active = TRUE',
    [email],
  );
  const admin = rows[0];
  const ok = await bcrypt.compare(password, admin?.password_hash ?? DUMMY_HASH);
  // The same message for "no such email" and "wrong password", so attackers learn nothing.
  if (!admin || !ok) throw unauthorized('Incorrect email or password.');

  await pool.query('UPDATE admins SET last_login_at = now() WHERE id = $1', [admin.id]);
  setLoginCookie(res, admin.id);
  await logAction(admin.id, 'auth.login');
  res.json({ data: { admin: { id: admin.id, email: admin.email, name: admin.name } } });
});

authRouter.post('/logout', (_req, res) => {
  clearLoginCookie(res);
  res.json({ data: { ok: true } });
});

authRouter.get('/me', requireAdmin, (req, res) => {
  res.json({ data: { admin: req.admin } });
});

const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10, 'Use at least 10 characters').max(200),
});

authRouter.post('/change-password', requireAdmin, async (req, res) => {
  const { currentPassword, newPassword } = changePasswordBody.parse(req.body);
  const { rows } = await pool.query<{ password_hash: string }>('SELECT password_hash FROM admins WHERE id = $1', [
    req.admin!.id,
  ]);
  const ok = await bcrypt.compare(currentPassword, rows[0]?.password_hash ?? DUMMY_HASH);
  if (!ok) throw unauthorized('The current password is incorrect.');
  const hash = await bcrypt.hash(newPassword, BCRYPT_COST);
  await pool.query('UPDATE admins SET password_hash = $1 WHERE id = $2', [hash, req.admin!.id]);
  await logAction(req.admin!.id, 'auth.password_changed');
  res.json({ data: { ok: true } });
});
