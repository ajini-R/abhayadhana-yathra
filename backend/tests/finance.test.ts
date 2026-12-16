import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { csvCell } from '../src/modules/finance/finance.reports.js';
import { budgetStatus, weeklyNeed } from '../src/modules/finance/finance.routes.js';
import { app, createVolunteer, loggedInAgent, newIp, pool, request, resetDb } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

let RECEIPT: Buffer;
beforeAll(async () => {
  RECEIPT = await sharp({ create: { width: 2400, height: 3200, channels: 3, background: '#ffffff' } }).jpeg().toBuffer();
});

type Agent = Awaited<ReturnType<typeof loggedInAgent>>['agent'];

/** An approved volunteer, signed in. With treasurer = true the admin makes them the Treasurer. */
async function volunteerAgent(admin: Agent, treasurer: boolean, email = 'treasurer@example.com') {
  const v = await createVolunteer('approved', email);
  await pool.query(`INSERT INTO volunteer_profiles (user_id, phone, city, motivation) VALUES ($1, '0771234567', 'Kandy', 'I would like to help.')`, [v.id]);
  if (treasurer) await admin.patch(`/api/admin/volunteers/${v.id}/position`).send({ position: 'treasurer' }).expect(200);
  const agent = request.agent(app);
  await agent.post('/api/volunteer/auth/login').set('X-Forwarded-For', newIp()).send({ email: v.email, password: v.password }).expect(200);
  return { id: v.id, agent };
}

async function categoryId(name: string) {
  const { rows } = await pool.query('SELECT id FROM expense_categories WHERE name = $1', [name]);
  return rows[0].id as number;
}

async function project(admin: Agent, over: Record<string, unknown> = {}) {
  const r = await admin.post('/api/admin/projects').send({ title: { en: '[SAMPLE] Street dog feeding' }, status: 'published', ...over }).expect(201);
  return r.body.data as { id: number; slug: string };
}

const spend = (a: Agent, body: Record<string, unknown>) =>
  a.post('/api/finance/expenses').send({ description: '[SAMPLE] Dog food', method: 'cash', ...body });

describe('who may use the finance area', () => {
  it('visitors get 401, ordinary volunteers 403, the admin and the Treasurer get in', async () => {
    await request(app).get('/api/finance/summary').expect(401);
    const { agent: admin } = await loggedInAgent();
    const plain = await volunteerAgent(admin, false, 'helper@example.com');
    await plain.agent.get('/api/finance/summary').expect(403);
    const t = await volunteerAgent(admin, true);
    expect((await t.agent.get('/api/finance/me').expect(200)).body.data.role).toBe('treasurer');
    expect((await admin.get('/api/finance/me').expect(200)).body.data.role).toBe('admin');
  });

  it('a Treasurer who loses the position loses access at once', async () => {
    const { agent: admin } = await loggedInAgent();
    const t = await volunteerAgent(admin, true);
    await t.agent.get('/api/finance/expenses').expect(200);
    await admin.patch(`/api/admin/volunteers/${t.id}/position`).send({ position: 'member' }).expect(200);
    await t.agent.get('/api/finance/expenses').expect(403);
  });

  it('the Treasurer records expenses and donations, but cannot change budgets, categories or the opening balance', async () => {
    const { agent: admin } = await loggedInAgent();
    const p = await project(admin);
    const t = await volunteerAgent(admin, true);
    const e = await spend(t.agent, { amount: '1500', spentOn: '2026-12-01', categoryId: await categoryId('Food') }).expect(201);
    expect(e.body.data.recordedBy).toBe('Test Volunteer');
    await t.agent.post('/api/finance/donations').send({ amount: '2000', donatedOn: '2026-12-01' }).expect(201);
    await t.agent.post('/api/finance/income').send({ amount: '300', receivedOn: '2026-12-01', source: '[SAMPLE] Book sale' }).expect(201);

    await t.agent.put(`/api/finance/projects/${p.id}/budget`).send({ goal: '1000', items: [] }).expect(403);
    await t.agent.post('/api/finance/categories').send({ name: 'Fuel' }).expect(403);
    await t.agent.post('/api/finance/income').send({ kind: 'opening_balance', amount: '100', receivedOn: '2026-01-01', source: 'Cash in hand' }).expect(400);
    // Donor names only: the admin's donor pages (with phone numbers) stay closed.
    await t.agent.get('/api/admin/donors').expect(403);
    await admin.post('/api/admin/donors').send({ name: '[SAMPLE] Nimal', phone: '0770000000' }).expect(201);
    const names = await t.agent.get('/api/finance/options/donors').expect(200);
    expect(names.body.data[0]).toEqual({ id: expect.any(Number), name: '[SAMPLE] Nimal', publicName: null });
  });
});

