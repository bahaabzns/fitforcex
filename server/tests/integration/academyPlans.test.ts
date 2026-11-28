import { createId } from '@paralleldrive/cuid2';
import { request, createTestUser, createTestWorkspace, makeAuthCookie } from '../helpers/testServer';
import { testPrisma } from '../helpers/testDb';
import { env } from '../../src/config/env';
import { clearAcademyCache } from '../../src/modules/academies/academies.service';

// Plans are not truncated by the shared reset (and other suites leave plenty behind), so every plan
// made here carries TAG and every assertion looks only at its own plans.
const TAG = `acp-${createId().slice(0, 6)}`;
let sortCounter = 0;

async function makePlan(overrides: Record<string, unknown> = {}) {
    const id = createId();
    return testPrisma.plans.create({
        data: { id, name: `${TAG}-${id}`, display_name: 'Academy Test Plan', duration_days: 30, is_active: true, show_on_landing: true, ...overrides },
    });
}

async function makeVariation(planId: string, overrides: Record<string, unknown> = {}) {
    return testPrisma.plan_variations.create({
        data: {
            id: createId(), plan_id: planId, max_clients: 30, max_team_seats: 1, price_monthly: 499, currency: 'EGP',
            is_active: true, is_public: true, sort_order: ++sortCounter, ...overrides,
        },
    });
}

async function makeAcademy(overrides: Record<string, unknown> = {}) {
    return testPrisma.organizations.create({
        data: { id: createId(), slug: `acad-${createId().slice(0, 8)}`, name: 'Plans Academy', ...overrides },
    });
}

async function assign(organizationId: string, ...variationIds: string[]) {
    await testPrisma.organization_plan_variations.createMany({
        data: variationIds.map(variation_id => ({ organization_id: organizationId, variation_id })),
    });
}

async function makeWorkspace(organizationId?: string) {
    const owner = await createTestUser();
    const workspace = await testPrisma.workspaces.create({
        data: {
            id: createId(), name: 'W', slug: `w-${createId()}`, owner_id: owner.id,
            ...(organizationId ? { organization_id: organizationId, attributed_at: new Date() } : {}),
        },
    });
    return { owner, workspace, cookie: await makeAuthCookie(owner.id, workspace.id) };
}

type CatalogPlan = { name: string; variations: Array<{ id: string; max_clients: number; label_en: string; is_public?: unknown }> };
const mine = (body: CatalogPlan[]) => body.filter(plan => plan.name.startsWith(TAG));
const entryFor = (body: CatalogPlan[], planId: string) => body.find(plan => plan.name.endsWith(planId));
const variationIds = (plan: CatalogPlan | undefined) => (plan?.variations ?? []).map(v => v.id).sort();

