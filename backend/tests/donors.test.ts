import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { todayInSriLanka } from '../src/modules/donors/donors.routes.js';
import { app, createVolunteer, loggedInAgent, newIp, pool, request, resetDb } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

let PHOTO: Buffer;
beforeAll(async () => {
  PHOTO = await sharp({ create: { width: 800, height: 800, channels: 3, background: '#f4b01e' } }).jpeg().toBuffer();
});

type Agent = Awaited<ReturnType<typeof loggedInAgent>>['agent'];

async function donor(admin: Agent, over: Record<string, unknown> = {}) {
  const r = await admin.post('/api/admin/donors').send({
    name: '[SAMPLE] Nimal Perera', phone: '0771234567', email: 'nimal@example.com', city: 'Kandy', ...over,
  }).expect(201);
  return r.body.data as { id: number };
}

async function project(admin: Agent, status = 'published') {
  const r = await admin.post('/api/admin/projects').send({ title: { en: '[SAMPLE] Street dog feeding' }, status }).expect(201);
  return r.body.data as { id: number; slug: string };
}

const give = (admin: Agent, body: Record<string, unknown>) =>
  admin.post('/api/admin/donations').send({ donatedOn: '2026-12-01', method: 'bank_transfer', ...body });

describe('who may use the donor routes', () => {
  it('only the admin: visitors get 401, signed-in volunteers get 403', async () => {
    await request(app).get('/api/admin/donors').expect(401);
    await request(app).post('/api/admin/donations').send({ amount: '100', donatedOn: '2026-12-01' }).expect(401);
    const v = await createVolunteer();
    const agent = request.agent(app);
    await agent.post('/api/volunteer/auth/login').set('X-Forwarded-For', newIp()).send({ email: v.email, password: v.password }).expect(200);
    await agent.get('/api/admin/donors').expect(403);
  });
});

describe('donors are private by default', () => {
  it('a new donor is NOT on the public page', async () => {
    const { agent } = await loggedInAgent();
    const d = await donor(agent);
    await give(agent, { donorId: d.id, amount: '5000' }).expect(201);
    const pub = await request(app).get('/api/donors').expect(200);
    expect(pub.body.data).toHaveLength(0);
  });

  it('with consent shows the name but never phone, email, town, note or the amount', async () => {
    const { agent } = await loggedInAgent();
    const d = await donor(agent, { note: 'prefers WhatsApp', publicMessage: 'For the street dogs' });
    await give(agent, { donorId: d.id, amount: '5000' }).expect(201);
    const r = await agent.patch(`/api/admin/donors/${d.id}`).send({ isPublic: true }).expect(200);
    expect(r.body.data.consentAt).toBeTruthy(); // the date of the "yes" is recorded

    const pub = await request(app).get('/api/donors').expect(200);
    expect(pub.body.data).toHaveLength(1);
    expect(pub.body.data[0]).toMatchObject({ name: '[SAMPLE] Nimal Perera', message: 'For the street dogs', totalGiven: null, photoUrl: null });
    const text = JSON.stringify(pub.body);
    for (const secret of ['0771234567', 'nimal@example.com', 'Kandy', 'WhatsApp', '5000']) expect(text).not.toContain(secret);
  });

  it('a public name hides the real name', async () => {
    const { agent } = await loggedInAgent();
    await donor(agent, { publicName: 'A well-wisher from Kandy', isPublic: true });
    const pub = await request(app).get('/api/donors').expect(200);
    expect(pub.body.data[0].name).toBe('A well-wisher from Kandy');
    expect(JSON.stringify(pub.body)).not.toContain('Nimal');
  });

  it('shows the exact total only with "show amount", and ignores deleted donations', async () => {
    const { agent } = await loggedInAgent();
    const d = await donor(agent, { isPublic: true, showAmount: true });
    await give(agent, { donorId: d.id, amount: '0.10' }).expect(201);
    await give(agent, { donorId: d.id, amount: '0.20' }).expect(201);
    const big = await give(agent, { donorId: d.id, amount: '1,000' }).expect(201);
    await agent.delete(`/api/admin/donations/${big.body.data.id}`).expect(200);
    const pub = await request(app).get('/api/donors').expect(200);
    // Exact decimal maths: 0.10 + 0.20 is 0.30, not 0.30000000000000004.
    expect(pub.body.data[0].totalGiven).toBe('0.30');
  });

  it('"show amount" and "show photo" switch off when the donor is not public', async () => {
    const { agent } = await loggedInAgent();
    const d = await donor(agent, { isPublic: false, showAmount: true });
    const r = await agent.get(`/api/admin/donors/${d.id}`).expect(200);
    expect(r.body.data).toMatchObject({ isPublic: false, showAmount: false });
    // The database refuses it too, even if the API had a bug.
    await expect(pool.query('UPDATE donors SET show_amount = TRUE WHERE id = $1', [d.id])).rejects.toThrow(/donors_amount_needs_public/);
  });

  it('lists the published projects a donor supported, but not drafts', async () => {
    const { agent } = await loggedInAgent();
    const pub = await project(agent, 'published');
    const draft = await project(agent, 'draft');
    const d = await donor(agent, { isPublic: true });
    await give(agent, { donorId: d.id, projectId: pub.id, amount: '100' }).expect(201);
    await give(agent, { donorId: d.id, projectId: draft.id, amount: '100' }).expect(201);
    const r = await request(app).get('/api/donors').expect(200);
    expect(r.body.data[0].projects).toEqual([{ slug: pub.slug, title: '[SAMPLE] Street dog feeding' }]);
  });
});