describe('categories', () => {
  it('can be added and renamed by the admin; names are unique ignoring case', async () => {
    const { agent } = await loggedInAgent();
    const r = await agent.post('/api/finance/categories').send({ name: 'Fuel' }).expect(201);
    await agent.post('/api/finance/categories').send({ name: ' food ' }).expect(409);
    await agent.patch(`/api/finance/categories/${r.body.data.id}`).send({ name: 'Fuel and oil' }).expect(200);
    const all = await agent.get('/api/finance/categories').expect(200);
    expect(all.body.data.map((c: { name: string }) => c.name)).toContain('Fuel and oil');
  });

  it('a hidden category keeps its old expenses but cannot get new ones', async () => {
    const { agent } = await loggedInAgent();
    const food = await categoryId('Food');
    await spend(agent, { amount: '100', spentOn: '2026-12-01', categoryId: food }).expect(201);
    await agent.patch(`/api/finance/categories/${food}`).send({ isActive: false }).expect(200);
    await spend(agent, { amount: '100', spentOn: '2026-12-01', categoryId: food }).expect(400);
    expect((await agent.get('/api/finance/expenses').expect(200)).body.meta.total).toBe(1);
  });
});

describe('expenses', () => {
  it('filters, adds up, soft-deletes and restores', async () => {
    const { agent } = await loggedInAgent();
    const p = await project(agent);
    const food = await categoryId('Food');
    const transport = await categoryId('Transport');
    await spend(agent, { amount: '0.10', spentOn: '2026-11-01', categoryId: food, projectId: p.id }).expect(201);
    await spend(agent, { amount: '0.20', spentOn: '2026-11-02', categoryId: food }).expect(201);
    const bus = await spend(agent, { amount: '1,000', spentOn: '2026-12-01', categoryId: transport, paidTo: '[SAMPLE] Bus' }).expect(201);

    expect((await agent.get(`/api/finance/expenses?category=${food}`).expect(200)).body.meta.totalAmount).toBe('0.30');
    expect((await agent.get('/api/finance/expenses?project=general').expect(200)).body.meta.totalAmount).toBe('1000.20');
    expect((await agent.get('/api/finance/expenses?from=2026-12-01&to=2026-12-31').expect(200)).body.meta.total).toBe(1);

    await agent.delete(`/api/finance/expenses/${bus.body.data.id}`).expect(200);
    expect((await agent.get('/api/finance/expenses').expect(200)).body.meta.totalAmount).toBe('0.30');
    await agent.post(`/api/finance/expenses/${bus.body.data.id}/restore`).expect(200);
    expect((await agent.get('/api/finance/expenses').expect(200)).body.meta.totalAmount).toBe('1000.30');
  });

  it('refuses wrong input', async () => {
    const { agent } = await loggedInAgent();
    const food = await categoryId('Food');
    await spend(agent, { amount: '-5', spentOn: '2026-12-01', categoryId: food }).expect(400);
    await spend(agent, { amount: '5', spentOn: '2999-01-01', categoryId: food }).expect(400);
    await spend(agent, { amount: '5', spentOn: '2026-12-01', categoryId: 9999 }).expect(400);
    await spend(agent, { amount: '5', spentOn: '2026-12-01', categoryId: food, description: '' }).expect(400);
  });

  it('keeps receipts private, readable (1600px) and counts expenses without one', async () => {
    const { agent } = await loggedInAgent();
    const food = await categoryId('Food');
    const e = await spend(agent, { amount: '500', spentOn: '2026-12-01', categoryId: food }).expect(201);
    const id = e.body.data.id as number;
    expect((await agent.get('/api/finance/expenses?receipt=missing').expect(200)).body.meta.total).toBe(1);
    const up = await agent.post(`/api/finance/expenses/${id}/receipt`).attach('receipt', RECEIPT, { filename: 'r.jpg', contentType: 'image/jpeg' }).expect(200);
    expect(up.body.data.hasReceipt).toBe(true);
    const img = await agent.get(`/api/finance/expenses/${id}/receipt`).buffer(true).parse((res, cb) => {
      const parts: Buffer[] = [];
      res.on('data', (c: Buffer) => parts.push(c));
      res.on('end', () => cb(null, Buffer.concat(parts)));
    }).expect(200);
    expect((await sharp(img.body as Buffer).metadata()).height).toBe(1600);
    await request(app).get(`/api/finance/expenses/${id}/receipt`).expect(401);
    expect((await agent.get('/api/finance/summary').expect(200)).body.data.missingReceipts).toBe(0);
  });
});

