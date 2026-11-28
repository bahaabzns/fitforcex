import jwt from 'jsonwebtoken';
import { createId } from '@paralleldrive/cuid2';
import { request, createTestUser } from '../helpers/testServer';
import { testPrisma } from '../helpers/testDb';
import { applyPayment } from '../../src/modules/billing/billing.controller';

const TAG = `acm-${createId().slice(0, 6)}`;
let sortCounter = 0;

function adminCookie(): string {
    const token = jwt.sign({ isAdmin: true, adminId: 'test-admin' }, process.env.ADMIN_JWT_SECRET!, { expiresIn: '1h' });
    return `admin_token=${token}`;
}

async function makeCatalog() {
    const planId = createId();
    const plan = await testPrisma.plans.create({
        data: { id: planId, name: `${TAG}-${planId}`, display_name: 'Commission Test Plan', duration_days: 30 },
    });
    const variation = await testPrisma.plan_variations.create({
        data: { id: createId(), plan_id: plan.id, max_clients: 30, price_monthly: 499, currency: 'EGP', sort_order: ++sortCounter },
    });
    return { plan, variation };
}

async function makeAcademy(overrides: Record<string, unknown> = {}) {
    return testPrisma.organizations.create({
        data: { id: createId(), slug: `acad-${createId().slice(0, 8)}`, name: 'Commission Academy', commission_percent: 10, ...overrides },
    });
}

/** A workspace (optionally attributed `daysAgo` days back) on an active subscription. */
async function makeWorkspace(plan: { id: string }, opts: { organizationId?: string; attributedDaysAgo?: number } = {}) {
    const owner = await createTestUser();
    const attributedAt = new Date(Date.now() - (opts.attributedDaysAgo ?? 0) * 86400000);
    const workspace = await testPrisma.workspaces.create({
        data: {
            id: createId(), name: 'Student Workspace', slug: `w-${createId()}`, owner_id: owner.id,
            ...(opts.organizationId ? { organization_id: opts.organizationId, attributed_at: attributedAt } : {}),
        },
    });
    await testPrisma.workspace_subscriptions.create({
        data: { id: createId(), workspace_id: workspace.id, plan_id: plan.id, status: 'active', locked_price_monthly: 0, locked_currency: 'EGP' },
    });
    return workspace;
}

async function makePayment(
    workspaceId: string, catalog: { plan: { id: string }; variation: { id: string } },
    overrides: Record<string, unknown> = {},
) {
    return testPrisma.workspace_payments.create({
        data: {
            id: createId(), workspace_id: workspaceId, plan_id: catalog.plan.id, variation_id: catalog.variation.id,
            amount: 499, currency: 'EGP', duration_days: 30, gateway_status: 'pending', ...overrides,
        },
    });
}

const entriesFor = (paymentId: string) => testPrisma.organization_commission_entries.findMany({ where: { payment_id: paymentId } });
const num = (value: { toString(): string } | null | undefined) => Number(value?.toString());

