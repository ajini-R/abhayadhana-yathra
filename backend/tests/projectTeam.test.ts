import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app, loggedInAgent, newIp, pool, request, resetDb } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

let PHOTO: Buffer;
beforeAll(async () => {
  PHOTO = await sharp({ create: { width: 800, height: 800, channels: 3, background: '#0f3b2f' } }).jpeg().toBuffer();
});

type Agent = Awaited<ReturnType<typeof loggedInAgent>>['agent'];

/** A published project created the way the admin screen does it. */
async function project(admin: Agent, over: Record<string, unknown> = {}) {
  const r = await admin.post('/api/admin/projects').send({
    title: { en: '[SAMPLE] Street dog feeding' }, summary: { en: 'Weekly feeding round' },
    status: 'published', progressStatus: 'ongoing', volunteersNeeded: 5, ...over,
  }).expect(201);
  return r.body.data as { id: number; slug: string };
}

/** Apply, get approved, and return a signed-in agent for that volunteer. */
async function volunteer(admin: Agent, email: string, name: string, consent: boolean) {
  let req = request(app).post('/api/volunteer/register').set('X-Forwarded-For', newIp());
  const fields = { name, email, password: 'a-long-volunteer-password', phone: '0771234567', city: 'Kandy', motivation: 'I would like to help.', photoConsent: String(consent) };
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  await req.attach('photo', PHOTO, { filename: 'me.jpg', contentType: 'image/jpeg' }).expect(201);
  const { rows } = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
  const id = rows[0].id as number;
  await admin.post(`/api/admin/volunteers/${id}/approve`).expect(200);
  const agent = request.agent(app);
  await agent.post('/api/volunteer/auth/login').set('X-Forwarded-For', newIp()).send({ email, password: 'a-long-volunteer-password' }).expect(200);
  return { id, agent };
}

describe('project progress fields', () => {
  it('stores status, dates, progress and volunteers needed, and shows them publicly', async () => {
    const { agent } = await loggedInAgent();
    const p = await project(agent, { startDate: '2026-12-01', endDate: '2027-01-31', progressPercent: 40 });
    const pub = await request(app).get(`/api/projects/${p.slug}`).expect(200);
    expect(pub.body.data).toMatchObject({ progressStatus: 'ongoing', startDate: '2026-12-01', endDate: '2027-01-31', progressPercent: 40, volunteersNeeded: 5 });
    const filtered = await request(app).get('/api/projects?progressStatus=completed').expect(200);
    expect(filtered.body.data).toHaveLength(0);
  });

  it('refuses impossible values', async () => {
    const { agent } = await loggedInAgent();
    await agent.post('/api/admin/projects').send({ title: { en: 'x' }, progressPercent: 150 }).expect(400);
    await agent.post('/api/admin/projects').send({ title: { en: 'x' }, progressStatus: 'paused' }).expect(400);
    // The end before the start is stopped by the database itself.
    await agent.post('/api/admin/projects').send({ title: { en: 'x' }, startDate: '2027-02-01', endDate: '2027-01-01' }).expect(400);
  });
});

