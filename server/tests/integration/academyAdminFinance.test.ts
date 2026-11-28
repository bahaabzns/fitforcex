import jwt from 'jsonwebtoken';
import { createId } from '@paralleldrive/cuid2';
import { request, createTestUser } from '../helpers/testServer';
import { testPrisma } from '../helpers/testDb';

const TAG = `aaf-${createId().slice(0, 6)}`;

function adminCookie(): string {
    const token = jwt.sign({ isAdmin: true, adminId: 'test-admin' }, process.env.ADMIN_JWT_SECRET!, { expiresIn: '1h' });
    return `admin_token=${token}`;
}

const asAdmin = {
    get:    (url: string) => request.get(url).set('Cookie', adminCookie()),
    post:   (url: string, body?: object) => request.post(url).set('Cookie', adminCookie()).send(body ?? {}),
    put:    (url: string, body: object) => request.put(url).set('Cookie', adminCookie()).send(body),
    delete: (url: string) => request.delete(url).set('Cookie', adminCookie()),
};

async function makeAcademy(overrides: Record<string, unknown> = {}) {
    return testPrisma.organizations.create({
        data: { id: createId(), slug: `acad-${createId().slice(0, 8)}`, name: 'Finance Academy', commission_percent: 10, ...overrides },
    });
}

async function makeVariation() {
    const planId = createId();
    const plan = await testPrisma.plans.create({ data: { id: planId, name: `${TAG}-${planId}`, display_name: 'Finance Plan' } });
    return testPrisma.plan_variations.create({
        data: { id: createId(), plan_id: plan.id, max_clients: 10, price_monthly: 100, currency: 'EGP', sort_order: Math.floor(Math.random() * 1e6) },
    });
}

/** An entry written straight to the table, so tests control the paid_at instant and amounts exactly. */
async function addEntry(organizationId: string, opts: {
    paidAt: string; base?: number; rate?: number; currency?: string; voided?: boolean; workspaceId?: string | null;
}) {
    const base = opts.base ?? 100;
    const rate = opts.rate ?? 10;
    return testPrisma.organization_commission_entries.create({
        data: {
            id: createId(), organization_id: organizationId, workspace_id: opts.workspaceId ?? null,
            base_amount: base, currency: opts.currency ?? 'EGP', rate_percent: rate,
            commission_amount: Math.round(base * rate) / 100,
            paid_at: new Date(opts.paidAt), voided_at: opts.voided ? new Date() : null,
        },
    });
}

