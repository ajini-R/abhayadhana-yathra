import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app, createAdmin, createVolunteer, newIp, pool, request, resetDb } from './helpers.js';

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
    await pool.query('UPDATE users SET is_active = FALSE');
    await agent.get('/api/admin/auth/me').expect(401);
  });
});

describe('volunteer authentication and roles', () => {
  const volunteerLogin = (email: string, password: string, agent = request(app)) =>
    agent.post('/api/volunteer/auth/login').set('X-Forwarded-For', newIp()).send({ email, password });

  it('blocks every volunteer route without a login', async () => {
    await request(app).get('/api/volunteer/auth/me').expect(401);
  });

  it('lets an approved volunteer sign in, but never into the admin area', async () => {
    const v = await createVolunteer('approved');
    const agent = request.agent(app);
    const res = await volunteerLogin(v.email, v.password, agent).expect(200);
    expect(res.body.data.volunteer).toMatchObject({ email: v.email, role: 'volunteer' });
    expect(JSON.stringify(res.body)).not.toContain('password');
    await agent.get('/api/volunteer/auth/me').expect(200);
    // Signed in, but the wrong role: 403 (not 401) for every admin route.
    for (const path of ['/projects', '/media', '/feedback', '/settings', '/audit-logs', '/auth/me']) {
      const r = await agent.get(`/api/admin${path}`);
      expect(r.status, path).toBe(403);
    }
  });

  it('does not accept volunteer accounts on the admin login, or admins on the volunteer login', async () => {
    const v = await createVolunteer('approved');
    const a = await createAdmin();
    const asAdmin = await request(app).post('/api/admin/auth/login').set('X-Forwarded-For', newIp()).send({ email: v.email, password: v.password });
    expect(asAdmin.status).toBe(401);
    expect(asAdmin.body.error.message).toBe('Incorrect email or password.');
    await volunteerLogin(a.email, a.password).expect(401);
  });

  it('keeps an admin out of the volunteer area', async () => {
    const a = await createAdmin();
    const agent = request.agent(app);
    await agent.post('/api/admin/auth/login').set('X-Forwarded-For', newIp()).send({ email: a.email, password: a.password }).expect(200);
    await agent.get('/api/volunteer/auth/me').expect(403);
  });

  it('tells a pending or rejected volunteer why they cannot sign in, without setting a cookie', async () => {
    const pending = await createVolunteer('pending', 'pending@example.com');
    const p = await volunteerLogin(pending.email, pending.password).expect(403);
    expect(p.body.error.code).toBe('ACCOUNT_PENDING');
    expect(p.headers['set-cookie']).toBeUndefined();

    const rejected = await createVolunteer('rejected', 'rejected@example.com');
    const r = await volunteerLogin(rejected.email, rejected.password).expect(403);
    expect(r.body.error.code).toBe('ACCOUNT_REJECTED');
  });

  it('does not reveal a pending account to someone with the wrong password', async () => {
    const pending = await createVolunteer('pending');
    const res = await volunteerLogin(pending.email, 'wrong-wrong-wrong').expect(401);
    expect(res.body.error.message).toBe('Incorrect email or password.');
  });

  it('blocks a volunteer at once when the admin changes their status', async () => {
    const v = await createVolunteer('approved');
    const agent = request.agent(app);
    await volunteerLogin(v.email, v.password, agent).expect(200);
    await pool.query(`UPDATE users SET status = 'rejected' WHERE id = $1`, [v.id]);
    // The old cookie is still valid, but the role check reads the database every time.
    await agent.get('/api/volunteer/auth/me').expect(403);
  });

  it('lets a volunteer change their own password', async () => {
    const v = await createVolunteer('approved');
    const agent = request.agent(app);
    await volunteerLogin(v.email, v.password, agent).expect(200);
    await agent.post('/api/volunteer/auth/change-password').send({ currentPassword: v.password, newPassword: 'a-new-long-password' }).expect(200);
    await agent.post('/api/volunteer/auth/logout').expect(200);
    await agent.get('/api/volunteer/auth/me').expect(401);
    await volunteerLogin(v.email, 'a-new-long-password').expect(200);
  });
});
