import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app, loggedInAgent, newIp, pool, request, resetDb } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

type Agent = Awaited<ReturnType<typeof loggedInAgent>>['agent'];
const submit = (body: object) => request(app).post('/api/feedback').set('X-Forwarded-For', newIp()).send(body);
const story = (over: object = {}) => ({
  type: 'testimonial', message: 'You helped my family when we had nothing.', name: 'Kumari Silva',
  publicationConsent: true, ...over,
});

async function project(admin: Agent, title = '[SAMPLE] Dry rations', status = 'published') {
  const r = await admin.post('/api/admin/projects').send({ title: { en: title, si: 'වියළි සලාක' }, status }).expect(201);
  return r.body.data as { id: number; slug: string };
}
async function publishAll(admin: Agent) {
  const { rows } = await pool.query('SELECT id FROM feedback');
  for (const r of rows) await admin.post(`/api/admin/feedback/${r.id}/publish`).expect(200);
}

describe('who wrote the feedback (author type)', () => {
  it('stores the author type and project, and defaults to "visitor"', async () => {
    const { agent } = await loggedInAgent();
    const p = await project(agent);
    await submit(story({ authorType: 'beneficiary', projectId: p.id, displayName: 'A mother from Anuradhapura' })).expect(201);
    await submit({ type: 'suggestion', message: 'Please visit our village too.' }).expect(201);
    const { rows } = await pool.query('SELECT author_type, project_id FROM feedback ORDER BY id');
    expect(rows).toEqual([{ author_type: 'beneficiary', project_id: p.id }, { author_type: 'visitor', project_id: null }]);
    await submit(story({ authorType: 'president' })).expect(400);
  });

  it('refuses a project that does not exist or is not published', async () => {
    const { agent } = await loggedInAgent();
    const draft = await project(agent, '[SAMPLE] Secret draft', 'draft');
    await submit(story({ projectId: 999999 })).expect(400);
    await submit(story({ projectId: draft.id })).expect(400);
  });
});

describe('extra privacy for people we helped (beneficiaries)', () => {
  it('never allows their real name as the public name', async () => {
    const res = await submit(story({ authorType: 'beneficiary', displayName: ' kumari silva ' })).expect(400);
    expect(res.body.error.fields.displayName).toBeDefined();
    // A visitor may use their own name if they want.
    await submit(story({ authorType: 'visitor', displayName: 'Kumari Silva' })).expect(201);
  });

  it('uses "Someone we helped" when they allow publishing but give no description', async () => {
    await submit(story({ authorType: 'beneficiary' })).expect(201);
    const { rows } = await pool.query('SELECT display_name FROM feedback');
    expect(rows[0].display_name).toBe('Someone we helped');
  });

  it('the database itself refuses a beneficiary shown under their real name', async () => {
    await expect(pool.query(
      `INSERT INTO feedback (type, message, name, author_type, display_name) VALUES ('testimonial', 'A long enough message', 'Kumari', 'beneficiary', 'KUMARI')`,
    )).rejects.toMatchObject({ code: '23514' });
  });

  it('the admin cannot turn a story into a beneficiary story that shows the real name', async () => {
    const { agent } = await loggedInAgent();
    await submit(story({ authorType: 'visitor', displayName: 'Kumari Silva' })).expect(201);
    const { rows } = await pool.query('SELECT id FROM feedback');
    await agent.patch(`/api/admin/feedback/${rows[0].id}`).send({ authorType: 'beneficiary' }).expect(400);
    await agent.patch(`/api/admin/feedback/${rows[0].id}`).send({ authorType: 'beneficiary', displayName: 'A mother from Galle' }).expect(200);
  });
});

describe('stories on the right pages', () => {
  it('filters published stories by author type and by project, with the project title in the visitor language', async () => {
    const { agent } = await loggedInAgent();
    const p = await project(agent);
    await submit(story({ authorType: 'beneficiary', projectId: p.id, displayName: 'A mother from Anuradhapura' })).expect(201);
    await submit(story({ authorType: 'volunteer', name: 'Nimal', displayName: 'Nimal, volunteer', message: 'Feeding dogs on Sundays is the best part of my week.' })).expect(201);
    await publishAll(agent);

    const helped = await request(app).get('/api/testimonials?author=beneficiary&lang=si').expect(200);
    expect(helped.body.data).toHaveLength(1);
    expect(helped.body.data[0]).toMatchObject({ authorType: 'beneficiary', projectSlug: p.slug, projectTitle: 'වියළි සලාක', displayName: 'A mother from Anuradhapura' });
    expect(JSON.stringify(helped.body)).not.toContain('Kumari'); // the real name never leaks

    const forProject = await request(app).get(`/api/testimonials?project=${p.slug}`).expect(200);
    expect(forProject.body.data.map((s: { authorType: string }) => s.authorType)).toEqual(['beneficiary']);
    expect((await request(app).get('/api/testimonials')).body.data).toHaveLength(2);
  });

  it('hides the project link when that project is no longer published', async () => {
    const { agent } = await loggedInAgent();
    const p = await project(agent);
    await submit(story({ projectId: p.id, displayName: 'A visitor' })).expect(201);
    await publishAll(agent);
    await agent.post(`/api/admin/projects/${p.id}/unpublish`).expect(200);
    const res = await request(app).get('/api/testimonials').expect(200);
    expect(res.body.data[0]).toMatchObject({ projectSlug: null, projectTitle: null });
  });

  it('the admin inbox can filter by author type and shows the project', async () => {
    const { agent } = await loggedInAgent();
    const p = await project(agent);
    await submit(story({ authorType: 'donor', projectId: p.id, displayName: 'A supporter' })).expect(201);
    await submit({ type: 'suggestion', message: 'More visits please, thank you.' }).expect(201);
    const res = await agent.get('/api/admin/feedback?author=donor').expect(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ authorType: 'donor', projectId: p.id, projectTitle: '[SAMPLE] Dry rations' });
  });
});
