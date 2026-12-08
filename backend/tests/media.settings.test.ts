import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app, loggedInAgent, pool, request, resetDb } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const png = () => sharp({ create: { width: 2400, height: 1600, channels: 3, background: '#d97706' } }).png().toBuffer();

describe('media', () => {
  it('uploads an image, makes three WebP sizes and removes metadata', async () => {
    const { agent } = await loggedInAgent();
    const res = await agent
      .post('/api/admin/media')
      .field('altEn', 'Volunteers feeding puppies')
      .field('inGallery', 'true')
      .attach('file', await png(), { filename: 'photo.png', contentType: 'image/png' })
      .expect(201);
    const { urls, width } = res.body.data;
    expect(Object.keys(urls)).toEqual(['thumb', 'medium', 'large']);
    expect(width).toBe(1600); // resized down from 2400

    const key = (await pool.query('SELECT storage_key FROM media')).rows[0].storage_key as string;
    for (const size of ['thumb', 'medium', 'large']) {
      const file = path.join(process.env.UPLOAD_DIR!, `${key}-${size}.webp`);
      expect(fs.existsSync(file), size).toBe(true);
      expect((await sharp(file).metadata()).format).toBe('webp');
    }
    const gallery = await request(app).get('/api/gallery').expect(200);
    expect(gallery.body.data[0].alt).toBe('Volunteers feeding puppies');
  });

  it('refuses fake images, SVG, missing alt text and oversize files', async () => {
    const { agent } = await loggedInAgent();
    const fake = await agent.post('/api/admin/media').field('altEn', 'x').attach('file', Buffer.from('<?php echo 1; ?>'), { filename: 'evil.png', contentType: 'image/png' });
    expect(fake.status).toBe(400);
    const svg = await agent.post('/api/admin/media').field('altEn', 'x').attach('file', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), { filename: 'a.svg', contentType: 'image/svg+xml' });
    expect(svg.status).toBe(400);
    const noAlt = await agent.post('/api/admin/media').attach('file', await png(), { filename: 'p.png', contentType: 'image/png' });
    expect(noAlt.status).toBe(400);
    const big = await agent.post('/api/admin/media').field('altEn', 'x').attach('file', Buffer.alloc(6 * 1024 * 1024, 1), { filename: 'big.png', contentType: 'image/png' });
    expect(big.status).toBe(413);
    expect((await pool.query('SELECT count(*)::int AS n FROM media')).rows[0].n).toBe(0);
  });

  it('accepts only YouTube and Facebook video links', async () => {
    const { agent } = await loggedInAgent();
    const yt = await agent.post('/api/admin/media/video').send({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }).expect(201);
    expect(yt.body.data.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    await agent.post('/api/admin/media/video').send({ url: 'https://youtu.be/dQw4w9WgXcQ' }).expect(201);
    await agent.post('/api/admin/media/video').send({ url: 'https://www.facebook.com/abhaya/videos/12345' }).expect(201);
    for (const bad of ['https://evil.example/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'http://youtube.com/watch?v=dQw4w9WgXcQ', 'not a url']) {
      await agent.post('/api/admin/media/video').send({ url: bad }).expect(400);
    }
  });

  it('cannot delete a photo that a page still uses, but can once it is free', async () => {
    const { agent } = await loggedInAgent();
    const m = await agent.post('/api/admin/media').field('altEn', 'cover').attach('file', await png(), { filename: 'c.png', contentType: 'image/png' }).expect(201);
    const project = await agent.post('/api/admin/projects').send({ title: { en: 'With cover' }, status: 'published', coverMediaId: m.body.data.id, mediaIds: [m.body.data.id] }).expect(201);
    const pub = await request(app).get('/api/projects/with-cover').expect(200);
    expect(pub.body.data.cover.urls.medium).toContain('/uploads/');
    expect(pub.body.data.gallery).toHaveLength(1);
    await agent.delete(`/api/admin/media/${m.body.data.id}`).expect(409);
    await agent.patch(`/api/admin/projects/${project.body.data.id}`).send({ coverMediaId: null, mediaIds: [] }).expect(200);
    await agent.delete(`/api/admin/media/${m.body.data.id}`).expect(200);
  });
});

describe('site settings and contact buttons', () => {
  it('hides every contact channel that has not been set', async () => {
    const res = await request(app).get('/api/settings/public').expect(200);
    expect(res.body.data.contact).toEqual({});
  });

  it('validates and stores contact details, then exposes only what is set', async () => {
    const { agent } = await loggedInAgent();
    await agent.put('/api/admin/settings').send({ contact: { whatsapp: '+94 77 123' } }).expect(400);
    await agent.put('/api/admin/settings').send({ contact: { email: 'not-an-email' } }).expect(400);
    await agent.put('/api/admin/settings').send({ contact: { telegram: 'ab' } }).expect(400);
    await agent.put('/api/admin/settings').send({ contact: { whatsapp: '94771234567', telegram: '@abhaya_help', email: '' } }).expect(200);
    const pub = await request(app).get('/api/settings/public').expect(200);
    expect(pub.body.data.contact).toEqual({ whatsapp: '94771234567', telegram: 'abhaya_help' });
    // Clearing a field hides that button again.
    await agent.put('/api/admin/settings').send({ contact: { whatsapp: '' } }).expect(200);
    expect((await request(app).get('/api/settings/public')).body.data.contact).toEqual({ telegram: 'abhaya_help' });
  });

  it('serves the site name in the visitor language', async () => {
    const { agent } = await loggedInAgent();
    await agent.put('/api/admin/settings').send({ site: { name: { en: 'Abhayadhana Yathra', si: 'සිංහල නම' } } }).expect(200);
    expect((await request(app).get('/api/settings/public?lang=si')).body.data.site.name).toBe('සිංහල නම');
    expect((await request(app).get('/api/settings/public?lang=ta')).body.data.site.name).toBe('Abhayadhana Yathra');
  });
  it('stores the About text per language and falls back to English', async () => {
    const { agent } = await loggedInAgent();
    await agent.put('/api/admin/settings').send({ site: { about: { en: 'We are volunteers.', si: 'අපි ස්වේච්ඡා සේවකයෝ.' } } }).expect(200);
    expect((await request(app).get('/api/settings/public?lang=si')).body.data.site.about).toBe('අපි ස්වේච්ඡා සේවකයෝ.');
    expect((await request(app).get('/api/settings/public?lang=ta')).body.data.site.about).toBe('We are volunteers.');
  });
});