describe('Academy commission', () => {
    jest.setTimeout(30000);

    afterAll(async () => {
        const owned = { plans: { name: { startsWith: TAG } } };
        await testPrisma.workspace_payments.deleteMany({ where: owned });
        await testPrisma.workspace_subscriptions.deleteMany({ where: owned });
        await testPrisma.plans.deleteMany({ where: { name: { startsWith: TAG } } });
        await testPrisma.addons.deleteMany({ where: { key: { startsWith: TAG } } });
    });

    describe('recording — applyPayment', () => {
        test('records an entry for an attributed workspace, with the academy’s rate snapshotted', async () => {
            const catalog = await makeCatalog();
            const academy = await makeAcademy({ commission_percent: 10 });
            const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id });
            const payment = await makePayment(workspace.id, catalog, { amount: 499 });

            expect(await applyPayment(payment.id, workspace.id)).toBe(true);

            const [entry] = await entriesFor(payment.id);
            expect(entry).toMatchObject({ organization_id: academy.id, workspace_id: workspace.id, currency: 'EGP', voided_at: null });
            expect(num(entry.base_amount)).toBe(499);
            expect(num(entry.rate_percent)).toBe(10);
            expect(num(entry.commission_amount)).toBe(49.9);
            expect(entry.paid_at).toBeInstanceOf(Date);
        });

        test('rounds the commission to two decimals', async () => {
            const catalog = await makeCatalog();
            const academy = await makeAcademy({ commission_percent: 12.5 });
            const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id });
            const payment = await makePayment(workspace.id, catalog, { amount: 333.33 });

            await applyPayment(payment.id, workspace.id);

            expect(num((await entriesFor(payment.id))[0].commission_amount)).toBe(41.67);
        });

        test('records nothing for a workspace with no academy', async () => {
            const catalog = await makeCatalog();
            const workspace = await makeWorkspace(catalog.plan);
            const payment = await makePayment(workspace.id, catalog);

            await applyPayment(payment.id, workspace.id);

            expect(await entriesFor(payment.id)).toHaveLength(0);
        });

        test('records nothing when the academy’s rate is 0, or the payment is for 0', async () => {
            const catalog = await makeCatalog();
            const freeAcademy = await makeAcademy({ commission_percent: 0 });
            const paidAcademy = await makeAcademy({ commission_percent: 10 });
            const noRate = await makeWorkspace(catalog.plan, { organizationId: freeAcademy.id });
            const zeroPayment = await makeWorkspace(catalog.plan, { organizationId: paidAcademy.id });
            const noRatePayment = await makePayment(noRate.id, catalog);
            const zeroAmountPayment = await makePayment(zeroPayment.id, catalog, { amount: 0 });

            await applyPayment(noRatePayment.id, noRate.id);
            await applyPayment(zeroAmountPayment.id, zeroPayment.id);

            expect(await entriesFor(noRatePayment.id)).toHaveLength(0);
            expect(await entriesFor(zeroAmountPayment.id)).toHaveLength(0);
        });

        test('uses the amount actually collected: after upgrade credit, in the payment’s currency', async () => {
            const catalog = await makeCatalog();
            const academy = await makeAcademy({ commission_percent: 10 });
            const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id });
            const payment = await makePayment(workspace.id, catalog, { amount: 300, credit_applied: 199, currency: 'USD' });

            await applyPayment(payment.id, workspace.id);

            const [entry] = await entriesFor(payment.id);
            expect(num(entry.base_amount)).toBe(300);
            expect(entry.currency).toBe('USD');
            expect(num(entry.commission_amount)).toBe(30);
        });

        test('a later rate change does not touch earlier entries; the next payment uses the new rate', async () => {
            const catalog = await makeCatalog();
            const academy = await makeAcademy({ commission_percent: 10 });
            const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id });
            const first = await makePayment(workspace.id, catalog, { amount: 500 });
            await applyPayment(first.id, workspace.id);

            await testPrisma.organizations.update({ where: { id: academy.id }, data: { commission_percent: 20 } });
            const second = await makePayment(workspace.id, catalog, { amount: 500 });
            await applyPayment(second.id, workspace.id);

            expect(num((await entriesFor(first.id))[0].commission_amount)).toBe(50);
            expect(num((await entriesFor(second.id))[0].commission_amount)).toBe(100);
        });

        test('replaying a paid payment never creates a second entry', async () => {
            const catalog = await makeCatalog();
            const academy = await makeAcademy();
            const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id });
            const payment = await makePayment(workspace.id, catalog);

            expect(await applyPayment(payment.id, workspace.id)).toBe(true);
            expect(await applyPayment(payment.id, workspace.id)).toBe(false);

            expect(await entriesFor(payment.id)).toHaveLength(1);
        });

        test('an archived academy keeps earning commission on its existing workspaces', async () => {
            const catalog = await makeCatalog();
            const academy = await makeAcademy({ archived_at: new Date() });
            const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id });
            const payment = await makePayment(workspace.id, catalog);

            await applyPayment(payment.id, workspace.id);

            expect(await entriesFor(payment.id)).toHaveLength(1);
        });
    });

    describe('commission window (commission_months)', () => {
        test('lifetime (no months) pays on a workspace attributed long ago', async () => {
            const catalog = await makeCatalog();
            const academy = await makeAcademy({ commission_months: null });
            const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id, attributedDaysAgo: 400 });
            const payment = await makePayment(workspace.id, catalog);

            await applyPayment(payment.id, workspace.id);

            expect(await entriesFor(payment.id)).toHaveLength(1);
        });

        test('a payment inside the first N months earns commission', async () => {
            const catalog = await makeCatalog();
            const academy = await makeAcademy({ commission_months: 3 });
            const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id, attributedDaysAgo: 60 });
            const payment = await makePayment(workspace.id, catalog);

            await applyPayment(payment.id, workspace.id);

            expect(await entriesFor(payment.id)).toHaveLength(1);
        });

        test('a payment after the first N months earns nothing', async () => {
            const catalog = await makeCatalog();
            const academy = await makeAcademy({ commission_months: 3 });
            const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id, attributedDaysAgo: 120 });
            const payment = await makePayment(workspace.id, catalog);

            await applyPayment(payment.id, workspace.id);

            expect(await entriesFor(payment.id)).toHaveLength(0);
        });
    });

    describe('every payment path', () => {
        test('an admin-entered manual payment records commission', async () => {
            const catalog = await makeCatalog();
            const academy = await makeAcademy({ commission_percent: 10 });
            const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id });

            const res = await request.post(`/api/admin/workspaces/${workspace.id}/manual-payment`).set('Cookie', adminCookie())
                .send({ planId: catalog.plan.id, variationId: catalog.variation.id, amount: 400 });

            expect(res.status).toBe(201);
            const [entry] = await entriesFor(res.body.paymentId);
            expect(num(entry.commission_amount)).toBe(40);
        });

        test('an add-on purchase records commission on what was paid for it', async () => {
            const catalog = await makeCatalog();
            const academy = await makeAcademy({ commission_percent: 10 });
            const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id });
            const addon = await testPrisma.addons.create({
                data: { id: createId(), key: `${TAG}-${createId()}`, label: '+10 Clients', dimension: 'clients', units: 10, price_monthly: 90 },
            });

            const res = await request.post(`/api/admin/workspaces/${workspace.id}/manual-addon`).set('Cookie', adminCookie())
                .send({ addonId: addon.id, quantity: 1, amount: 90 });

            expect(res.status).toBe(201);
            const entries = await testPrisma.organization_commission_entries.findMany({ where: { workspace_id: workspace.id } });
            expect(entries).toHaveLength(1);
            expect(num(entries[0].commission_amount)).toBe(9);
        });
    });

    describe('reversals and corrections (admin)', () => {
        async function paidPayment(amount = 500) {
            const catalog = await makeCatalog();
            const academy = await makeAcademy({ commission_percent: 10 });
            const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id });
            const payment = await makePayment(workspace.id, catalog, { amount });
            await applyPayment(payment.id, workspace.id);
            return { academy, workspace, payment };
        }

        test('moving a payment back to pending voids its entry; marking it paid again revives it (one entry)', async () => {
            const { payment } = await paidPayment();

            await request.patch(`/api/admin/payments/${payment.id}/status`).set('Cookie', adminCookie()).send({ status: 'pending' });
            let entries = await entriesFor(payment.id);
            expect(entries).toHaveLength(1);
            expect(entries[0].voided_at).toBeInstanceOf(Date);

            await request.patch(`/api/admin/payments/${payment.id}/status`).set('Cookie', adminCookie()).send({ status: 'paid' });
            entries = await entriesFor(payment.id);
            expect(entries).toHaveLength(1);
            expect(entries[0].voided_at).toBeNull();
        });

        test('a refunded payment’s entry is voided', async () => {
            const { payment } = await paidPayment();

            await request.patch(`/api/admin/payments/${payment.id}/status`).set('Cookie', adminCookie()).send({ status: 'refunded' });

            expect((await entriesFor(payment.id))[0].voided_at).toBeInstanceOf(Date);
        });

        test('correcting a paid payment’s amount updates the entry at the snapshotted rate, not today’s', async () => {
            const { academy, payment } = await paidPayment(500);
            await testPrisma.organizations.update({ where: { id: academy.id }, data: { commission_percent: 25 } });

            const res = await request.put(`/api/admin/payments/${payment.id}`).set('Cookie', adminCookie()).send({ amount: 600 });

            expect(res.status).toBe(200);
            const [entry] = await entriesFor(payment.id);
            expect(num(entry.base_amount)).toBe(600);
            expect(num(entry.rate_percent)).toBe(10);
            expect(num(entry.commission_amount)).toBe(60);
        });

        test('editing only the notes leaves the entry alone', async () => {
            const { payment } = await paidPayment(500);
            const before = (await entriesFor(payment.id))[0];

            await request.put(`/api/admin/payments/${payment.id}`).set('Cookie', adminCookie()).send({ notes: 'checked' });

            expect(num((await entriesFor(payment.id))[0].commission_amount)).toBe(num(before.commission_amount));
        });

        test('re-marking paid after the academy dropped its rate to 0 does not revive the voided entry', async () => {
            const { academy, payment } = await paidPayment();
            await request.patch(`/api/admin/payments/${payment.id}/status`).set('Cookie', adminCookie()).send({ status: 'pending' });
            await testPrisma.organizations.update({ where: { id: academy.id }, data: { commission_percent: 0 } });

            await request.patch(`/api/admin/payments/${payment.id}/status`).set('Cookie', adminCookie()).send({ status: 'paid' });

            expect((await entriesFor(payment.id))[0].voided_at).toBeInstanceOf(Date);
        });
    });

    test('an academy with commission entries cannot be deleted out from under its financial history', async () => {
        const catalog = await makeCatalog();
        const academy = await makeAcademy();
        const workspace = await makeWorkspace(catalog.plan, { organizationId: academy.id });
        const payment = await makePayment(workspace.id, catalog);
        await applyPayment(payment.id, workspace.id);

        expect(await testPrisma.organization_commission_entries.count({ where: { organization_id: academy.id } })).toBe(1);
        await expect(testPrisma.organizations.delete({ where: { id: academy.id } })).rejects.toThrow();
    });
});