describe('Academy admin: plans, commission settings and statements', () => {
    jest.setTimeout(30000);

    afterAll(async () => {
        await testPrisma.plans.deleteMany({ where: { name: { startsWith: TAG } } });
    });

    test('every endpoint requires an admin (401 without one)', async () => {
        const academy = await makeAcademy();
        expect((await request.put(`/api/admin/academies/${academy.id}/variations`).send({ variationIds: [] })).status).toBe(401);
        expect((await request.get(`/api/admin/academies/${academy.id}/statements`)).status).toBe(401);
        expect((await request.get(`/api/admin/academies/${academy.id}/statements/2026-11`)).status).toBe(401);
        expect((await request.post(`/api/admin/academies/${academy.id}/payouts`).send({})).status).toBe(401);
        expect((await request.delete(`/api/admin/academies/${academy.id}/payouts/x`)).status).toBe(401);
    });

    describe('settings — plans mode and commission', () => {
        test('a new academy defaults to public plans, no commission, lifetime', async () => {
            const res = await asAdmin.post('/api/admin/academies', { slug: `new-${createId().slice(0, 8)}`, name: 'Fresh Academy' });

            expect(res.status).toBe(201);
            expect(res.body).toMatchObject({ plansMode: 'public', commissionPercent: 0, commissionMonths: null });
        });

        test('settings can be given at creation and edited at any time; empty months means lifetime again', async () => {
            const created = await asAdmin.post('/api/admin/academies', {
                slug: `set-${createId().slice(0, 8)}`, name: 'Set Academy',
                plans_mode: 'custom', commission_percent: 15, commission_months: 6,
            });
            expect(created.body).toMatchObject({ plansMode: 'custom', commissionPercent: 15, commissionMonths: 6 });

            const edited = await asAdmin.put(`/api/admin/academies/${created.body.id}`, { commission_percent: 12.5, commission_months: null, plans_mode: 'public' });
            expect(edited.status).toBe(200);
            expect(edited.body).toMatchObject({ plansMode: 'public', commissionPercent: 12.5, commissionMonths: null });
        });

        test.each([
            ['a negative rate', { commission_percent: -1 }],
            ['a rate above 100', { commission_percent: 101 }],
            ['a rate with three decimals', { commission_percent: 12.345 }],
            ['zero months', { commission_months: 0 }],
            ['fractional months', { commission_months: 1.5 }],
            ['an unknown plans mode', { plans_mode: 'weird' }],
            ['a rate given as text', { commission_percent: '10' }],
        ])('rejects %s (400) and changes nothing', async (_label, body) => {
            const academy = await makeAcademy({ commission_percent: 10 });

            const res = await asAdmin.put(`/api/admin/academies/${academy.id}`, body);

            expect(res.status).toBe(400);
            expect(Number((await testPrisma.organizations.findUnique({ where: { id: academy.id } }))!.commission_percent)).toBe(10);
        });
    });

    describe('plan assignment — PUT /academies/:id/variations', () => {
        test('replaces the assigned set, de-duplicates, and the academy view lists it', async () => {
            const academy = await makeAcademy();
            const [a, b, c] = [await makeVariation(), await makeVariation(), await makeVariation()];

            const first = await asAdmin.put(`/api/admin/academies/${academy.id}/variations`, { variationIds: [a.id, b.id, b.id] });
            expect(first.status).toBe(200);
            expect([...first.body.variationIds].sort()).toEqual([a.id, b.id].sort());

            const second = await asAdmin.put(`/api/admin/academies/${academy.id}/variations`, { variationIds: [c.id] });
            expect(second.body.variationIds).toEqual([c.id]);

            const cleared = await asAdmin.put(`/api/admin/academies/${academy.id}/variations`, { variationIds: [] });
            expect(cleared.body.variationIds).toEqual([]);
        });

        test('rejects unknown variation ids (400) and unknown academies (404) without changing the set', async () => {
            const academy = await makeAcademy();
            const kept = await makeVariation();
            await asAdmin.put(`/api/admin/academies/${academy.id}/variations`, { variationIds: [kept.id] });

            const bad = await asAdmin.put(`/api/admin/academies/${academy.id}/variations`, { variationIds: [kept.id, 'does-not-exist'] });
            expect(bad.status).toBe(400);
            expect((await asAdmin.get(`/api/admin/academies/${academy.id}`)).body.variationIds).toEqual([kept.id]);

            expect((await asAdmin.put('/api/admin/academies/no-such-academy/variations', { variationIds: [] })).status).toBe(404);
            expect((await asAdmin.put(`/api/admin/academies/${academy.id}/variations`, { variationIds: 'nope' })).status).toBe(400);
        });

        test('one academy’s assignment does not change another’s', async () => {
            const [one, two] = [await makeAcademy(), await makeAcademy()];
            const variation = await makeVariation();
            await asAdmin.put(`/api/admin/academies/${one.id}/variations`, { variationIds: [variation.id] });

            expect((await asAdmin.get(`/api/admin/academies/${two.id}`)).body.variationIds).toEqual([]);
        });
    });

    describe('statements — GET /academies/:id/statements/:month', () => {
        test('totals per currency exclude voided entries, which are still listed and flagged', async () => {
            const academy = await makeAcademy();
            await addEntry(academy.id, { paidAt: '2026-11-10T10:00:00Z', base: 500, rate: 10 });               // 50
            await addEntry(academy.id, { paidAt: '2026-11-12T10:00:00Z', base: 200, rate: 10 });               // 20
            await addEntry(academy.id, { paidAt: '2026-11-13T10:00:00Z', base: 999, rate: 10, voided: true }); // ignored in totals
            await addEntry(academy.id, { paidAt: '2026-11-14T10:00:00Z', base: 100, rate: 20, currency: 'USD' }); // 20 USD

            const res = await asAdmin.get(`/api/admin/academies/${academy.id}/statements/2026-11`);

            expect(res.status).toBe(200);
            const egp = res.body.statements.find((s: { currency: string }) => s.currency === 'EGP');
            const usd = res.body.statements.find((s: { currency: string }) => s.currency === 'USD');
            expect(egp).toMatchObject({ payments: 2, baseTotal: '700.00', commissionTotal: '70.00', paidOut: '0.00', outstanding: '70.00' });
            expect(usd).toMatchObject({ payments: 1, baseTotal: '100.00', commissionTotal: '20.00', outstanding: '20.00' });
            expect(res.body.entries).toHaveLength(4);
            expect(res.body.entries.filter((e: { voided_at: unknown }) => e.voided_at).length).toBe(1);
        });

        test('a month is a calendar month in Cairo time, not UTC', async () => {
            const academy = await makeAcademy();
            await addEntry(academy.id, { paidAt: '2026-10-31T21:30:00Z', base: 100 }); // 23:30 on 31 Oct in Cairo → October
            await addEntry(academy.id, { paidAt: '2026-10-31T22:30:00Z', base: 200 }); // 00:30 on 1 Nov in Cairo  → November

            const october  = await asAdmin.get(`/api/admin/academies/${academy.id}/statements/2026-10`);
            const november = await asAdmin.get(`/api/admin/academies/${academy.id}/statements/2026-11`);

            expect(october.body.statements[0]).toMatchObject({ payments: 1, baseTotal: '100.00' });
            expect(november.body.statements[0]).toMatchObject({ payments: 1, baseTotal: '200.00' });
        });

        test('shows the workspace each entry came from, and never another academy’s entries', async () => {
            const [mine, other] = [await makeAcademy(), await makeAcademy()];
            const owner = await createTestUser();
            const workspace = await testPrisma.workspaces.create({
                data: { id: createId(), name: 'Sara Studio', slug: `w-${createId()}`, owner_id: owner.id, organization_id: mine.id, attributed_at: new Date() },
            });
            await addEntry(mine.id, { paidAt: '2026-11-10T10:00:00Z', workspaceId: workspace.id, base: 100 });
            await addEntry(other.id, { paidAt: '2026-11-10T10:00:00Z', base: 777 });

            const res = await asAdmin.get(`/api/admin/academies/${mine.id}/statements/2026-11`);

            expect(res.body.entries).toHaveLength(1);
            expect(res.body.entries[0]).toMatchObject({ workspace_name: 'Sara Studio', workspace_slug: workspace.slug });
            expect(res.body.statements[0].baseTotal).toBe('100.00');
        });

        test('an empty month returns empty totals, a bad month is 400, an unknown academy is 404', async () => {
            const academy = await makeAcademy();

            const empty = await asAdmin.get(`/api/admin/academies/${academy.id}/statements/2026-01`);
            expect(empty.status).toBe(200);
            expect(empty.body).toMatchObject({ statements: [], entries: [], payouts: [] });
            expect((await asAdmin.get(`/api/admin/academies/${academy.id}/statements/2026-13`)).status).toBe(400);
            expect((await asAdmin.get(`/api/admin/academies/${academy.id}/statements/last-month`)).status).toBe(400);
            expect((await asAdmin.get('/api/admin/academies/no-such-academy/statements/2026-11')).status).toBe(404);
        });
    });

    describe('payouts', () => {
        test('a payout reduces what is outstanding for its month and currency only', async () => {
            const academy = await makeAcademy();
            await addEntry(academy.id, { paidAt: '2026-11-10T10:00:00Z', base: 1000, rate: 10 }); // 100 EGP
            await addEntry(academy.id, { paidAt: '2026-12-10T10:00:00Z', base: 1000, rate: 10 }); // 100 EGP, next month

            const created = await asAdmin.post(`/api/admin/academies/${academy.id}/payouts`, {
                month: '2026-11', currency: 'egp', amount: 60, reference: 'InstaPay #123', notes: 'part one',
            });
            expect(created.status).toBe(201);

            const november = (await asAdmin.get(`/api/admin/academies/${academy.id}/statements/2026-11`)).body;
            expect(november.statements[0]).toMatchObject({ currency: 'EGP', commissionTotal: '100.00', paidOut: '60.00', outstanding: '40.00' });
            expect(november.payouts).toHaveLength(1);
            expect(november.payouts[0]).toMatchObject({ reference: 'InstaPay #123', currency: 'EGP' });

            const december = (await asAdmin.get(`/api/admin/academies/${academy.id}/statements/2026-12`)).body;
            expect(december.statements[0]).toMatchObject({ paidOut: '0.00', outstanding: '100.00' });
        });

        test('paying more than was earned shows a negative balance instead of hiding it', async () => {
            const academy = await makeAcademy();
            await addEntry(academy.id, { paidAt: '2026-11-10T10:00:00Z', base: 100, rate: 10 }); // 10 EGP
            await asAdmin.post(`/api/admin/academies/${academy.id}/payouts`, { month: '2026-11', currency: 'EGP', amount: 25 });

            const { statements } = (await asAdmin.get(`/api/admin/academies/${academy.id}/statements/2026-11`)).body;

            expect(statements[0].outstanding).toBe('-15.00');
        });

        test.each([
            ['a zero amount', { month: '2026-11', currency: 'EGP', amount: 0 }],
            ['a negative amount', { month: '2026-11', currency: 'EGP', amount: -5 }],
            ['three decimals', { month: '2026-11', currency: 'EGP', amount: 1.005 }],
            ['a bad month', { month: '2026-1', currency: 'EGP', amount: 5 }],
            ['no currency', { month: '2026-11', amount: 5 }],
            ['an amount as text', { month: '2026-11', currency: 'EGP', amount: '5' }],
        ])('rejects %s (400)', async (_label, body) => {
            const academy = await makeAcademy();

            expect((await asAdmin.post(`/api/admin/academies/${academy.id}/payouts`, body)).status).toBe(400);
            expect(await testPrisma.organization_payouts.count({ where: { organization_id: academy.id } })).toBe(0);
        });

        test('a payout can be undone, but only through its own academy', async () => {
            const [mine, other] = [await makeAcademy(), await makeAcademy()];
            const { body } = await asAdmin.post(`/api/admin/academies/${mine.id}/payouts`, { month: '2026-11', currency: 'EGP', amount: 10 });

            expect((await asAdmin.delete(`/api/admin/academies/${other.id}/payouts/${body.id}`)).status).toBe(404);
            expect(await testPrisma.organization_payouts.count({ where: { id: body.id } })).toBe(1);

            expect((await asAdmin.delete(`/api/admin/academies/${mine.id}/payouts/${body.id}`)).status).toBe(200);
            expect(await testPrisma.organization_payouts.count({ where: { id: body.id } })).toBe(0);
        });
    });

    describe('overview — GET /academies/:id/statements', () => {
        test('lists months newest first, per currency, with earned / transferred / owed', async () => {
            const academy = await makeAcademy();
            await addEntry(academy.id, { paidAt: '2026-09-10T10:00:00Z', base: 100, rate: 10 });
            await addEntry(academy.id, { paidAt: '2026-11-10T10:00:00Z', base: 400, rate: 10 });
            await addEntry(academy.id, { paidAt: '2026-11-11T10:00:00Z', base: 50, rate: 10, voided: true });
            await asAdmin.post(`/api/admin/academies/${academy.id}/payouts`, { month: '2026-11', currency: 'EGP', amount: 15 });
            await asAdmin.post(`/api/admin/academies/${academy.id}/payouts`, { month: '2026-10', currency: 'EGP', amount: 5 }); // payout with no earnings that month

            const res = await asAdmin.get(`/api/admin/academies/${academy.id}/statements`);

            expect(res.status).toBe(200);
            expect(res.body.currentMonth).toMatch(/^\d{4}-\d{2}$/);
            expect(res.body.months.map((m: { month: string }) => m.month)).toEqual(['2026-11', '2026-10', '2026-09']);
            expect(res.body.months[0]).toMatchObject({ currency: 'EGP', payments: 1, commissionTotal: '40.00', paidOut: '15.00', outstanding: '25.00' });
            expect(res.body.months[1]).toMatchObject({ payments: 0, commissionTotal: '0.00', paidOut: '5.00', outstanding: '-5.00' });
            expect(res.body.months[2]).toMatchObject({ payments: 1, commissionTotal: '10.00', outstanding: '10.00' });
        });
    });
});