describe('other income and the opening balance', () => {
  it('allows one opening balance, for the general fund only', async () => {
    const { agent } = await loggedInAgent();
    const p = await project(agent);
    const body = { kind: 'opening_balance', amount: '10000', receivedOn: '2026-01-01', source: 'Cash in hand when we started' };
    await agent.post('/api/finance/income').send({ ...body, projectId: p.id }).expect(400);
    const ob = await agent.post('/api/finance/income').send(body).expect(201);
    await agent.post('/api/finance/income').send(body).expect(409);
    const list = await agent.get('/api/finance/income').expect(200);
    expect(list.body.meta.openingBalance.amount).toBe('10000.00');
    // After deleting it, a new one may be added.
    await agent.delete(`/api/finance/income/${ob.body.data.id}`).expect(200);
    await agent.post('/api/finance/income').send(body).expect(201);
    // and the deleted one cannot be brought back while another is active.
    await agent.post(`/api/finance/income/${ob.body.data.id}/restore`).expect(409);
  });
});

describe('overview numbers match a calculation by hand', () => {
  it('income, expenses, balance, months and categories', async () => {
    const { agent } = await loggedInAgent();
    const food = await categoryId('Food');
    const transport = await categoryId('Transport');
    await agent.post('/api/finance/income').send({ kind: 'opening_balance', amount: '10000', receivedOn: '2026-01-01', source: 'Cash in hand' }).expect(201);
    await agent.post('/api/finance/donations').send({ amount: '5000', donatedOn: '2026-02-10' }).expect(201);
    await agent.post('/api/finance/donations').send({ amount: '2500.50', donatedOn: '2026-03-05' }).expect(201);
    await agent.post('/api/finance/income').send({ amount: '1000', receivedOn: '2026-03-20', source: '[SAMPLE] Book sale' }).expect(201);
    await spend(agent, { amount: '3000.25', spentOn: '2026-02-15', categoryId: food }).expect(201);
    await spend(agent, { amount: '1200', spentOn: '2026-03-25', categoryId: transport }).expect(201);
    // A deleted record must never be counted.
    const wrong = await spend(agent, { amount: '99999', spentOn: '2026-03-26', categoryId: food }).expect(201);
    await agent.delete(`/api/finance/expenses/${wrong.body.data.id}`).expect(200);

    const s = (await agent.get('/api/finance/summary?from=2026-01-01&to=2026-03-31').expect(200)).body.data;
    // By hand: income = 5000 + 2500.50 + 1000 = 8500.50; expenses = 3000.25 + 1200 = 4200.25
    expect(s.income).toEqual({ donations: '7500.50', other: '1000.00', total: '8500.50' });
    expect(s.expenses).toBe('4200.25');
    expect(s.net).toBe('4300.25');
    // Balance = opening 10000 + 8500.50 − 4200.25 = 14300.25
    expect(s.balanceAtEnd).toBe('14300.25');
    expect(s.openingBalance).toEqual({ amount: '10000.00', date: '2026-01-01' });
    expect(s.monthly).toEqual([
      { month: '2026-01', income: '0', expenses: '0' },
      { month: '2026-02', income: '5000.00', expenses: '3000.25' },
      { month: '2026-03', income: '3500.50', expenses: '1200.00' },
    ]);
    expect(s.byCategory).toEqual([
      { categoryId: food, name: 'Food', amount: '3000.25' },
      { categoryId: transport, name: 'Transport', amount: '1200.00' },
    ]);
    // Only February: the opening balance is NOT income, but it IS in the balance.
    const feb = (await agent.get('/api/finance/summary?from=2026-02-01&to=2026-02-28').expect(200)).body.data;
    expect(feb.income.total).toBe('5000.00');
    expect(feb.balanceAtEnd).toBe('11999.75'); // 10000 + 5000 − 3000.25
  });

  it('forecast: average spending per day over the last 30 days and how long the money lasts', async () => {
    const { agent } = await loggedInAgent();
    const { todayInSriLanka } = await import('../src/lib/money.js');
    const today = todayInSriLanka();
    await agent.post('/api/finance/income').send({ kind: 'opening_balance', amount: '6600', receivedOn: '2026-01-01', source: 'Cash in hand' }).expect(201);
    await spend(agent, { amount: '600', spentOn: today, categoryId: await categoryId('Food') }).expect(201);
    const s = (await agent.get('/api/finance/summary').expect(200)).body.data;
    // 600 in 30 days = 20 per day. Balance 6600 − 600 = 6000. 6000 / 20 = 300 days.
    expect(s.forecast).toEqual({ last30Days: '600.00', perDay: '20.00', runwayDays: 300 });
    expect(s.balanceNow).toBe('6000.00');
  });
});

