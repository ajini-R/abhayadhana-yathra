import type { Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { unauthorized } from '../lib/errors.js';

export const COOKIE_NAME = 'abhaya_token';
const TOKEN_HOURS = 8;

export interface AuthedAdmin {
  id: number;
  email: string;
  name: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    admin?: AuthedAdmin;
  }
}

export function setLoginCookie(res: Response, adminId: number) {
  const token = jwt.sign({ sub: String(adminId) }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: `${TOKEN_HOURS}h`,
  });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true, // JavaScript in the browser can never read this cookie
    secure: env.COOKIE_SECURE, // only sent over HTTPS in production
    sameSite: 'lax', // not sent on cross-site POST requests (basic CSRF protection)
    maxAge: TOKEN_HOURS * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearLoginCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'lax', path: '/' });
}

/** Blocks the request unless a valid admin is logged in. */
export const requireAdmin: RequestHandler = async (req: Request, _res, next) => {
  const token = req.cookies?.[COOKIE_NAME] as string | undefined;
  if (!token) throw unauthorized();
  let adminId: number;
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    adminId = Number((payload as jwt.JwtPayload).sub);
  } catch {
    throw unauthorized('Your session has expired. Please log in again.');
  }
  // Check the account still exists and is active on every request.
  const { rows } = await pool.query<AuthedAdmin>(
    'SELECT id, email, name FROM admins WHERE id = $1 AND is_active = TRUE',
    [adminId],
  );
  const admin = rows[0];
  if (!admin) throw unauthorized();
  req.admin = admin;
  next();
};
