import type { Server as HttpServer, IncomingMessage } from 'node:http';
import jwt from 'jsonwebtoken';
import { Server, type Socket } from 'socket.io';
import { env } from '../../config/env.js';
import { pool } from '../../db/pool.js';
import { logger } from '../../lib/logger.js';
import { COOKIE_NAME } from '../../middleware/auth.js';

/**
 * Step 10: real-time messages with Socket.IO.
 *
 * HOW IT WORKS (beginner version)
 *   A normal web request is "ask → answer → hang up". The browser must ask again to see news.
 *   A WebSocket is a phone line that STAYS OPEN, so the server can speak first:
 *   "a new volunteer applied!" arrives the moment it happens.
 *
 * ROOMS
 *   Socket.IO groups connections into "rooms". Sending to a room reaches everyone in it.
 *     user:<id>       one signed-in person (all their open tabs)       → private notifications
 *     project:<slug>  anyone looking at that public project page        → "this project changed"
 *   A visitor can only join project rooms. A user room is joined by the SERVER, after it checked
 *   the login cookie, so nobody can listen to another person's messages.
 */

let io: Server | null = null;

/** The server-side Socket.IO object, or null (for example in tests that do not start it). */
export function getIo() {
  return io;
}

/** Read one cookie from the raw "Cookie:" header of the connection. */
function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

/** Who is connecting? The same checks as a normal request: valid token, active, approved. */
async function userFromHandshake(req: IncomingMessage) {
  const token = readCookie(req.headers.cookie, COOKIE_NAME);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload;
    const { rows } = await pool.query<{ id: number; role: string }>(
      `SELECT id, role FROM users WHERE id = $1 AND is_active = TRUE AND status = 'approved'`,
      [Number(payload.sub)],
    );
    return rows[0] ?? null;
  } catch {
    return null; // expired or fake token: treat as a visitor
  }
}

const SLUG = /^[a-z0-9-]{1,200}$/;
const MAX_WATCHED_PROJECTS = 5;

export function startRealtime(server: HttpServer) {
  io = new Server(server, {
    // Normal requests are protected by CORS. A WebSocket is not, so we check the Origin ourselves:
    // only our own website may open a connection that carries the login cookie.
    // (No Origin header = not a browser, so it cannot carry someone else's cookie.)
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      callback(null, !origin || origin === env.CLIENT_ORIGIN);
    },
    cors: { origin: env.CLIENT_ORIGIN, credentials: true },
  });

  io.on('connection', async (socket: Socket) => {
    const user = await userFromHandshake(socket.request);
    if (user) {
      await socket.join(`user:${user.id}`);
      socket.data.userId = user.id;
    }
    // Tell the browser who the server thinks it is (useful after signing in or out).
    socket.emit('hello', { signedIn: !!user });

    // Public: watch a project page for live changes.
    socket.on('project:watch', (slug: unknown) => {
      if (typeof slug !== 'string' || !SLUG.test(slug)) return;
      const watched = [...socket.rooms].filter((r) => r.startsWith('project:'));
      if (watched.length >= MAX_WATCHED_PROJECTS) return; // a small limit, so one tab cannot join thousands of rooms
      void socket.join(`project:${slug}`);
    });
    socket.on('project:unwatch', (slug: unknown) => {
      if (typeof slug === 'string') void socket.leave(`project:${slug}`);
    });
  });

  logger.info('Real-time (Socket.IO) ready');
  return io;
}

export async function stopRealtime() {
  if (io) {
    await io.close();
    io = null;
  }
}
