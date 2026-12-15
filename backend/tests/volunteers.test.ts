import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app, createAdmin, loggedInAgent, newIp, pool, request, resetDb } from './helpers.js';

const photo = () => sharp({ create: { width: 1200, height: 1600, channels: 3, background: '#1f7a8c' } }).jpeg().toBuffer();
const privateFile = (key: string) => path.join(process.env.PRIVATE_UPLOAD_DIR!, key);
const exists = (p: string) => fs.access(p).then(() => true, () => false);
let PHOTO: Buffer; // made once, reused by every application
beforeAll(async () => { PHOTO = await photo(); });

beforeEach(resetDb);
afterAll(() => pool.end());

const application = (over: Record<string, unknown> = {}) => ({
  name: '[SAMPLE] Kasun Perera',
  email: 'kasun@example.com',
  password: 'a-long-volunteer-password',
  phone: '+94 77 123 4567',
  city: 'Kandy',
  skills: 'Driving, first aid',
  availability: 'Weekends',
  motivation: 'I want to help animals in my area.',
  language: 'en',
  ...over,
});

/** Send the form the way the browser does: text fields + a photo file ("multipart"). */
function apply(body: Record<string, unknown> = application(), opts: { photo?: Buffer | null; ip?: string } = {}) {
  let req = request(app).post('/api/volunteer/register').set('X-Forwarded-For', opts.ip ?? newIp());
  for (const [k, v] of Object.entries(body)) if (v !== undefined) req = req.field(k, String(v));
  const file = opts.photo === undefined ? PHOTO : opts.photo;
  if (file) req = req.attach('photo', file, { filename: 'me.jpg', contentType: 'image/jpeg' });
  return req;
}

const volunteerLogin = (email: string, password: string, agent = request(app)) =>
  agent.post('/api/volunteer/auth/login').set('X-Forwarded-For', newIp()).send({ email, password });

async function idOf(email: string) {
  const { rows } = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
  return rows[0].id as number;
}

type Agent = Awaited<ReturnType<typeof loggedInAgent>>['agent'];

/** Apply, then approve as admin. Pass an admin agent to reuse the same admin. */
async function approvedVolunteer(over: Record<string, unknown> = {}, adminAgent?: Agent) {
  const body = application(over);
  await apply(body).expect(201);
  const agent = adminAgent ?? (await loggedInAgent()).agent;
  const id = await idOf(String(body.email));
  await agent.post(`/api/admin/volunteers/${id}/approve`).expect(200);
  return { admin: agent, id, body };
}

describe('volunteer application (public)', () => {
  it('stores a pending volunteer who cannot sign in until approved', async () => {
    const res = await apply().expect(201);
    expect(res.headers['set-cookie']).toBeUndefined(); // not signed in
    const { rows } = await pool.query(
      `SELECT u.role, u.status, p.city, p.org_position FROM users u JOIN volunteer_profiles p ON p.user_id = u.id`,
    );
    expect(rows).toEqual([{ role: 'volunteer', status: 'pending', city: 'Kandy', org_position: 'member' }]);
    const login = await volunteerLogin('kasun@example.com', 'a-long-volunteer-password').expect(403);
    expect(login.body.error.code).toBe('ACCOUNT_PENDING');
  });

  it('never trusts the browser for role, status or position', async () => {
    await apply(application({ role: 'admin', status: 'approved', position: 'chairman' })).expect(201);
    const { rows } = await pool.query(`SELECT u.role, u.status, p.org_position FROM users u JOIN volunteer_profiles p ON p.user_id = u.id`);
    expect(rows[0]).toEqual({ role: 'volunteer', status: 'pending', org_position: 'member' });
  });

  it('validates input and refuses a duplicate email', async () => {
    const bad = await apply(application({ email: 'not-an-email', password: 'short', motivation: 'x' })).expect(400);
    expect(Object.keys(bad.body.error.fields)).toEqual(expect.arrayContaining(['email', 'password', 'motivation']));
    await apply().expect(201);
    const dup = await apply().expect(409);
    expect(dup.body.error.message).toContain('already exists');
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM volunteer_profiles');
    expect(rows[0].n).toBe(1);
  });

  it('silently drops bots that fill the hidden honeypot field', async () => {
    await apply(application({ website: 'http://spam.example' })).expect(201);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM users');
    expect(rows[0].n).toBe(0);
  });

  it('limits one visitor to 5 applications per hour', async () => {
    const ip = newIp();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await apply(application({ email: `v${i}@example.com` }), { ip });
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(statuses[5]).toBe(429);
  });
});