describe('Academy plan sets', () => {
    jest.setTimeout(30000);

    beforeEach(() => {
        env.ACADEMIES_ENABLED = true;
        clearAcademyCache();
    });

    afterAll(async () => {
        env.ACADEMIES_ENABLED = true;
        const owned = { plans: { name: { startsWith: TAG } } };
        await testPrisma.workspace_payments.deleteMany({ where: owned });
        await testPrisma.workspace_subscriptions.deleteMany({ where: owned });
        await testPrisma.plans.deleteMany({ where: { name: { startsWith: TAG } } });
    });

    describe('public pricing — GET /api/plans', () => {
        test('hides hidden variations, drops a plan whose variations are all hidden, and keeps a plan with none', async () => {
            const mixed = await makePlan();
            const mixedPublic = await makeVariation(mixed.id, { max_clients: 30 });
            await makeVariation(mixed.id, { max_clients: 8, is_public: false });
            const allHidden = await makePlan();
            await makeVariation(allHidden.id, { is_public: false });
            const noVariations = await makePlan();

            const res = await request.get('/api/plans');

            expect(res.status).toBe(200);
            const plans = mine(res.body);
            const byId = (id: string) => plans.find(p => p.name.endsWith(id));
            expect(variationIds(byId(mixed.id))).toEqual([mixedPublic.id]);
            expect(byId(allHidden.id)).toBeUndefined();
            expect(byId(noVariations.id)).toBeDefined();
            expect(byId(noVariations.id)!.variations).toEqual([]);
        });

        test('keeps the same response shape for visible variations (labels in, internal flag out)', async () => {
            const plan = await makePlan();
            await makeVariation(plan.id, { max_clients: 12 });

            const entry = entryFor((await request.get('/api/plans')).body, plan.id)!;

            expect(entry.variations[0]).toMatchObject({ max_clients: 12 });
            expect(entry.variations[0].label_en).toEqual(expect.any(String));
            expect(entry.variations[0]).not.toHaveProperty('is_public');
        });

        test('an inactive variation is still not offered', async () => {
            const plan = await makePlan();
            const live = await makeVariation(plan.id);
            await makeVariation(plan.id, { is_active: false });

            const entry = entryFor((await request.get('/api/plans')).body, plan.id);

            expect(variationIds(entry)).toEqual([live.id]);
        });
    });

    describe('academy page plans — GET /api/academies/:slug/plans', () => {
        test('an academy in public mode offers the same plans as the main site', async () => {
            const academy = await makeAcademy({ plans_mode: 'public' });
            const plan = await makePlan();
            const open = await makeVariation(plan.id);
            const hidden = await makeVariation(plan.id, { is_public: false });
            await assign(academy.id, hidden.id); // assigned, but public mode ignores assignments

            const res = await request.get(`/api/academies/${academy.slug}/plans`);

            expect(res.status).toBe(200);
            expect(variationIds(entryFor(res.body, plan.id))).toEqual([open.id]);
        });

        test('an academy in custom mode offers exactly its assigned variations, hidden or not', async () => {
            const academy = await makeAcademy({ plans_mode: 'custom' });
            const plan = await makePlan();
            const hiddenAssigned = await makeVariation(plan.id, { max_clients: 8, is_public: false });
            const publicAssigned = await makeVariation(plan.id, { max_clients: 30 });
            await makeVariation(plan.id, { max_clients: 100 }); // public but not assigned
            const unassignedPlan = await makePlan();
            await makeVariation(unassignedPlan.id);
            const offLandingPlan = await makePlan({ show_on_landing: false });
            const offLanding = await makeVariation(offLandingPlan.id, { is_public: false });
            await assign(academy.id, hiddenAssigned.id, publicAssigned.id, offLanding.id);

            const res = await request.get(`/api/academies/${academy.slug}/plans`);

            const plans = mine(res.body);
            expect(plans).toHaveLength(2);
            expect(variationIds(plans.find(p => p.name.endsWith(plan.id)))).toEqual([hiddenAssigned.id, publicAssigned.id].sort());
            expect(variationIds(plans.find(p => p.name.endsWith(offLandingPlan.id)))).toEqual([offLanding.id]);
        });

        test('another academy’s assignments never leak into this academy’s plans', async () => {
            const mineAcademy = await makeAcademy({ plans_mode: 'custom' });
            const otherAcademy = await makeAcademy({ plans_mode: 'custom' });
            const plan = await makePlan();
            const forMine = await makeVariation(plan.id, { is_public: false });
            const forOther = await makeVariation(plan.id, { is_public: false });
            await assign(mineAcademy.id, forMine.id);
            await assign(otherAcademy.id, forOther.id);

            const res = await request.get(`/api/academies/${mineAcademy.slug}/plans`);

            expect(variationIds(entryFor(res.body, plan.id))).toEqual([forMine.id]);
        });

        test('returns 404 for an unknown or archived academy and while the feature flag is off', async () => {
            const archived = await makeAcademy({ archived_at: new Date() });
            const active = await makeAcademy();

            expect((await request.get('/api/academies/no-such-academy/plans')).status).toBe(404);
            expect((await request.get(`/api/academies/${archived.slug}/plans`)).status).toBe(404);
            env.ACADEMIES_ENABLED = false;
            clearAcademyCache();
            expect((await request.get(`/api/academies/${active.slug}/plans`)).status).toBe(404);
        });
    });

    describe('in-app plans — GET /api/billing/available-plans', () => {
        test('requires a signed-in coach', async () => {
            expect((await request.get('/api/billing/available-plans')).status).toBe(401);
        });

        test('a workspace with no academy gets the public plans', async () => {
            const plan = await makePlan();
            const open = await makeVariation(plan.id);
            await makeVariation(plan.id, { is_public: false });
            const { cookie } = await makeWorkspace();

            const res = await request.get('/api/billing/available-plans').set('Cookie', cookie);

            expect(res.status).toBe(200);
            expect(variationIds(entryFor(res.body, plan.id))).toEqual([open.id]);
        });

        test('a workspace attributed to a custom-mode academy gets that academy’s set', async () => {
            const academy = await makeAcademy({ plans_mode: 'custom' });
            const plan = await makePlan();
            const hidden = await makeVariation(plan.id, { is_public: false });
            await makeVariation(plan.id); // public, not assigned
            await assign(academy.id, hidden.id);
            const { cookie } = await makeWorkspace(academy.id);

            const res = await request.get('/api/billing/available-plans').set('Cookie', cookie);

            expect(variationIds(entryFor(res.body, plan.id))).toEqual([hidden.id]);
        });

        test('a workspace attributed to a public-mode academy gets the public plans', async () => {
            const academy = await makeAcademy({ plans_mode: 'public' });
            const plan = await makePlan();
            const open = await makeVariation(plan.id);
            const hidden = await makeVariation(plan.id, { is_public: false });
            await assign(academy.id, hidden.id);
            const { cookie } = await makeWorkspace(academy.id);

            const res = await request.get('/api/billing/available-plans').set('Cookie', cookie);

            expect(variationIds(entryFor(res.body, plan.id))).toEqual([open.id]);
        });

        test('an archived academy still serves its existing workspaces, even with the feature flag off', async () => {
            const academy = await makeAcademy({ plans_mode: 'custom', archived_at: new Date() });
            const plan = await makePlan();
            const hidden = await makeVariation(plan.id, { is_public: false });
            await assign(academy.id, hidden.id);
            const { cookie } = await makeWorkspace(academy.id);
            env.ACADEMIES_ENABLED = false;

            const res = await request.get('/api/billing/available-plans').set('Cookie', cookie);

            // Attribution is permanent: a student must always be able to renew what they bought.
            expect(variationIds(entryFor(res.body, plan.id))).toEqual([hidden.id]);
        });
    });

    describe('checkout eligibility — POST /api/billing/create-invoice', () => {
        const checkout = (cookie: string, planId: string, variationId: string) =>
            request.post('/api/billing/create-invoice').set('Cookie', cookie)
                .send({ planId, variationId, paymentMethod: 'manual' });

        test('anyone can buy a public variation', async () => {
            const plan = await makePlan();
            const open = await makeVariation(plan.id);
            const { cookie } = await makeWorkspace();

            expect((await checkout(cookie, plan.id, open.id)).status).toBe(200);
        });

        test('a hidden variation is refused for a workspace with no academy', async () => {
            const plan = await makePlan();
            const hidden = await makeVariation(plan.id, { is_public: false });
            const { cookie } = await makeWorkspace();

            const res = await checkout(cookie, plan.id, hidden.id);

            expect(res.status).toBe(403);
            expect(res.body.error).toBe('plan_not_available');
            expect(await testPrisma.workspace_payments.count({ where: { variation_id: hidden.id } })).toBe(0);
        });

        test('a hidden variation is refused for an academy it is not assigned to', async () => {
            const academy = await makeAcademy({ plans_mode: 'custom' });
            const otherAcademy = await makeAcademy({ plans_mode: 'custom' });
            const plan = await makePlan();
            const hidden = await makeVariation(plan.id, { is_public: false });
            await assign(otherAcademy.id, hidden.id);
            const { cookie } = await makeWorkspace(academy.id);

            expect((await checkout(cookie, plan.id, hidden.id)).status).toBe(403);
        });

        test('a hidden variation is allowed for a workspace of an academy it is assigned to', async () => {
            const academy = await makeAcademy({ plans_mode: 'custom' });
            const plan = await makePlan();
            const hidden = await makeVariation(plan.id, { is_public: false });
            await assign(academy.id, hidden.id);
            const { cookie } = await makeWorkspace(academy.id);

            const res = await checkout(cookie, plan.id, hidden.id);

            expect(res.status).toBe(200);
            expect(res.body.paymentId).toEqual(expect.any(String));
        });

        test('renewing a hidden variation the workspace is already on is always allowed', async () => {
            const plan = await makePlan();
            const hidden = await makeVariation(plan.id, { is_public: false });
            const { workspace, cookie } = await makeWorkspace();
            await testPrisma.workspace_subscriptions.create({
                data: {
                    id: createId(), workspace_id: workspace.id, plan_id: plan.id, variation_id: hidden.id,
                    locked_price_monthly: 499, locked_currency: 'EGP', status: 'active',
                    expires_at: new Date(Date.now() + 5 * 86400000),
                },
            });

            expect((await checkout(cookie, plan.id, hidden.id)).status).toBe(200);
        });

        test('a custom-mode academy’s workspace can still buy a public variation', async () => {
            const academy = await makeAcademy({ plans_mode: 'custom' });
            const plan = await makePlan();
            const open = await makeVariation(plan.id);
            const { cookie } = await makeWorkspace(academy.id);

            expect((await checkout(cookie, plan.id, open.id)).status).toBe(200);
        });
    });
});
