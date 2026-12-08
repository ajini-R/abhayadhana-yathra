import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app, loggedInAgent, newIp, pool, request, resetDb } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const submit = (body: object, ip = newIp()) => request(app).post('/api/feedback').set('X-Forwarded-For', ip).send(body);

describe('feedback submission (public)', () => {
  it('stores a testimonial as pending and private', async () => {
    const res = await submit({
      type: 'testimonial', message: 'The shelter changed our lives, thank you.', name: 'Nimal Perera',
      email: 'nimal@example.com', displayName: 'A supporter from Kandy', publicationConsent: true,
    }).expect(201);
    expect(res.body).toEqual({ data: { received: true } });
    const row = (await pool.query('SELECT * FROM feedback')).rows[0];
    expect(row.status).toBe('pending');
    expect(row.is_published).toBe(false);
    expect(row.ip_hash).toMatch(/^[0-9a-f]{64}$/);
    // The raw IP is never stored anywhere.
    expect(JSON.stringify(row)).not.toContain('203.0.113');
  });

  it('forces consent off for complaints and suggestions, whatever the browser sends', async () => {
    await submit({ type: 'complaint', message: 'This is a private complaint.', publicationConsent: true, relationshipConsent: true, displayName: 'Me', displayRelationship: 'Donor' }).expect(201);
    const row = (await pool.query('SELECT * FROM feedback')).rows[0];
    expect(row.publication_consent).toBe(false);
    expect(row.relationship_consent).toBe(false);
    expect(row.display_name).toBeNull();
  });

  it('requires an email only when a reply is wanted', async () => {
    await submit({ type: 'suggestion', message: 'Please add more volunteer days.', wantsReply: true }).expect(400);
    await submit({ type: 'suggestion', message: 'Please add more volunteer days.', wantsReply: true, email: 'a@example.com' }).expect(201);
    await submit({ type: 'suggestion', message: 'Please add more volunteer days.' }).expect(201);
  });

  it('silently drops bots that fill the hidden honeypot field', async () => {
    await submit({ type: 'suggestion', message: 'Buy cheap pills now now now', website: 'http://spam.example' }).expect(201);
    expect((await pool.query('SELECT count(*)::int AS n FROM feedback')).rows[0].n).toBe(0);
  });

  it('validates length and type', async () => {
    await submit({ type: 'suggestion', message: 'short' }).expect(400);
    await submit({ type: 'rumour', message: 'This is a long enough message.' }).expect(400);
    await submit({ type: 'suggestion', message: 'x'.repeat(2001) }).expect(400);
  });

  it('limits one visitor to 5 messages per hour', async () => {
    const ip = newIp();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await submit({ type: 'suggestion', message: `Suggestion number ${i} for you` }, ip)).status);
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
  });
});

describe('moderation and public testimonials', () => {
  async function pendingTestimonial(extra: object = {}) {
    await submit({ type: 'testimonial', message: 'Wonderful work, thank you all.', name: 'Secret Name', email: 'secret@example.com', phone: '0771234567', publicationConsent: true, displayName: 'A supporter', displayRelationship: 'Donor', relationshipConsent: false, ...extra }).expect(201);
    return (await pool.query('SELECT id FROM feedback ORDER BY id DESC LIMIT 1')).rows[0].id as number;
  }

  it('shows nothing publicly until the founder publishes, and never leaks private data', async () => {
    const { agent } = await loggedInAgent();
    const id = await pendingTestimonial();
    expect((await request(app).get('/api/testimonials')).body.data).toHaveLength(0);

    await agent.post(`/api/admin/feedback/${id}/publish`).expect(200);
    const res = await request(app).get('/api/testimonials').expect(200);
    expect(res.body.data).toHaveLength(1);
    const text = JSON.stringify(res.body);
    for (const secret of ['Secret Name', 'secret@example.com', '0771234567', 'ip_hash', 'adminNote']) expect(text).not.toContain(secret);
    expect(res.body.data[0].displayName).toBe('A supporter');
    // Relationship consent was false, so the relationship stays hidden.
    expect(res.body.data[0].displayRelationship).toBeNull();

    await agent.post(`/api/admin/feedback/${id}/unpublish`).expect(200);
    expect((await request(app).get('/api/testimonials')).body.data).toHaveLength(0);
  });

  it('shows the relationship only with consent', async () => {
    const { agent } = await loggedInAgent();
    const id = await pendingTestimonial({ relationshipConsent: true });
    await agent.post(`/api/admin/feedback/${id}/publish`).expect(200);
    expect((await request(app).get('/api/testimonials')).body.data[0].displayRelationship).toBe('Donor');
  });

  it('refuses to publish without consent, or to publish a complaint', async () => {
    const { agent } = await loggedInAgent();
    const noConsent = await pendingTestimonial({ publicationConsent: false });
    const r1 = await agent.post(`/api/admin/feedback/${noConsent}/publish`);
    expect(r1.status).toBe(409);
    await submit({ type: 'complaint', message: 'A private complaint about something.' }).expect(201);
    const complaintId = (await pool.query("SELECT id FROM feedback WHERE type = 'complaint'")).rows[0].id;
    expect((await agent.post(`/api/admin/feedback/${complaintId}/publish`)).status).toBe(400);
    expect((await request(app).get('/api/testimonials')).body.data).toHaveLength(0);
  });

  it('keeps the inbox private and lets the founder resolve, archive and delete', async () => {
    const { agent } = await loggedInAgent();
    const id = await pendingTestimonial();
    await request(app).get('/api/admin/feedback').expect(401);
    const inbox = await agent.get('/api/admin/feedback?status=pending').expect(200);
    expect(inbox.body.data[0]).toMatchObject({ email: 'secret@example.com', name: 'Secret Name' });
    expect(inbox.body.meta.pending).toBe(1);
    await agent.patch(`/api/admin/feedback/${id}`).send({ adminNote: 'Call back on Monday', displayName: 'A supporter from Kandy' }).expect(200);
    await agent.post(`/api/admin/feedback/${id}/publish`).expect(200);
    await agent.post(`/api/admin/feedback/${id}/archive`).expect(200);
    expect((await request(app).get('/api/testimonials')).body.data).toHaveLength(0); // archiving also unpublishes
    await agent.post(`/api/admin/feedback/${id}/resolve`).expect(200);
    await agent.delete(`/api/admin/feedback/${id}`).expect(200);
    await agent.get(`/api/admin/feedback/${id}`).expect(404);
    const actions = (await agent.get('/api/admin/audit-logs')).body.data.map((l: { action: string }) => l.action);
    expect(actions).toEqual(expect.arrayContaining(['feedback.published', 'feedback.archived', 'feedback.resolved', 'feedback.deleted']));
  });
});
