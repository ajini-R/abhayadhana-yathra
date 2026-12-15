import bcrypt from 'bcryptjs';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { pool } from '../../db/pool.js';
import { AppError, unauthorized } from '../../lib/errors.js';
import {
  clearLoginCookie,
  requireAdmin,
  requireApprovedVolunteer,
  setLoginCookie,
  type AccountStatus,
  type Role,
} from '../../middleware/auth.js';
import { limiter } from '../../middleware/rateLimit.js';
import { logAction } from '../audit/audit.service.js';

export const BCRYPT_COST = env.NODE_ENV === 'test' ? 4 : 12;
// Used when the email is unknown, so the response takes the same time either way.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_COST);

const loginBody = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});

const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10, 'Use at least 10 characters').max(200),
});

// Shared by every login screen: 5 failed tries per visitor address, then a 15 minute wait.
const loginLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  message: 'Too many login attempts. Please wait 15 minutes and try again.',
});

/**
 * One router factory, used twice:
 *   /api/admin/auth      → createAuthRouter('admin')
 *   /api/volunteer/auth  → createAuthRouter('volunteer')
 * Each login screen only accepts its own role, so a volunteer can never
 * receive an admin session by using the admin page (and the other way round).
 */
export function createAuthRouter(role: Role) {
  const router = Router();
  const guard: RequestHandler = role === 'admin' ? requireAdmin : requireApprovedVolunteer;

  router.post('/login', loginLimiter, async (req, res) => {
    const { email, password } = loginBody.parse(req.body);
    const { rows } = await pool.query<{
      id: number; email: string; name: string; role: Role; status: AccountStatus; password_hash: string;
    }>(
      'SELECT id, email, name, role, status, password_hash FROM users WHERE email = $1 AND role = $2 AND is_active = TRUE',
      [email, role],
    );
    const user = rows[0];
    const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
    // The same message for "no such email" and "wrong password", so attackers learn nothing.
    if (!user || !ok) throw unauthorized('Incorrect email or password.');

    // Only someone who knows the correct password reaches this point,
    // so it is safe to explain why they cannot sign in yet.
    if (user.status === 'pending') {
      throw new AppError(403, 'ACCOUNT_PENDING', 'Your account is waiting for approval. We will let you know when it is ready.');
    }
    if (user.status === 'rejected') {
      throw new AppError(403, 'ACCOUNT_REJECTED', 'This account cannot sign in. Please contact us if you think this is a mistake.');
    }

    await pool.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
    setLoginCookie(res, user.id);
    await logAction(user.id, 'auth.login', 'user', user.id, { role });
    res.json({ data: { [role]: { id: user.id, email: user.email, name: user.name, role: user.role } } });
  });

  router.post('/logout', (_req, res) => {
    clearLoginCookie(res);
    res.json({ data: { ok: true } });
  });

  router.get('/me', guard, (req, res) => {
    const u = req.user!;
    res.json({ data: { [role]: { id: u.id, email: u.email, name: u.name, role: u.role } } });
  });

  router.post('/change-password', guard, async (req, res) => {
    const { currentPassword, newPassword } = changePasswordBody.parse(req.body);
    const userId = req.user!.id;
    const { rows } = await pool.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [userId]);
    const ok = await bcrypt.compare(currentPassword, rows[0]?.password_hash ?? DUMMY_HASH);
    if (!ok) throw unauthorized('The current password is incorrect.');
    const hash = await bcrypt.hash(newPassword, BCRYPT_COST);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, userId]);
    await logAction(userId, 'auth.password_changed', 'user', userId);
    res.json({ data: { ok: true } });
  });

  return router;
}
