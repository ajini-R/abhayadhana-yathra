import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app, createAdmin, newIp, pool, request, resetDb } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

describe('admin authentication', () => {
  it('blocks every admin route without a login', async () => {
    for (const path of ['/projects', '/plans', '/articles', '/animals', '/impact', '/media', '/feedback', '/settings', '/audit-logs']) {
      const res = await request(app).get(`/api/admin${path}`);
      expect(res.status, path).toBe(401);
    }
  });

  it('logs in with a secure cookie and never exposes the password hash', async () => {
    const admin = await createAdmin();
    const res = await request(app)
      .post('/api/admin/auth/login')
      .set('X-Forwarded-For', newIp())
      .send({ email: 'FOUNDER@example.com', password: admin.password })
      .expect(200);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(JSON.stringify(res.body)).not.toContain('password');
    expect(res.body.data.admin.email).toBe('founder@example.com');
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const admin = await createAdmin();
    const ip = newIp();
    const wrongPassword = await request(app).post('/api/admin/auth/login').set('X-Forwarded-For', ip).send({ email: admin.email, password: 'nope-nope-nope' });
    const unknownEmail = await request(app).post('/api/admin/auth/login').set('X-Forwarded-For', ip).send({ email: 'nobody@example.com', password: 'nope-nope-nope' });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message);
  });

  it('rate limits repeated failed logins', async () => {
    const admin = await createAdmin();
    const ip = newIp();
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = await request(app).post('/api/admin/auth/login').set('X-Forwarded-For', ip).send({ email: admin.email, password: 'wrong-wrong-wrong' });
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);
  });

  it('supports me, logout and password change', async () => {
    const admin = await createAdmin();
    const agent = request.agent(app);
    await agent.post('/api/admin/auth/login').set('X-Forwarded-For', newIp()).send({ email: admin.email, password: admin.password }).expect(200);
    await agent.get('/api/admin/auth/me').expect(200);
    await agent.post('/api/admin/auth/change-password').send({ currentPassword: 'wrong-current-pass', newPassword: 'another-long-password' }).expect(401);
    await agent.post('/api/admin/auth/change-password').send({ currentPassword: admin.password, newPassword: 'short' }).expect(400);
    await agent.post('/api/admin/auth/change-password').send({ currentPassword: admin.password, newPassword: 'another-long-password' }).expect(200);
    await agent.post('/api/admin/auth/logout').expect(200);
    await agent.get('/api/admin/auth/me').expect(401);
    await request(app).post('/api/admin/auth/login').set('X-Forwarded-For', newIp()).send({ email: admin.email, password: 'another-long-password' }).expect(200);
  });

  it('rejects a deactivated admin even with an old cookie', async () => {
    const admin = await createAdmin();
    const agent = request.agent(app);
    await agent.post('/api/admin/auth/login').set('X-Forwarded-For', newIp()).send({ email: admin.email, password: admin.password }).expect(200);
    await pool.query('UPDATE admins SET is_active = FALSE');
    await agent.get('/api/admin/auth/me').expect(401);
  });
});
