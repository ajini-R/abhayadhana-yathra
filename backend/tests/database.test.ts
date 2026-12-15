import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { pool, resetDb } from './helpers.js';

// These tests talk to the database directly to prove the RULES live in PostgreSQL itself.
const fails = async (sql: string, params: unknown[] = []) => {
  await expect(pool.query(sql, params)).rejects.toMatchObject({ code: expect.stringMatching(/^23/) });
};

beforeEach(resetDb);
afterAll(() => pool.end());

describe('database rules', () => {
  it('accounts: new rows default to a pending volunteer, and an admin is always approved', async () => {
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash, name) VALUES ('new@example.com', 'x', 'New') RETURNING role, status`,
    );
    expect(rows[0]).toEqual({ role: 'volunteer', status: 'pending' });
    await fails(`INSERT INTO users (email, password_hash, name, role, status) VALUES ('a@example.com', 'x', 'A', 'admin', 'pending')`);
    await fails(`INSERT INTO users (email, password_hash, name) VALUES ('Upper@Example.com', 'x', 'U')`);
  });

  it('requires an English title and a clean slug', async () => {
    await fails(`INSERT INTO projects (slug, title) VALUES ('ok-slug', '{"si":"x"}')`);
    await fails(`INSERT INTO projects (slug, title) VALUES ('Bad Slug!', '{"en":"x"}')`);
    await pool.query(`INSERT INTO projects (slug, title) VALUES ('ok-slug', '{"en":"x"}')`);
  });

  it('forbids duplicate slugs', async () => {
    await pool.query(`INSERT INTO projects (slug, title) VALUES ('same', '{"en":"x"}')`);
    await fails(`INSERT INTO projects (slug, title) VALUES ('same', '{"en":"y"}')`);
  });

  it('forbids a published item without a published date', async () => {
    await fails(`INSERT INTO projects (slug, title, status) VALUES ('p', '{"en":"x"}', 'published')`);
  });

  it('feedback: cannot publish a complaint, or a testimonial without consent', async () => {
    await fails(
      `INSERT INTO feedback (type, message, status, is_published, publication_consent, display_name, published_at)
       VALUES ('complaint', 'This is a complaint message', 'approved', TRUE, TRUE, 'X', now())`,
    );
    await fails(
      `INSERT INTO feedback (type, message, status, is_published, publication_consent, display_name, published_at)
       VALUES ('testimonial', 'Thank you so much for helping', 'approved', TRUE, FALSE, 'X', now())`,
    );
    await pool.query(
      `INSERT INTO feedback (type, message, status, is_published, publication_consent, display_name, published_at)
       VALUES ('testimonial', 'Thank you so much for helping', 'approved', TRUE, TRUE, 'X', now())`,
    );
  });

  it('feedback: a reply needs an email, and consent exists only for testimonials', async () => {
    await fails(`INSERT INTO feedback (type, message, wants_reply) VALUES ('suggestion', 'Please do more of this', TRUE)`);
    await fails(`INSERT INTO feedback (type, message, publication_consent) VALUES ('suggestion', 'Please do more of this', TRUE)`);
    await fails(`INSERT INTO feedback (type, message) VALUES ('suggestion', 'short')`);
  });

  it('media: an image needs alt text; a video needs a provider and id', async () => {
    await fails(`INSERT INTO media (kind, storage_key, mime_type) VALUES ('image', 'a/b', 'image/webp')`);
    await fails(`INSERT INTO media (kind) VALUES ('video_embed')`);
    await pool.query(`INSERT INTO media (kind, video_provider, video_id) VALUES ('video_embed', 'youtube', 'dQw4w9WgXcQ')`);
  });

  it('keeps updated_at fresh automatically', async () => {
    await pool.query(`INSERT INTO projects (slug, title) VALUES ('t', '{"en":"x"}')`);
    const before = (await pool.query('SELECT updated_at FROM projects')).rows[0].updated_at as Date;
    await new Promise((r) => setTimeout(r, 15));
    await pool.query(`UPDATE projects SET sort_order = 5`);
    const after = (await pool.query('SELECT updated_at FROM projects')).rows[0].updated_at as Date;
    expect(after.getTime()).toBeGreaterThan(before.getTime());
  });
});