describe('admin review of volunteers', () => {
  it('lists waiting volunteers with their private details, only for the admin', async () => {
    await apply().expect(201);
    await request(app).get('/api/admin/volunteers').expect(401);
    const { agent } = await loggedInAgent();
    const res = await agent.get('/api/admin/volunteers?status=pending').expect(200);
    expect(res.body.meta.pending).toBe(1);
    expect(res.body.data[0]).toMatchObject({ email: 'kasun@example.com', phone: '+94 77 123 4567', status: 'pending', position: 'member' });
    expect(JSON.stringify(res.body)).not.toContain('password');
  });

  it('approves a volunteer, who can then sign in and see their own profile', async () => {
    const { body } = await approvedVolunteer();
    const v = request.agent(app);
    await volunteerLogin(String(body.email), String(body.password), v).expect(200);
    const me = await v.get('/api/volunteer/me').expect(200);
    expect(me.body.data).toMatchObject({ city: 'Kandy', position: 'member' });
    expect(JSON.stringify(me.body)).not.toContain('password');
  });

  it('allows only one Chairman, Secretary and Treasurer, but many committee members', async () => {
    const a = await approvedVolunteer({ email: 'a@example.com', name: '[SAMPLE] First Person' });
    const b = await approvedVolunteer({ email: 'b@example.com' }, a.admin);
    await a.admin.patch(`/api/admin/volunteers/${a.id}/position`).send({ position: 'chairman' }).expect(200);
    const taken = await a.admin.patch(`/api/admin/volunteers/${b.id}/position`).send({ position: 'chairman' }).expect(409);
    expect(taken.body.error.message).toContain('[SAMPLE] First Person is already the Chairman');
    await a.admin.patch(`/api/admin/volunteers/${a.id}/position`).send({ position: 'committee_member' }).expect(200);
    await a.admin.patch(`/api/admin/volunteers/${b.id}/position`).send({ position: 'committee_member' }).expect(200);
    await a.admin.patch(`/api/admin/volunteers/${b.id}/position`).send({ position: 'president' }).expect(400);
  });

  it('gives a position only after approval, and rejecting removes the position and blocks sign-in', async () => {
    await apply().expect(201);
    const { agent } = await loggedInAgent();
    const id = await idOf('kasun@example.com');
    await agent.patch(`/api/admin/volunteers/${id}/position`).send({ position: 'secretary' }).expect(400);
    await agent.post(`/api/admin/volunteers/${id}/approve`).expect(200);
    await agent.patch(`/api/admin/volunteers/${id}/position`).send({ position: 'secretary' }).expect(200);
    const rejected = await agent.post(`/api/admin/volunteers/${id}/reject`).expect(200);
    expect(rejected.body.data).toMatchObject({ status: 'rejected', position: 'member' });
    const login = await volunteerLogin('kasun@example.com', 'a-long-volunteer-password').expect(403);
    expect(login.body.error.code).toBe('ACCOUNT_REJECTED');
  });

  it('records every decision in the audit log', async () => {
    const { admin, id } = await approvedVolunteer();
    await admin.patch(`/api/admin/volunteers/${id}/position`).send({ position: 'treasurer' }).expect(200);
    const { rows } = await pool.query(`SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY id`, [String(id)]);
    expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(['volunteer.applied', 'volunteer.approved', 'volunteer.position_changed']));
  });

  it('deletes a volunteer for good on request, but never an admin', async () => {
    const { admin, id } = await approvedVolunteer();
    await admin.delete(`/api/admin/volunteers/${id}`).expect(200);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM volunteer_profiles');
    expect(rows[0].n).toBe(0);
    const other = await createAdmin('second@example.com');
    await admin.delete(`/api/admin/volunteers/${other.id}`).expect(404);
    const { rows: admins } = await pool.query(`SELECT count(*)::int AS n FROM users WHERE role = 'admin'`);
    expect(admins[0].n).toBe(2);
  });
});

describe('a volunteer editing their own profile', () => {
  it('can change their details, but never their role, status or position', async () => {
    const { body } = await approvedVolunteer();
    const v = request.agent(app);
    await volunteerLogin(String(body.email), String(body.password), v).expect(200);
    const res = await v.patch('/api/volunteer/me')
      .send({ city: 'Galle', availability: 'Weekday evenings', position: 'chairman', role: 'admin', status: 'approved' })
      .expect(200);
    expect(res.body.data).toMatchObject({ city: 'Galle', availability: 'Weekday evenings', position: 'member' });
    const { rows } = await pool.query(`SELECT role FROM users WHERE email = $1`, [body.email]);
    expect(rows[0].role).toBe('volunteer');
    await v.patch('/api/volunteer/me').send({ phone: 'call me maybe' }).expect(400);
  });

  it('is blocked from the admin volunteer list', async () => {
    const { body } = await approvedVolunteer();
    const v = request.agent(app);
    await volunteerLogin(String(body.email), String(body.password), v).expect(200);
    await v.get('/api/admin/volunteers').expect(403);
  });
});

describe('privacy', () => {
  it('no public route reveals a volunteer phone number or email', async () => {
    await approvedVolunteer();
    for (const path of ['/api/projects', '/api/plans', '/api/articles', '/api/animals', '/api/testimonials', '/api/settings/public', '/api/gallery', '/api/impact']) {
      const res = await request(app).get(path);
      const text = JSON.stringify(res.body);
      expect(text, path).not.toContain('kasun@example.com');
      expect(text, path).not.toContain('123 4567');
    }
    await request(app).get('/api/volunteer/me').expect(401);
  });
});


