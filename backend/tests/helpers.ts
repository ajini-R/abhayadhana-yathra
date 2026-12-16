import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db/pool.js';

export const app = createApp();

export async function resetDb() {
  await pool.query(`TRUNCATE notifications, expenses, other_income, project_budget_items, donations, donors, feedback, entity_media, media, projects, future_plans, articles, animals,
                    impact_stats, audit_logs, site_settings, users RESTART IDENTITY CASCADE`);
  // Categories come from the migration: put back the original six after each test.
  await pool.query(`TRUNCATE expense_categories RESTART IDENTITY CASCADE`);
  await pool.query(`INSERT INTO expense_categories (name, sort_order) VALUES
    ('Food', 1), ('Vet / Medicine', 2), ('Transport', 3), ('Shelter', 4), ('Equipment', 5), ('Other', 6)`);
}

export async function createAdmin(email = 'founder@example.com', password = 'a-long-test-password') {
  const hash = await bcrypt.hash(password, 4);
  const { rows } = await pool.query(
    `INSERT INTO users (email, password_hash, name, role, status) VALUES ($1,$2,$3,'admin','approved') RETURNING id`,
    [email, hash, 'Test Founder'],
  );
  return { id: rows[0].id as number, email, password };
}

export async function createVolunteer(
  status: 'pending' | 'approved' | 'rejected' = 'approved',
  email = 'volunteer@example.com',
  password = 'a-long-volunteer-password',
) {
  const hash = await bcrypt.hash(password, 4);
  const { rows } = await pool.query(
    `INSERT INTO users (email, password_hash, name, role, status) VALUES ($1,$2,$3,'volunteer',$4) RETURNING id`,
    [email, hash, 'Test Volunteer', status],
  );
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
