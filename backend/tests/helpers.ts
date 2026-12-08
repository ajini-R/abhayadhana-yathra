import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db/pool.js';

export const app = createApp();

export async function resetDb() {
  await pool.query(`TRUNCATE feedback, entity_media, media, projects, future_plans, articles, animals,
                    impact_stats, audit_logs, site_settings, admins RESTART IDENTITY CASCADE`);
}

export async function createAdmin(email = 'founder@example.com', password = 'a-long-test-password') {
  const hash = await bcrypt.hash(password, 4);
  const { rows } = await pool.query('INSERT INTO admins (email, password_hash, name) VALUES ($1,$2,$3) RETURNING id', [
    email,
    hash,
    'Test Founder',
  ]);
  return { id: rows[0].id as number, email, password };
}

/** A browser-like client that keeps the login cookie. */
export async function loggedInAgent() {
  const admin = await createAdmin();
  const agent = request.agent(app);
  await agent.post('/api/admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
  return { agent, admin };
}

let counter = 10;
/** A fresh fake visitor address, so one test's rate limit never affects another. */
export const newIp = () => `203.0.113.${counter++}`;

export { request, pool };
