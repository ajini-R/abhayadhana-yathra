import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startRealtime, stopRealtime } from '../src/modules/realtime/realtime.js';
import { app, createVolunteer, loggedInAgent, newIp, pool, request, resetDb } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

let PHOTO: Buffer;
beforeAll(async () => {
  PHOTO = await sharp({ create: { width: 400, height: 400, channels: 3, background: '#1f7a8c' } }).jpeg().toBuffer();
});

type Agent = Awaited<ReturnType<typeof loggedInAgent>>['agent'];

function apply(email = 'kasun@example.com') {
  const body = {
    name: '[SAMPLE] Kasun Perera', email, password: 'a-long-volunteer-password', phone: '0771234567',
    city: 'Kandy', motivation: 'I want to help animals in my area.', language: 'si',
  };
  let req = request(app).post('/api/volunteer/register').set('X-Forwarded-For', newIp());
  for (const [k, v] of Object.entries(body)) req = req.field(k, v);
  return req.attach('photo', PHOTO, { filename: 'me.jpg', contentType: 'image/jpeg' });
}

/** An approved volunteer with a profile, signed in. Returns their agent and the raw cookie (for sockets). */
async function volunteer(email = 'vol@example.com') {
  const v = await createVolunteer('approved', email);
  await pool.query(`INSERT INTO volunteer_profiles (user_id, phone, city, motivation) VALUES ($1, '0770000000', 'Kandy', 'I would like to help.')`, [v.id]);
  const agent = request.agent(app);
  const r = await agent.post('/api/volunteer/auth/login').set('X-Forwarded-For', newIp()).send({ email: v.email, password: v.password }).expect(200);
  return { id: v.id, agent, cookie: cookieOf(r.headers['set-cookie']) };
}

function cookieOf(setCookie: unknown) {
  return String((setCookie as string[])[0]).split(';')[0]!;
}

async function project(admin: Agent, over: Record<string, unknown> = {}) {
  const r = await admin.post('/api/admin/projects').send({ title: { en: '[SAMPLE] Street dogs', si: '[SAMPLE] වීදි බල්ලන්' }, status: 'published', ...over }).expect(201);
  return r.body.data as { id: number; slug: string };
}

const mine = async (agent: Agent) => (await agent.get('/api/notifications').expect(200)).body as { data: { id: number; type: string; data: Record<string, unknown>; link: string; readAt: string | null }[]; meta: { unread: number } };