describe('donor photos', () => {
  it('are private until the donor is public AND allowed the photo', async () => {
    const { agent } = await loggedInAgent();
    const d = await donor(agent, { isPublic: true });
    // Cannot allow a photo that does not exist.
    await agent.patch(`/api/admin/donors/${d.id}`).send({ showPhoto: true }).expect(400);
    await agent.post(`/api/admin/donors/${d.id}/photo`).attach('photo', PHOTO, { filename: 'd.jpg', contentType: 'image/jpeg' }).expect(200);
    await agent.get(`/api/admin/donors/${d.id}/photo`).expect(200);
    await request(app).get(`/api/donor-photos/${d.id}`).expect(404);

    await agent.patch(`/api/admin/donors/${d.id}`).send({ showPhoto: true }).expect(200);
    const ok = await request(app).get(`/api/donor-photos/${d.id}`).expect(200);
    expect(ok.headers['content-type']).toContain('image/webp');
    const list = await request(app).get('/api/donors').expect(200);
    expect(list.body.data[0].photoUrl).toBe(`/api/donor-photos/${d.id}`);

    // Removing the photo also switches "show photo" off.
    const r = await agent.delete(`/api/admin/donors/${d.id}/photo`).expect(200);
    expect(r.body.data).toMatchObject({ hasPhoto: false, showPhoto: false });
    await request(app).get(`/api/donor-photos/${d.id}`).expect(404);
  });

  it('refuses a file that is not a photo', async () => {
    const { agent } = await loggedInAgent();
    const d = await donor(agent);
    await agent.post(`/api/admin/donors/${d.id}/photo`).attach('photo', Buffer.from('<svg onload="x">'), { filename: 'x.jpg', contentType: 'image/jpeg' }).expect(400);
  });
});

