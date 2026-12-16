import type { Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { forbidden, unauthorized } from '../lib/errors.js';

export const COOKIE_NAME = 'abhaya_token';
const TOKEN_HOURS = 8;

export type Role = 'admin' | 'volunteer';
export type AccountStatus = 'pending' | 'approved' | 'rejected';

/** The signed-in person, loaded fresh from the database on every request. */
export interface AuthedUser {
  id: number;
  email: string;
  name: string;
  role: Role;
  status: AccountStatus;
}

/** Kept for the admin modules, which already use `req.admin`. Only set for admins. */
export type AuthedAdmin = Pick<AuthedUser, 'id' | 'email' | 'name'>;

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthedUser;
    admin?: AuthedAdmin;
  }
}

export function setLoginCookie(res: Response, userId: number) {
  // The token holds ONLY the user id. The role is read from the database on every
  // request, so when the admin changes or blocks an account it takes effect at once
  // (a role stored inside the token would stay valid until the token expires).
  const token = jwt.sign({ sub: String(userId) }, env.JWT_SECRET, {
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

/** Step 1 of every check: who is this? Throws 401 when nobody valid is signed in. */
async function loadUser(req: Request): Promise<AuthedUser> {
  const token = req.cookies?.[COOKIE_NAME] as string | undefined;
  if (!token) throw unauthorized();
  let userId: number;
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    userId = Number((payload as jwt.JwtPayload).sub);
  } catch {
    throw unauthorized('Your session has expired. Please log in again.');
  }
  // Check the account still exists and is active on every request.
  const { rows } = await pool.query<AuthedUser>(
    'SELECT id, email, name, role, status FROM users WHERE id = $1 AND is_active = TRUE',
    [userId],
  );
  const user = rows[0];
  if (!user) throw unauthorized();
  return user;
}

/**
 * Step 2: is this person allowed here?
 *   401 = not signed in (go to the login screen)
 *   403 = signed in, but this area is not for you (wrong role, or not approved yet)
 */
function requireRole(role: Role): RequestHandler {
  return async (req, _res, next) => {
    const user = await loadUser(req);
    if (user.role !== role) throw forbidden();
    if (user.status !== 'approved') throw forbidden('Your account is not approved yet.');
    req.user = user;
    if (user.role === 'admin') req.admin = { id: user.id, email: user.email, name: user.name };
    next();
  };
}

/** Every /api/admin/* route (except login). */
export const requireAdmin = requireRole('admin');

/** Every /api/volunteer/* route (except login). Pending or rejected volunteers are blocked. */
export const requireApprovedVolunteer = requireRole('volunteer');

/**
 * Step 9: the finance area (/api/finance/*) is open to TWO kinds of people:
 *   - the admin, and
 *   - the approved volunteer whose organisation position is "Treasurer".
 * Like every check here, it reads the database on every request: when the admin gives the
 * Treasurer position to someone else, the old Treasurer loses access at once.
 */
export type FinanceRole = 'admin' | 'treasurer';
declare module 'express-serve-static-core' {
  interface Request {
    financeRole?: FinanceRole;
  }
}

export const requireFinance: RequestHandler = async (req, _res, next) => {
  const user = await loadUser(req);
  if (user.status !== 'approved') throw forbidden('Your account is not approved yet.');
  if (user.role === 'admin') {
    req.financeRole = 'admin';
    req.admin = { id: user.id, email: user.email, name: user.name };
  } else {
    const { rowCount } = await pool.query(
      `SELECT 1 FROM volunteer_profiles WHERE user_id = $1 AND org_position = 'treasurer'`,
      [user.id],
    );
    if (!rowCount) throw forbidden('Only the admin and the Treasurer can use the finance pages.');
    req.financeRole = 'treasurer';
  }
  req.user = user;
  next();
};

/** Inside the finance area: parts only the admin may change (budgets, goals, categories, opening balance). */
export const requireFinanceAdmin: RequestHandler = (req, _res, next) => {
  if (req.financeRole !== 'admin') throw forbidden('Only the admin can change this.');
  next();
};

/** Step 10: any signed-in, approved person (admin or volunteer). Used for "my notifications". */
export const requireSignedIn: RequestHandler = async (req, _res, next) => {
  const user = await loadUser(req);
  if (user.status !== 'approved') throw forbidden('Your account is not approved yet.');
  req.user = user;
  next();
};