describe('notifications are saved for the right people', () => {
  it('admin: new volunteer application and new feedback (no private text inside)', async () => {
    const { agent: admin } = await loggedInAgent();
    await apply().expect(201);
    await request(app).post('/api/feedback').set('X-Forwarded-For', newIp())
      .send({ type: 'complaint', message: 'Something private happened at the shelter.', authorType: 'visitor' }).expect(201);
    const n = await mine(admin);
    expect(n.meta.unread).toBe(2);
    expect(n.data.map((x) => x.type)).toEqual(['feedback.received', 'volunteer.applied']);
    expect(n.data[1]).toMatchObject({ data: { name: '[SAMPLE] Kasun Perera' }, link: '/admin/volunteers' });
    expect(JSON.stringify(n)).not.toContain('Something private');
  });

  it('marking as read: one, all, and never someone else\'s', async () => {
    const { agent: admin } = await loggedInAgent();
    await apply('a@example.com').expect(201);
    await apply('b@example.com').expect(201);
    const [first] = (await mine(admin)).data;
    await admin.post(`/api/notifications/${first!.id}/read`).expect(200);
    expect((await mine(admin)).meta.unread).toBe(1);
    const v = await volunteer();
    await v.agent.post(`/api/notifications/${first!.id}/read`).expect(404); // not theirs
    await admin.post('/api/notifications/read-all').expect(200);
    expect((await mine(admin)).meta.unread).toBe(0);
    await request(app).get('/api/notifications').expect(401);
  });

  it('volunteer: approved (waits for their first sign-in) and position changed', async () => {
    const { agent: admin } = await loggedInAgent();
    await apply().expect(201);
    const { rows } = await pool.query(`SELECT id FROM users WHERE email = 'kasun@example.com'`);
    const id = rows[0].id as number;
    await admin.post(`/api/admin/volunteers/${id}/approve`).expect(200);
    await admin.patch(`/api/admin/volunteers/${id}/position`).send({ position: 'treasurer' }).expect(200);
    const agent = request.agent(app);
    await agent.post('/api/volunteer/auth/login').set('X-Forwarded-For', newIp()).send({ email: 'kasun@example.com', password: 'a-long-volunteer-password' }).expect(200);
    const n = await mine(agent);
    expect(n.data.map((x) => [x.type, x.link])).toEqual([['volunteer.position', '/finance'], ['volunteer.approved', '/volunteer/me']]);
    expect(n.data[0]!.data).toEqual({ position: 'treasurer' });
  });

  it('project: join request → admin; decision and role change → volunteer (title in every language)', async () => {
    const { agent: admin } = await loggedInAgent();
    const p = await project(admin);
    const v = await volunteer();
    await v.agent.post(`/api/volunteer/projects/${p.id}/join`).send({ message: 'I can drive.' }).expect(201);
    const a = (await mine(admin)).data[0]!;
    expect(a).toMatchObject({ type: 'project.join_requested', data: { name: 'Test Volunteer', projectTitle: '[SAMPLE] Street dogs' }, link: `/admin/projects/${p.id}` });

    await admin.patch(`/api/admin/projects/${p.id}/members/${v.id}`).send({ status: 'approved' }).expect(200);
    await admin.patch(`/api/admin/projects/${p.id}/members/${v.id}`).send({ role: 'coordinator' }).expect(200);
    const n = await mine(v.agent);
    expect(n.data.map((x) => x.type)).toEqual(['project.role_changed', 'project.join_decided']);
    expect(n.data[1]).toMatchObject({ data: { status: 'approved', slug: p.slug, projectTitle: { en: '[SAMPLE] Street dogs', si: '[SAMPLE] වීදි බල්ලන්' } }, link: `/projects/${p.slug}` });
    expect(n.data[0]!.data).toMatchObject({ role: 'coordinator' });
  });

  it('a news post published for a project reaches its approved volunteers only', async () => {
    const { agent: admin } = await loggedInAgent();
    const p = await project(admin);
    const member = await volunteer('member@example.com');
    const waiting = await volunteer('waiting@example.com');
    await admin.post(`/api/admin/projects/${p.id}/members`).send({ userId: member.id }).expect(201);
    await waiting.agent.post(`/api/volunteer/projects/${p.id}/join`).send({}).expect(201);
    const art = await admin.post('/api/admin/articles').send({ title: { en: '[SAMPLE] We fed 40 dogs' }, projectId: p.id }).expect(201);
    expect((await mine(member.agent)).data.filter((x) => x.type === 'project.update')).toHaveLength(0); // still a draft
    await admin.post(`/api/admin/articles/${art.body.data.id}/publish`).expect(200);
    await admin.post(`/api/admin/articles/${art.body.data.id}/publish`).expect(200); // publishing again: no second message
    const n = (await mine(member.agent)).data.filter((x) => x.type === 'project.update');
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ link: `/news/${art.body.data.slug}`, data: { articleTitle: { en: '[SAMPLE] We fed 40 dogs' } } });
    expect((await mine(waiting.agent)).data.filter((x) => x.type === 'project.update')).toHaveLength(0);
  });

  it('money: the admin hears about the Treasurer\'s records, not about their own', async () => {
    const { agent: admin } = await loggedInAgent();
    const t = await volunteer('treasurer@example.com');
    await admin.patch(`/api/admin/volunteers/${t.id}/position`).send({ position: 'treasurer' }).expect(200);
    const { rows } = await pool.query(`SELECT id FROM expense_categories WHERE name = 'Food'`);
    const body = { amount: '1500', spentOn: '2026-12-01', categoryId: rows[0].id, description: '[SAMPLE] Rice' };
    await admin.post('/api/finance/expenses').send(body).expect(201);
    const e = await t.agent.post('/api/finance/expenses').send(body).expect(201);
    await t.agent.delete(`/api/finance/expenses/${e.body.data.id}`).expect(200);
    await t.agent.post('/api/finance/donations').send({ amount: '500', donatedOn: '2026-12-01' }).expect(201);
    const n = (await mine(admin)).data.filter((x) => x.type === 'finance.treasurer_record');
    expect(n.map((x) => x.data)).toEqual([
      { who: 'Test Volunteer', kind: 'donation', action: 'recorded', amount: '500' },
      { who: 'Test Volunteer', kind: 'expense', action: 'deleted', amount: '1500.00' },
      { who: 'Test Volunteer', kind: 'expense', action: 'recorded', amount: '1500' },
    ]);
    expect(n[0]!.link).toBe('/admin/finance/donations');
  });

  it('the database refuses unknown types and links to other websites', async () => {
    const v = await volunteer();
    await expect(pool.query(`INSERT INTO notifications (user_id, type) VALUES ($1, 'hack')`, [v.id])).rejects.toThrow();
    await expect(pool.query(`INSERT INTO notifications (user_id, type, link) VALUES ($1, 'volunteer.approved', 'https://evil.example')`, [v.id])).rejects.toThrow();
  });
});