describe('volunteer photos', () => {
  async function photoKey(email = 'kasun@example.com') {
    const { rows } = await pool.query(
      'SELECT p.photo_key, p.photo_public_consent, p.photo_consent_at FROM volunteer_profiles p JOIN users u ON u.id = p.user_id WHERE u.email = $1',
      [email],
    );
    return rows[0] as { photo_key: string; photo_public_consent: boolean; photo_consent_at: Date | null };
  }

  it('requires a real photo at registration', async () => {
    const none = await apply(application(), { photo: null }).expect(400);
    expect(none.body.error.fields.photo).toBeDefined();
    await apply(application(), { photo: Buffer.from('<?php echo 1; ?>') }).expect(400);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM users');
    expect(rows[0].n).toBe(0);
  });

  it('stores one clean, smaller WebP copy in the PRIVATE folder, with consent off by default', async () => {
    await apply().expect(201);
    const p = await photoKey();
    expect(p.photo_public_consent).toBe(false);
    expect(p.photo_consent_at).toBeNull();
    const meta = await sharp(privateFile(p.photo_key)).metadata();
    expect(meta.format).toBe('webp');
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(600);
    expect(meta.exif).toBeUndefined(); // no hidden data such as GPS location
    // Not reachable as a public file, whatever the address.
    const pub = await request(app).get(`/uploads/${p.photo_key}`);
    expect(pub.status).toBe(404);
  });

  it('records consent when the person ticks the box', async () => {
    await apply(application({ photoConsent: 'true' })).expect(201);
    const p = await photoKey();
    expect(p.photo_public_consent).toBe(true);
    expect(p.photo_consent_at).not.toBeNull();
  });

  it('shows the photo to the admin and to the volunteer, and to nobody else', async () => {
    const { admin, id, body } = await (async () => {
      await apply().expect(201);
      const { agent } = await loggedInAgent();
      const { rows } = await pool.query('SELECT id FROM users WHERE email = $1', ['kasun@example.com']);
      await agent.post(`/api/admin/volunteers/${rows[0].id}/approve`).expect(200);
      return { admin: agent, id: rows[0].id as number, body: application() };
    })();
    await request(app).get(`/api/admin/volunteers/${id}/photo`).expect(401);
    const asAdmin = await admin.get(`/api/admin/volunteers/${id}/photo`).expect(200);
    expect(asAdmin.headers['content-type']).toContain('image/webp');
    expect(asAdmin.headers['cache-control']).toContain('no-store');
    const v = request.agent(app);
    await v.post('/api/volunteer/auth/login').set('X-Forwarded-For', newIp()).send({ email: body.email, password: body.password }).expect(200);
    await v.get('/api/volunteer/me/photo').expect(200);
    await v.get(`/api/admin/volunteers/${id}/photo`).expect(403);
  });

  it('lets a volunteer change permission and replace their photo (the old file is deleted)', async () => {
    await apply().expect(201);
    const { agent } = await loggedInAgent();
    const { rows } = await pool.query('SELECT id FROM users WHERE email = $1', ['kasun@example.com']);
    await agent.post(`/api/admin/volunteers/${rows[0].id}/approve`).expect(200);
    const v = request.agent(app);
    await v.post('/api/volunteer/auth/login').set('X-Forwarded-For', newIp()).send({ email: 'kasun@example.com', password: 'a-long-volunteer-password' }).expect(200);

    const on = await v.patch('/api/volunteer/me').send({ photoConsent: true }).expect(200);
    expect(on.body.data.photoConsent).toBe(true);
    const off = await v.patch('/api/volunteer/me').send({ photoConsent: false }).expect(200);
    expect(off.body.data.photoConsent).toBe(false);

    const before = (await photoKey()).photo_key;
    await v.post('/api/volunteer/me/photo').attach('photo', await photo(), { filename: 'new.jpg', contentType: 'image/jpeg' }).expect(200);
    const after = (await photoKey()).photo_key;
    expect(after).not.toBe(before);
    expect(await exists(privateFile(before))).toBe(false);
    expect(await exists(privateFile(after))).toBe(true);
  });

  it('deletes the photo file together with the volunteer', async () => {
    await apply().expect(201);
    const key = (await photoKey()).photo_key;
    const { agent } = await loggedInAgent();
    const { rows } = await pool.query('SELECT id FROM users WHERE email = $1', ['kasun@example.com']);
    await agent.delete(`/api/admin/volunteers/${rows[0].id}`).expect(200);
    expect(await exists(privateFile(key))).toBe(false);
  });

  it('keeps nothing when the email already exists', async () => {
    await apply().expect(201);
    const files = async () => (await fs.readdir(process.env.PRIVATE_UPLOAD_DIR!)).length;
    const n = await files();
    await apply().expect(409);
    expect(await files()).toBe(n); // the second photo was removed again
  });
});
