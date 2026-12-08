import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { loggedInAgent, newIp, pool, request, app, resetDb } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

/**
 * These tests send the exact request bodies the admin screens in frontend/src/admin send,
 * so a change on either side that breaks the contract is caught here.
 */
describe('admin screens contract', () => {
  it('creates, edits, publishes and archives a project the way the editor does', async () => {
    const { agent } = await loggedInAgent();
    const body = {
      coverMediaId: null, mediaIds: [],
      title: { en: 'Feeding round', si: '', ta: '' }, summary: {}, body: { en: 'Story' },
      category: 'baw_baw_yathra', isFeatured: false, status: 'draft',
    };
    const created = (await agent.post('/api/admin/projects').send(body).expect(201)).body.data;
    expect(created.status).toBe('draft');
    expect((await request(app).get('/api/projects')).body.data).toHaveLength(0);

    await agent.patch(`/api/admin/projects/${created.id}`).send({ ...body, title: { en: 'Feeding round 2' } }).expect(200);
    await agent.post(`/api/admin/projects/${created.id}/publish`).expect(200);
    expect((await request(app).get('/api/projects')).body.data[0].title).toBe('Feeding round 2');
    await agent.post(`/api/admin/projects/${created.id}/archive`).expect(200);
    expect((await request(app).get('/api/projects')).body.data).toHaveLength(0);
    // lists used by the screens
    expect((await agent.get('/api/admin/projects?status=archived&limit=20&page=1').expect(200)).body.meta.total).toBe(1);
  });

  it('creates a plan with an empty date and an animal with plain fields', async () => {
    const { agent } = await loggedInAgent();
    await agent.post('/api/admin/plans').send({ coverMediaId: null, mediaIds: [], title: { en: 'Second route' }, description: {}, planStatus: 'planned', targetDate: null, status: 'published' }).expect(201);
    await agent.post('/api/admin/plans').send({ coverMediaId: null, mediaIds: [], title: { en: 'Vet day' }, description: {}, planStatus: 'ongoing', targetDate: '2027-03-01', status: 'draft' }).expect(201);
    await agent.post('/api/admin/animals').send({ coverMediaId: null, mediaIds: [], story: { en: 'Found near the railway' }, name: 'Rani', species: 'Dog', careStatus: 'in_care', status: 'published' }).expect(201);
    expect((await request(app).get('/api/plans')).body.data).toHaveLength(1);
    expect((await request(app).get('/api/animals')).body.data[0].name).toBe('Rani');
  });

  it('uploads a photo from the form, then uses it as a cover and in the gallery', async () => {
    const { agent } = await loggedInAgent();
    const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#0f3b2f' } }).png().toBuffer();
    // The form sends empty optional fields as empty strings.
    const up = await agent.post('/api/admin/media').field('altEn', 'A volunteer with a puppy').field('captionEn', '').field('inGallery', 'false')
      .attach('file', png, { filename: 'a.png', contentType: 'image/png' }).expect(201);
    const m = up.body.data;
    expect(m.altText.en).toBe('A volunteer with a puppy');
    const proj = (await agent.post('/api/admin/projects').send({ title: { en: 'With photo' }, coverMediaId: m.id, mediaIds: [m.id], status: 'published' }).expect(201)).body.data;
    expect(proj.cover.id).toBe(m.id);
    const pub = (await request(app).get(`/api/projects/${proj.slug}`)).body.data;
    expect(pub.cover.alt).toBe('A volunteer with a puppy');
    expect(pub.gallery).toHaveLength(1);
    // editing alt text in three languages, and the "still used" protection
    await agent.patch(`/api/admin/media/${m.id}`).send({ altText: { en: 'A volunteer with a puppy', si: 'x' }, caption: { en: '' }, inGallery: true }).expect(200);
    await agent.delete(`/api/admin/media/${m.id}`).expect(409);
    await agent.post('/api/admin/media/video').send({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', caption: { en: '' }, inGallery: true }).expect(201);
    expect((await agent.get('/api/admin/media?limit=24&page=1').expect(200)).body.meta.total).toBe(2);
  });

  it('saves settings from the form, with empty contact boxes hiding buttons', async () => {
    const { agent } = await loggedInAgent();
    await agent.put('/api/admin/settings').send({
      site: { name: { en: 'Abhayadhana Yathra', si: '', ta: '' }, tagline: { en: 'Be the reason' }, about: { en: 'We are volunteers.' } },
      contact: { whatsapp: '94771234567', telegram: '', email: '', phone: '' },
    }).expect(200);
    const pub = (await request(app).get('/api/settings/public')).body.data;
    expect(pub.contact).toEqual({ whatsapp: '94771234567' });
    expect(pub.site.tagline).toBe('Be the reason');
  });

  it('manages impact numbers and walks a testimonial through publishing', async () => {
    const { agent } = await loggedInAgent();
    const imp = (await agent.post('/api/admin/impact').send({ label: { en: 'Meals shared' }, value: 4200, suffix: '+', sortOrder: 0, isVisible: true }).expect(201)).body.data;
    await agent.patch(`/api/admin/impact/${imp.id}`).send({ label: { en: 'Meals shared' }, value: 4300, suffix: '+', sortOrder: 0, isVisible: true }).expect(200);
    expect((await request(app).get('/api/impact')).body.data[0].value).toBe(4300);

    const ip = newIp();
    await request(app).post('/api/feedback').set('X-Forwarded-For', ip).send({ type: 'testimonial', message: 'Thank you, you saved our dog.', publicationConsent: true, displayName: 'Nimali', wantsReply: false }).expect(201);
    const fb = (await agent.get('/api/admin/feedback?limit=15&page=1').expect(200)).body;
    expect(fb.meta.pending).toBe(1);
    const id = fb.data[0].id;
    // The inbox saves the note and display name first, then publishes.
    await agent.patch(`/api/admin/feedback/${id}`).send({ displayName: 'Nimali', displayRelationship: null, adminNote: 'Called her' }).expect(200);
    await agent.post(`/api/admin/feedback/${id}/publish`).expect(200);
    expect((await request(app).get('/api/testimonials')).body.data[0].displayName).toBe('Nimali');
    await agent.post(`/api/admin/feedback/${id}/unpublish`).expect(200);
    expect((await request(app).get('/api/testimonials')).body.data).toHaveLength(0);
    await agent.delete(`/api/admin/feedback/${id}`).expect(200);
    expect((await agent.get('/api/admin/audit-logs?limit=30&page=1').expect(200)).body.data.length).toBeGreaterThan(3);
  });
});