describe('project goals and budgets', () => {
  it('budget vs actual, warnings, and goal progress', async () => {
    const { agent } = await loggedInAgent();
    const p = await project(agent);
    const food = await categoryId('Food');
    const transport = await categoryId('Transport');
    const shelter = await categoryId('Shelter');
    await agent.put(`/api/finance/projects/${p.id}/budget`).send({ goal: '100000', items: [{ categoryId: food, amount: '20000' }, { categoryId: transport, amount: '1000' }] }).expect(200);
    await agent.post('/api/finance/donations').send({ amount: '40000', donatedOn: '2026-12-01', projectId: p.id }).expect(201);
    await spend(agent, { amount: '19000', spentOn: '2026-12-01', categoryId: food, projectId: p.id }).expect(201);
    await spend(agent, { amount: '1500', spentOn: '2026-12-01', categoryId: transport, projectId: p.id }).expect(201);
    await spend(agent, { amount: '500', spentOn: '2026-12-01', categoryId: shelter, projectId: p.id }).expect(201);

    const d = (await agent.get(`/api/finance/projects/${p.id}`).expect(200)).body.data;
    expect(d).toMatchObject({ goal: '100000.00', raised: '40000.00', spent: '21000.00', balance: '19000.00', budgetTotal: '21000.00', percentRaised: 40 });
    expect(d.budget.map((b: { categoryName: string; status: string; percentUsed: number | null }) => [b.categoryName, b.status, b.percentUsed])).toEqual([
      ['Food', 'near', 95], ['Transport', 'over', 150], ['Shelter', 'unplanned', null],
    ]);
    const warnings = (await agent.get('/api/finance/summary').expect(200)).body.data.budgetWarnings;
    expect(warnings.map((w: { category: string; status: string }) => `${w.category}:${w.status}`)).toEqual(['Food:near', 'Transport:over']);
    // The goal is private: the public project page never shows it.
    const pub = await request(app).get(`/api/projects/${p.slug}`).expect(200);
    expect(JSON.stringify(pub.body)).not.toContain('100000');
  });

  it('refuses a category twice in one budget, and saves all-or-nothing', async () => {
    const { agent } = await loggedInAgent();
    const p = await project(agent);
    const food = await categoryId('Food');
    await agent.put(`/api/finance/projects/${p.id}/budget`).send({ goal: null, items: [{ categoryId: food, amount: '1' }, { categoryId: food, amount: '2' }] }).expect(400);
    await agent.put(`/api/finance/projects/${p.id}/budget`).send({ goal: '500', items: [{ categoryId: food, amount: '100' }, { categoryId: 9999, amount: '2' }] }).expect(400);
    const d = (await agent.get(`/api/finance/projects/${p.id}`).expect(200)).body.data;
    expect(d.goal).toBeNull(); // the transaction was rolled back
    expect(d.budget).toHaveLength(0);
  });

  it('works out the weekly amount still needed', () => {
    // 60,000 missing, 42 days (6 weeks) left → 10,000 per week.
    expect(weeklyNeed('100000', '40000', '2027-01-25', '2026-12-15')).toEqual({ missing: '60000.00', weeksLeft: 6, perWeek: '10000.00', reached: false });
    expect(weeklyNeed('100', '150', '2027-01-25', '2026-12-15')).toMatchObject({ reached: true });
    expect(weeklyNeed('100', '50', '2026-12-01', '2026-12-15')).toMatchObject({ ended: true });
    expect(weeklyNeed(null, '50', '2026-12-01', '2026-12-15')).toBeNull();
    expect(budgetStatus(100, 89)).toBe('ok');
    expect(budgetStatus(100, 90)).toBe('near');
    expect(budgetStatus(100, 101)).toBe('over');
  });
});