describe('live delivery over WebSockets', () => {
  let server: Server;
  let url: string;
  const sockets: Socket[] = [];

  beforeEach(async () => {
    server = createServer(app);
    startRealtime(server);
    await new Promise<void>((r) => server.listen(0, r));
    url = `http://localhost:${(server.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    for (const s of sockets.splice(0)) s.close();
    await stopRealtime();
    await new Promise((r) => server.close(r));
  });

  /** Connect like a browser tab. Resolves after the server said hello (so the rooms are joined). */
  function open(headers: Record<string, string> = {}) {
    const s = connect(url, { transports: ['websocket'], extraHeaders: headers, reconnection: false });
    sockets.push(s);
    return new Promise<{ s: Socket; signedIn: boolean }>((resolve, reject) => {
      s.on('hello', (h: { signedIn: boolean }) => resolve({ s, signedIn: h.signedIn }));
      s.on('connect_error', reject);
    });
  }
  const next = <T>(s: Socket, event: string, ms = 2000) =>
    new Promise<T>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`no "${event}" within ${ms} ms`)), ms);
      s.once(event, (x: T) => { clearTimeout(t); resolve(x); });
    });

  it('the admin\'s open tab gets "new volunteer" instantly; a visitor\'s tab does not', async () => {
    const { agent } = await loggedInAgent();
    const login = await agent.post('/api/admin/auth/login').send({ email: 'founder@example.com', password: 'a-long-test-password' }).expect(200);
    const admin = await open({ cookie: cookieOf(login.headers['set-cookie']) });
    const visitor = await open();
    expect(admin.signedIn).toBe(true);
    expect(visitor.signedIn).toBe(false);
    let visitorGot = false;
    visitor.s.on('notification', () => { visitorGot = true; });
    const live = next<{ type: string; data: { name: string } }>(admin.s, 'notification');
    await apply().expect(201);
    expect(await live).toMatchObject({ type: 'volunteer.applied', data: { name: '[SAMPLE] Kasun Perera' } });
    await new Promise((r) => setTimeout(r, 200));
    expect(visitorGot).toBe(false);
  });

  it('a public project page refreshes live when the team or progress changes', async () => {
    const { agent: admin } = await loggedInAgent();
    const p = await project(admin);
    const visitor = await open();
    visitor.s.emit('project:watch', p.slug);
    await new Promise((r) => setTimeout(r, 100));
    const changed = next<{ slug: string }>(visitor.s, 'project:changed');
    await admin.patch(`/api/admin/projects/${p.id}`).send({ progressPercent: 60 }).expect(200);
    // Only the slug is sent; the page reloads the PUBLIC data itself, so nothing private can leak.
    expect(await changed).toEqual({ slug: p.slug });
  });

  it('refuses a browser connection from another website (cross-site WebSocket hijacking)', async () => {
    await expect(open({ origin: 'https://evil.example' })).rejects.toThrow();
  });

  it('a fake or expired token simply means "visitor"', async () => {
    const t = await open({ cookie: 'abhaya_token=not-a-real-token' });
    expect(t.signedIn).toBe(false);
  });

  it('a volunteer gets their own messages only', async () => {
    const { agent: admin } = await loggedInAgent();
    const a = await volunteer('a@example.com');
    const b = await volunteer('b@example.com');
    const sa = await open({ cookie: a.cookie });
    const sb = await open({ cookie: b.cookie });
    let bGot = false;
    sb.s.on('notification', () => { bGot = true; });
    const live = next<{ type: string }>(sa.s, 'notification');
    await admin.patch(`/api/admin/volunteers/${a.id}/position`).send({ position: 'secretary' }).expect(200);
    expect(await live).toMatchObject({ type: 'volunteer.position' });
    await new Promise((r) => setTimeout(r, 200));
    expect(bGot).toBe(false);
  });
});
