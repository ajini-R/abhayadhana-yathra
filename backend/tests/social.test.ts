import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildKnowledge, clearKnowledgeCache } from '../src/modules/assistant/knowledge.js';
import { cleanSocialUrl } from '../src/modules/settings/settings.routes.js';
import { app, loggedInAgent, pool, request, resetDb } from './helpers.js';

beforeEach(async () => {
  await resetDb();
  clearKnowledgeCache();
});
afterAll(() => pool.end());

describe('cleanSocialUrl (the "Follow us" link checker)', () => {
  it('removes tracking parts and keeps only https on the right site', () => {
    expect(cleanSocialUrl('facebookPage', 'https://www.facebook.com/abayadhanayathra.srilanka?mibextid=LQQJ4d')).toBe('https://www.facebook.com/abayadhanayathra.srilanka');
    expect(cleanSocialUrl('facebookGroup', 'https://www.facebook.com/groups/617415265574757/?ref=share_group_link')).toBe('https://www.facebook.com/groups/617415265574757');
    expect(cleanSocialUrl('youtube', 'https://youtube.com/@abhayadanayathra-7080?si=wfilo-ngLf0GMPRA')).toBe('https://www.youtube.com/@abhayadanayathra-7080');
    expect(cleanSocialUrl('tiktok', 'tiktok.com/@asankayahampath')).toBe('https://www.tiktok.com/@asankayahampath');
    expect(cleanSocialUrl('instagram', 'http://m.instagram.com/asankayahampath/')).toBe('https://www.instagram.com/asankayahampath');
  });

  it('refuses the wrong site, look-alike sites, bare home pages and odd links', () => {
    expect(cleanSocialUrl('youtube', 'https://www.facebook.com/someone')).toBeNull(); // wrong box
    expect(cleanSocialUrl('facebookPage', 'https://facebook.com.evil.example/page')).toBeNull(); // look-alike
    expect(cleanSocialUrl('facebookPage', 'https://notfacebook.com/page')).toBeNull();
    expect(cleanSocialUrl('instagram', 'https://www.instagram.com/')).toBeNull(); // no profile
    expect(cleanSocialUrl('facebookGroup', 'https://www.facebook.com/somepage')).toBeNull(); // not a group
    expect(cleanSocialUrl('tiktok', 'javascript:alert(1)')).toBeNull();
    expect(cleanSocialUrl('tiktok', 'https://user:pass@www.tiktok.com/@x')).toBeNull();
  });
});

describe('social links in settings', () => {
  it('hides everything until the admin sets links', async () => {
    const res = await request(app).get('/api/settings/public').expect(200);
    expect(res.body.data.social).toEqual({});
  });

  it('saves cleaned links, rejects bad ones with a clear message, and shows only what is set', async () => {
    const { agent } = await loggedInAgent();
    const bad = await agent.put('/api/admin/settings').send({ social: { youtube: 'https://www.facebook.com/x' } }).expect(400);
    expect(JSON.stringify(bad.body)).toContain('YouTube channel');

    await agent
      .put('/api/admin/settings')
      .send({ social: { facebookPage: 'https://www.facebook.com/abayadhanayathra.srilanka?mibextid=LQQJ4d', youtube: 'https://youtube.com/@abhayadanayathra-7080?si=abc', tiktok: '' } })
      .expect(200);
    let pub = (await request(app).get('/api/settings/public')).body.data.social;
    expect(pub).toEqual({
      facebookPage: 'https://www.facebook.com/abayadhanayathra.srilanka',
      youtube: 'https://www.youtube.com/@abhayadanayathra-7080',
    });

    // Saving one link keeps the others; an empty box removes that link.
    await agent.put('/api/admin/settings').send({ social: { instagram: 'instagram.com/asankayahampath', youtube: '' } }).expect(200);
    pub = (await request(app).get('/api/settings/public')).body.data.social;
    expect(pub).toEqual({
      facebookPage: 'https://www.facebook.com/abayadhanayathra.srilanka',
      instagram: 'https://www.instagram.com/asankayahampath',
    });
  });

  it('only an admin can change them', async () => {
    await request(app).put('/api/admin/settings').send({ social: { youtube: 'https://www.youtube.com/@x' } }).expect(401);
  });

  it('teaches the AI assistant the links, naming whose personal account it is', async () => {
    const { agent } = await loggedInAgent();
    await agent
      .put('/api/admin/settings')
      .send({ contact: { person: 'Asanka' }, social: { youtube: 'https://www.youtube.com/@abhayadanayathra-7080', tiktok: 'https://www.tiktok.com/@asankayahampath' } })
      .expect(200);
    const k = await buildKnowledge('en');
    expect(k).toContain('YouTube channel (videos of the projects): https://www.youtube.com/@abhayadanayathra-7080');
    expect(k).toContain('Asanka on TikTok: https://www.tiktok.com/@asankayahampath');
    expect(k).not.toContain('Instagram');
  });
});
