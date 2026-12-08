import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app, loggedInAgent, pool, request, resetDb } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

describe('public content API', () => {
  it('answers the health check', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
  });

  it('shows only published items, and 404 for drafts', async () => {
    const { agent } = await loggedInAgent();
    const draft = await agent.post('/api/admin/projects').send({ title: { en: 'Hidden draft' } }).expect(201);
    const live = await agent.post('/api/admin/projects').send({ title: { en: 'Visible one' }, status: 'published' }).expect(201);
    expect(draft.body.data.status).toBe('draft');
    expect(live.body.data.slug).toBe('visible-one');

    const list = await request(app).get('/api/projects').expect(200);
    expect(list.body.data.map((p: { slug: string }) => p.slug)).toEqual(['visible-one']);
    await request(app).get('/api/projects/hidden-draft').expect(404);
    await request(app).get('/api/projects/visible-one').expect(200);
  });

  it('returns the visitor language with an English fallback', async () => {
    const { agent } = await loggedInAgent();
    await agent.post('/api/admin/projects').send({
      title: { en: 'Shelter', si: 'සිංහල මාතෘකාව' },
      summary: { en: 'English summary only' },
      status: 'published',
    });
    const si = await request(app).get('/api/projects?lang=si').expect(200);
    expect(si.body.data[0].title).toBe('සිංහල මාතෘකාව');
    expect(si.body.data[0].summary).toBe('English summary only'); // no Sinhala summary: falls back
    const ta = await request(app).get('/api/projects?lang=ta').expect(200);
    expect(ta.body.data[0].title).toBe('Shelter');
  });

  it('creates unique slugs automatically and filters by category', async () => {
    const { agent } = await loggedInAgent();
    const a = await agent.post('/api/admin/projects').send({ title: { en: 'Same Title' }, status: 'published' }).expect(201);
    const b = await agent.post('/api/admin/projects').send({ title: { en: 'Same Title' }, category: 'shelter', status: 'published' }).expect(201);
    expect(a.body.data.slug).toBe('same-title');
    expect(b.body.data.slug).toBe('same-title-2');
    const shelters = await request(app).get('/api/projects?category=shelter').expect(200);
    expect(shelters.body.data).toHaveLength(1);
    expect(shelters.body.meta.total).toBe(1);
  });

  it('validates input and never trusts the browser', async () => {
    const { agent } = await loggedInAgent();
    const noTitle = await agent.post('/api/admin/projects').send({ title: { si: 'x' } }).expect(400);
    expect(noTitle.body.error.code).toBe('VALIDATION_ERROR');
    await agent.post('/api/admin/projects').send({ title: { en: 'x' }, category: 'hacked' }).expect(400);
    await agent.post('/api/admin/projects').send({ title: { en: 'x' }, slug: 'Bad Slug' }).expect(400);
    await agent.post('/api/admin/projects').send({ title: { en: 'x' }, status: 'published; DROP TABLE projects' }).expect(400);
    // SQL injection attempt in search: handled as plain text.
    await request(app).get(`/api/projects?q=${encodeURIComponent("'; DROP TABLE projects; --")}`).expect(200);
    await request(app).get('/api/projects').expect(200);
  });

  it('publishes, unpublishes and archives, keeping the first publish date', async () => {
    const { agent } = await loggedInAgent();
    const created = await agent.post('/api/admin/plans').send({ title: { en: 'New school' }, planStatus: 'planned', targetDate: '2027-03-01' }).expect(201);
    const id = created.body.data.id;
    expect(created.body.data.publishedAt).toBeNull();
    const pub = await agent.post(`/api/admin/plans/${id}/publish`).expect(200);
    const firstDate = pub.body.data.publishedAt;
    expect(firstDate).toBeTruthy();
    expect((await request(app).get('/api/plans')).body.data).toHaveLength(1);
    await agent.post(`/api/admin/plans/${id}/unpublish`).expect(200);
    expect((await request(app).get('/api/plans')).body.data).toHaveLength(0);
    const again = await agent.post(`/api/admin/plans/${id}/publish`).expect(200);
    expect(again.body.data.publishedAt).toBe(firstDate);
    await agent.post(`/api/admin/plans/${id}/archive`).expect(200);
    expect((await request(app).get('/api/plans')).body.data).toHaveLength(0);
    const detail = await agent.get(`/api/admin/plans/${id}`).expect(200);
    expect(detail.body.data.targetDate).toBe('2027-03-01');
  });

  it('supports animals, articles and impact numbers', async () => {
    const { agent } = await loggedInAgent();
    await agent.post('/api/admin/animals').send({ name: 'Rex', species: 'Dog', status: 'published', story: { en: 'Found near the road' } }).expect(201);
    await agent.post('/api/admin/animals').send({ species: 'Dog' }).expect(400);
    await agent.post('/api/admin/articles').send({ title: { en: 'First news' }, status: 'published' }).expect(201);
    await agent.post('/api/admin/impact').send({ label: { en: 'Meals shared' }, value: 120, suffix: '+' }).expect(201);
    await agent.post('/api/admin/impact').send({ label: { en: 'Hidden' }, value: 1, isVisible: false }).expect(201);
    expect((await request(app).get('/api/animals')).body.data[0]).toMatchObject({ name: 'Rex', slug: 'rex' });
    expect((await request(app).get('/api/articles')).body.data).toHaveLength(1);
    const impact = (await request(app).get('/api/impact')).body.data;
    expect(impact).toEqual([expect.objectContaining({ label: 'Meals shared', value: 120, suffix: '+' })]);
  });

  it('records admin actions in the audit log', async () => {
    const { agent } = await loggedInAgent();
    await agent.post('/api/admin/projects').send({ title: { en: 'Audited' } }).expect(201);
    const logs = await agent.get('/api/admin/audit-logs').expect(200);
    expect(logs.body.data.map((l: { action: string }) => l.action)).toContain('project.created');
  });
});