describe('recording donations', () => {
  it('records anonymous and general-fund donations and adds them up exactly', async () => {
    const { agent, admin } = await loggedInAgent();
    const p = await project(agent);
    const r = await give(agent, { amount: '2500.50', method: 'cash' }).expect(201);
    expect(r.body.data).toMatchObject({ amount: '2500.50', donorId: null, projectId: null, recordedById: admin.id, method: 'cash' });
    await give(agent, { amount: 1000, projectId: p.id }).expect(201);

    const all = await agent.get('/api/admin/donations').expect(200);
    expect(all.body.meta).toMatchObject({ total: 2, totalAmount: '3500.50' });
    const general = await agent.get('/api/admin/donations?project=general').expect(200);
    expect(general.body.meta.totalAmount).toBe('2500.50');
    const forProject = await agent.get(`/api/admin/donations?project=${p.id}`).expect(200);
    expect(forProject.body.meta.totalAmount).toBe('1000.00');
    const anon = await agent.get('/api/admin/donations?donor=anonymous&from=2026-12-01&to=2026-12-01').expect(200);
    expect(anon.body.meta.total).toBe(2);
  });

  it('refuses wrong amounts, future dates and unknown donors or projects', async () => {
    const { agent } = await loggedInAgent();
    for (const amount of ['0', '-5', 'abc', '12.345', '']) {
      const r = await give(agent, { amount }).expect(400);
      expect(r.body.error.fields.amount).toBeTruthy();
    }
    const [y, m, d] = todayInSriLanka().split('-').map(Number);
    const tomorrow = new Date(Date.UTC(y!, m! - 1, d! + 1)).toISOString().slice(0, 10);
    await give(agent, { amount: '100', donatedOn: tomorrow }).expect(400);
    await give(agent, { amount: '100', donatedOn: todayInSriLanka() }).expect(201);
    await give(agent, { amount: '100', donorId: 999 }).expect(400);
    await give(agent, { amount: '100', projectId: 999 }).expect(400);
  });

  it('delete only hides a donation (soft delete), and it can be restored; the audit log keeps the amounts', async () => {
    const { agent } = await loggedInAgent();
    const r = await give(agent, { amount: '700' }).expect(201);
    const id = r.body.data.id as number;
    await agent.patch(`/api/admin/donations/${id}`).send({ amount: '750' }).expect(200);
    await agent.delete(`/api/admin/donations/${id}`).expect(200);
    expect((await agent.get('/api/admin/donations').expect(200)).body.meta.total).toBe(0);
    const { rows } = await pool.query('SELECT amount::text, deleted_at FROM donations WHERE id = $1', [id]);
    expect(rows[0]).toMatchObject({ amount: '750.00' });
    expect(rows[0].deleted_at).toBeTruthy();
    expect((await agent.get('/api/admin/donations?deleted=yes').expect(200)).body.meta.total).toBe(1);

    await agent.post(`/api/admin/donations/${id}/restore`).expect(200);
    expect((await agent.get('/api/admin/donations').expect(200)).body.meta.totalAmount).toBe('750.00');
    const log = await pool.query(`SELECT action, meta FROM audit_logs WHERE entity_type = 'donation' ORDER BY id`);
    expect(log.rows.map((x) => x.action)).toEqual(['donation.recorded', 'donation.updated', 'donation.deleted', 'donation.restored']);
    expect(log.rows[1].meta).toMatchObject({ oldAmount: '700.00', newAmount: '750' });
  });

  it('deleting a donor (privacy request) keeps their donations, now anonymous', async () => {
    const { agent } = await loggedInAgent();
    const d = await donor(agent, { isPublic: true });
    await give(agent, { donorId: d.id, amount: '300' }).expect(201);
    await agent.delete(`/api/admin/donors/${d.id}`).expect(200);
    await agent.get(`/api/admin/donors/${d.id}`).expect(404);
    const all = await agent.get('/api/admin/donations').expect(200);
    expect(all.body.data[0]).toMatchObject({ donorId: null, amount: '300.00' });
    expect((await request(app).get('/api/donors').expect(200)).body.data).toHaveLength(0);
  });

  it('shows a donor with their total, count and donations to the admin', async () => {
    const { agent } = await loggedInAgent();
    const d = await donor(agent);
    await give(agent, { donorId: d.id, amount: '100', donatedOn: '2026-11-01' }).expect(201);
    await give(agent, { donorId: d.id, amount: '250.25', donatedOn: '2026-12-01' }).expect(201);
    const one = await agent.get(`/api/admin/donors/${d.id}`).expect(200);
    expect(one.body.data).toMatchObject({ totalGiven: '350.25', donationCount: 2, lastDonationOn: '2026-12-01', phone: '0771234567' });
    expect(one.body.data.donations).toHaveLength(2);
    const search = await agent.get('/api/admin/donors?q=nimal').expect(200);
    expect(search.body.data).toHaveLength(1);
    const options = await agent.get('/api/admin/donors/options').expect(200);
    expect(options.body.data[0]).toMatchObject({ id: d.id, name: '[SAMPLE] Nimal Perera' });
  });
});