describe('reports', () => {
  it('CSV: one list of money in and out, safe against formulas, with totals', async () => {
    const { agent } = await loggedInAgent();
    await agent.post('/api/finance/donations').send({ amount: '5000', donatedOn: '2026-02-10' }).expect(201);
    await spend(agent, { amount: '1200', spentOn: '2026-02-11', categoryId: await categoryId('Food'), description: '=HYPERLINK("http://bad")' }).expect(201);
    const r = await agent.get('/api/finance/reports/transactions.csv?from=2026-02-01&to=2026-02-28').expect(200);
    expect(r.headers['content-type']).toContain('text/csv');
    expect(r.headers['content-disposition']).toContain('finance-2026-02-01-to-2026-02-28.csv');
    expect(r.text.charCodeAt(0)).toBe(0xfeff);
    expect(r.text).toContain('2026-02-10,Donation,Donation from anonymous,,General fund,Bank,5000.00,');
    expect(r.text).toContain(`"'=HYPERLINK(""http://bad"")"`);
    expect(r.text).toContain(',TOTAL,,,,5000.00,1200.00');
    expect(csvCell('+94 77')).toBe("'+94 77");
    expect(csvCell('plain')).toBe('plain');
  });

  it('PDF: a real PDF file, also with Sinhala and Tamil text', async () => {
    const { agent } = await loggedInAgent();
    await spend(agent, { amount: '100', spentOn: '2026-02-11', categoryId: await categoryId('Food'), description: 'බත් පැකට් / சாப்பாடு' }).expect(201);
    const r = await agent.get('/api/finance/reports/report.pdf?from=2026-02-01&to=2026-02-28').buffer(true).parse((res, cb) => {
      const parts: Buffer[] = [];
      res.on('data', (c: Buffer) => parts.push(c));
      res.on('end', () => cb(null, Buffer.concat(parts)));
    }).expect(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect((r.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('JSON report for the printable page, filtered by project', async () => {
    const { agent } = await loggedInAgent();
    const p = await project(agent);
    await agent.post('/api/finance/donations').send({ amount: '700', donatedOn: '2026-02-10', projectId: p.id }).expect(201);
    await agent.post('/api/finance/donations').send({ amount: '300', donatedOn: '2026-02-10' }).expect(201);
    const r = (await agent.get(`/api/finance/reports/transactions?from=2026-02-01&to=2026-02-28&project=${p.id}`).expect(200)).body.data;
    expect(r).toMatchObject({ projectName: '[SAMPLE] Street dog feeding', totalIn: '700.00', totalOut: '0', net: '700.00' });
    expect(r.rows).toHaveLength(1);
    await agent.get('/api/finance/summary?from=2026-03-01&to=2026-02-01').expect(400);
  });
});