describe('volunteers joining projects', () => {
  it('a volunteer asks to join, the admin approves, and they appear on the team', async () => {
    const { agent: admin } = await loggedInAgent();
    const p = await project(admin);
    const v = await volunteer(admin, 'nimal@example.com', '[SAMPLE] Nimal', true);

    const list = await v.agent.get('/api/volunteer/projects').expect(200);
    expect(list.body.data[0]).toMatchObject({ id: p.id, myStatus: null });
    await v.agent.post(`/api/volunteer/projects/${p.id}/join`).send({ message: 'I can drive.' }).expect(201);
    await v.agent.post(`/api/volunteer/projects/${p.id}/join`).send({}).expect(409); // not twice

    // Waiting requests are listed for the admin, with the private message.
    const waiting = await admin.get('/api/admin/projects/member-requests').expect(200);
    expect(waiting.body.meta.pending).toBe(1);
    expect(waiting.body.data[0]).toMatchObject({ userId: v.id, message: 'I can drive.', projectTitle: '[SAMPLE] Street dog feeding' });

    // Not on the public team until approved.
    expect((await request(app).get(`/api/projects/${p.slug}/team`)).body.data.joinedCount).toBe(0);
    await admin.patch(`/api/admin/projects/${p.id}/members/${v.id}`).send({ status: 'approved', role: 'coordinator' }).expect(200);
    const team = (await request(app).get(`/api/projects/${p.slug}/team`).expect(200)).body.data;
    expect(team).toMatchObject({ joinedCount: 1, othersCount: 0, volunteersNeeded: 5 });
    expect(team.members[0]).toEqual({ id: v.id, name: '[SAMPLE] Nimal', role: 'coordinator', photoUrl: `/api/volunteer-photos/${v.id}` });
    expect((await v.agent.get('/api/volunteer/projects')).body.data[0]).toMatchObject({ myStatus: 'approved', myRole: 'coordinator' });
  });

  it('shows name and photo ONLY with consent; others are just counted', async () => {
    const { agent: admin } = await loggedInAgent();
    const p = await project(admin);
    const yes = await volunteer(admin, 'yes@example.com', '[SAMPLE] Agreed', true);
    const no = await volunteer(admin, 'no@example.com', '[SAMPLE] Private Person', false);
    for (const v of [yes, no]) await admin.post(`/api/admin/projects/${p.id}/members`).send({ userId: v.id }).expect(201);

    const res = await request(app).get(`/api/projects/${p.slug}/team`).expect(200);
    const text = JSON.stringify(res.body);
    expect(res.body.data.members.map((m: { name: string }) => m.name)).toEqual(['[SAMPLE] Agreed']);
    expect(res.body.data.othersCount).toBe(1);
    expect(text).not.toContain('Private Person');
    expect(text).not.toContain('@example.com');
    expect(text).not.toContain('0771234567');

    await request(app).get(`/api/volunteer-photos/${yes.id}`).expect(200);
    await request(app).get(`/api/volunteer-photos/${no.id}`).expect(404);
    // Taking consent back hides the photo at once.
    await yes.agent.patch('/api/volunteer/me').send({ photoConsent: false }).expect(200);
    await request(app).get(`/api/volunteer-photos/${yes.id}`).expect(404);
    expect((await request(app).get(`/api/projects/${p.slug}/team`)).body.data.members).toHaveLength(0);
  });

  it('allows only one Coordinator, Secretary and Treasurer per project', async () => {
    const { agent: admin } = await loggedInAgent();
    const p = await project(admin);
    const other = await project(admin, { title: { en: '[SAMPLE] Shelter repairs' } });
    const a = await volunteer(admin, 'a@example.com', '[SAMPLE] First', true);
    const b = await volunteer(admin, 'b@example.com', '[SAMPLE] Second', true);
    await admin.post(`/api/admin/projects/${p.id}/members`).send({ userId: a.id, role: 'treasurer' }).expect(201);
    const taken = await admin.post(`/api/admin/projects/${p.id}/members`).send({ userId: b.id, role: 'treasurer' }).expect(409);
    expect(taken.body.error.message).toContain('[SAMPLE] First is already the Treasurer of this project');
    // The same role in ANOTHER project is fine.
    await admin.post(`/api/admin/projects/${other.id}/members`).send({ userId: b.id, role: 'treasurer' }).expect(201);
    // Many members are fine.
    await admin.post(`/api/admin/projects/${p.id}/members`).send({ userId: b.id, role: 'member' }).expect(201);
  });

  it('rejecting a request removes any role and stops the person asking again', async () => {
    const { agent: admin } = await loggedInAgent();
    const p = await project(admin);
    const v = await volunteer(admin, 'r@example.com', '[SAMPLE] Rejected', true);
    await v.agent.post(`/api/volunteer/projects/${p.id}/join`).expect(201);
    await admin.patch(`/api/admin/projects/${p.id}/members/${v.id}`).send({ role: 'secretary' }).expect(400); // not approved yet
    const r = await admin.patch(`/api/admin/projects/${p.id}/members/${v.id}`).send({ status: 'rejected' }).expect(200);
    expect(r.body.data).toMatchObject({ status: 'rejected', role: 'member' });
    await v.agent.post(`/api/volunteer/projects/${p.id}/join`).expect(409);
    await v.agent.delete(`/api/volunteer/projects/${p.id}/join`).expect(404); // cannot erase a rejection
  });

  it('a volunteer can cancel a request or leave; finished projects take no new volunteers', async () => {
    const { agent: admin } = await loggedInAgent();
    const open = await project(admin);
    const done = await project(admin, { title: { en: '[SAMPLE] Finished' }, progressStatus: 'completed' });
    const v = await volunteer(admin, 'c@example.com', '[SAMPLE] Changer', true);
    await v.agent.post(`/api/volunteer/projects/${done.id}/join`).expect(400);
    await v.agent.post(`/api/volunteer/projects/${open.id}/join`).expect(201);
    await v.agent.delete(`/api/volunteer/projects/${open.id}/join`).expect(200);
    await v.agent.post(`/api/volunteer/projects/${open.id}/join`).expect(201); // may ask again after cancelling
    const visible = (await v.agent.get('/api/volunteer/projects')).body.data.map((x: { id: number }) => x.id);
    expect(visible).not.toContain(done.id); // finished and not a member: not offered
  });

  it('only approved volunteers can be added, and only the admin can manage teams', async () => {
    const { agent: admin } = await loggedInAgent();
    const p = await project(admin);
    const v = await volunteer(admin, 'd@example.com', '[SAMPLE] Volunteer', true);
    await admin.post(`/api/admin/volunteers/${v.id}/reject`).expect(200);
    await admin.post(`/api/admin/projects/${p.id}/members`).send({ userId: v.id }).expect(400);
    await request(app).get(`/api/admin/projects/${p.id}/members`).expect(401);
    await request(app).get('/api/volunteer/projects').expect(401);
  });
});

describe('project updates (news posts linked to a project)', () => {
  it('shows published news about the project on its page, newest first', async () => {
    const { agent: admin } = await loggedInAgent();
    const p = await project(admin);
    await admin.post('/api/admin/articles').send({ title: { en: '[SAMPLE] First week' }, projectId: p.id, status: 'published' }).expect(201);
    await admin.post('/api/admin/articles').send({ title: { en: '[SAMPLE] Draft note' }, projectId: p.id }).expect(201); // draft: hidden
    await admin.post('/api/admin/articles').send({ title: { en: '[SAMPLE] Unrelated news' }, status: 'published' }).expect(201);
    const res = await request(app).get(`/api/projects/${p.slug}/updates`).expect(200);
    expect(res.body.data.map((a: { title: string }) => a.title)).toEqual(['[SAMPLE] First week']);
    await admin.post('/api/admin/articles').send({ title: { en: 'x' }, projectId: 999999 }).expect(409); // no such project
  });
});
