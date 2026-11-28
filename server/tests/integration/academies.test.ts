import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import { createId } from '@paralleldrive/cuid2';
import { request, createTestUser, createTestWorkspace, makeAuthCookie } from '../helpers/testServer';
import { testPrisma } from '../helpers/testDb';
import { env } from '../../src/config/env';
import { clearAcademyCache } from '../../src/modules/academies/academies.service';

function adminCookie(): string {
    const token = jwt.sign({ isAdmin: true, id: 'test-admin' }, process.env.ADMIN_JWT_SECRET!, { expiresIn: '1h' });
    return `admin_token=${token}`;
}

async function createAcademy(overrides: Record<string, unknown> = {}) {
    return testPrisma.organizations.create({
        data: { id: createId(), slug: `acad-${createId().slice(0, 8)}`, name: 'Test Academy', accent_color: '#e11d48', ...overrides },
    });
}

function uniquePhone(): string {
    return `+2010${Math.floor(Math.random() * 1e9)}`;
}

async function registerCoach(body: Record<string, unknown> = {}) {
    const email = (body.email as string) ?? `reg-${createId()}@test.com`;
    const res = await request.post('/api/auth/register')
        .send({ fname: 'New', lname: 'Coach', password: 'password123', phone: uniquePhone(), email, ...body });
    return { res, email };
}

async function workspaceBySlug(slug: string) {
    return testPrisma.workspaces.findFirst({ where: { slug } });
}

describe('Academies', () => {
    jest.setTimeout(30000);

    beforeEach(() => {
        env.ACADEMIES_ENABLED = true;
        clearAcademyCache();
    });
    afterAll(() => { env.ACADEMIES_ENABLED = true; });

    describe('public lookup — GET /api/academies/:slug', () => {
        test('returns only theme fields for an active academy', async () => {
            const academy = await createAcademy({ slug: 'epf', name: 'EPF Academy', name_ar: 'أكاديمية' });

            const res = await request.get('/api/academies/epf');

            expect(res.status).toBe(200);
            expect(res.body).toMatchObject({ slug: 'epf', name: 'EPF Academy', nameAr: 'أكاديمية', accentColor: '#e11d48' });
            expect(Object.keys(res.body).sort()).toEqual(
                ['accentColor', 'logoDarkUrl', 'logoUrl', 'name', 'nameAr', 'slug', 'version'],
            );
            expect(JSON.stringify(res.body)).not.toContain(academy.id);
        });

        test('returns 404 for an unknown slug, an invalid slug and an archived academy', async () => {
            await createAcademy({ slug: 'gone', archived_at: new Date() });

            expect((await request.get('/api/academies/nope-nope')).status).toBe(404);
            expect((await request.get('/api/academies/x')).status).toBe(404);
            expect((await request.get('/api/academies/gone')).status).toBe(404);
        });

        test('returns 404 for every academy while the feature flag is off', async () => {
            await createAcademy({ slug: 'epf' });
            env.ACADEMIES_ENABLED = false;

            expect((await request.get('/api/academies/epf')).status).toBe(404);
        });
    });

    describe('slug collisions (one namespace for workspaces, academies and reserved names)', () => {
        test('admin cannot create an academy on a slug a workspace already uses', async () => {
            const owner = await createTestUser();
            await testPrisma.workspaces.create({ data: { id: createId(), name: 'W', slug: 'epf', owner_id: owner.id } });

            const res = await request.post('/api/admin/academies').set('Cookie', adminCookie())
                .send({ slug: 'epf', name: 'EPF' });

            expect(res.status).toBe(409);
            expect(res.body.message).toMatch(/workspace/);
            expect(await testPrisma.organizations.count()).toBe(0);
        });

        test('admin cannot create an academy on a reserved name or a duplicate academy slug', async () => {
            const reserved = await request.post('/api/admin/academies').set('Cookie', adminCookie())
                .send({ slug: 'admin', name: 'X' });
            expect(reserved.status).toBe(400);

            await createAcademy({ slug: 'epf' });
            const duplicate = await request.post('/api/admin/academies').set('Cookie', adminCookie())
                .send({ slug: 'EPF', name: 'X' });
            expect(duplicate.status).toBe(409);
        });

        test('admin creates an academy on a free slug (201) and rejects a bad accent colour', async () => {
            const bad = await request.post('/api/admin/academies').set('Cookie', adminCookie())
                .send({ slug: 'epf', name: 'EPF', accent_color: 'red' });
            expect(bad.status).toBe(400);

            const ok = await request.post('/api/admin/academies').set('Cookie', adminCookie())
                .send({ slug: 'epf', name: 'EPF', accent_color: '#112233' });
            expect(ok.status).toBe(201);
            expect(ok.body).toMatchObject({ slug: 'epf', accent_color: '#112233', workspaceCount: 0 });
        });

        test('a workspace created with an academy slug gets a suffixed slug instead', async () => {
            await createAcademy({ slug: 'epf' });
            const owner = await createTestUser();
            const workspace = await createTestWorkspace(owner.id);
            const cookie = await makeAuthCookie(owner.id, workspace.id);

            const res = await request.post('/api/workspaces').set('Cookie', cookie).send({ name: 'epf' });

            expect(res.status).toBe(201);
            expect(res.body.slug).not.toBe('epf');
            expect(res.body.slug).toMatch(/^epf-\d+$/);
        });

        test('renaming a workspace slug to an academy slug is rejected (409); a reserved one is 400', async () => {
            await createAcademy({ slug: 'epf' });
            const owner = await createTestUser();
            const workspace = await createTestWorkspace(owner.id);
            const cookie = await makeAuthCookie(owner.id, workspace.id);

            const taken = await request.put('/api/auth/workspace-slug').set('Cookie', cookie).send({ new_slug: 'epf' });
            expect(taken.status).toBe(409);

            const reserved = await request.put('/api/auth/workspace-slug').set('Cookie', cookie).send({ new_slug: 'portal' });
            expect(reserved.status).toBe(400);
        });

        test('sign-up whose email prefix equals an academy or reserved slug gets a suffixed slug', async () => {
            await createAcademy({ slug: 'epf' });

            const academyLike = await registerCoach({ email: 'epf@test.com' });
            expect(academyLike.res.status).toBe(201);
            expect(academyLike.res.body.workspace_slug).toMatch(/^epf-\d+$/);

            const reservedLike = await registerCoach({ email: 'admin@test.com' });
            expect(reservedLike.res.status).toBe(201);
            expect(reservedLike.res.body.workspace_slug).toMatch(/^admin-\d+$/);
        });

        test('sign-up with a free email prefix keeps the plain slug (existing behaviour)', async () => {
            const { res } = await registerCoach({ email: 'plainprefix@test.com' });
            expect(res.status).toBe(201);
            expect(res.body.workspace_slug).toBe('plainprefix');
        });
    });

    describe('attribution', () => {
        test('sign-up through an academy links the new workspace to it', async () => {
            const academy = await createAcademy({ slug: 'epf' });

            const { res } = await registerCoach({ academySlug: 'epf' });

            expect(res.status).toBe(201);
            const workspace = await workspaceBySlug(res.body.workspace_slug);
            expect(workspace?.organization_id).toBe(academy.id);
            expect(workspace?.attributed_at).toBeInstanceOf(Date);
        });

        test('sign-up without an academy, with an unknown/archived academy, or with the flag off is unattributed and still succeeds', async () => {
            await createAcademy({ slug: 'epf' });
            await createAcademy({ slug: 'old-one', archived_at: new Date() });

            const plain    = await registerCoach();
            const unknown  = await registerCoach({ academySlug: 'does-not-exist' });
            const archived = await registerCoach({ academySlug: 'old-one' });
            env.ACADEMIES_ENABLED = false;
            clearAcademyCache();
            const flagOff  = await registerCoach({ academySlug: 'epf' });

            for (const { res } of [plain, unknown, archived, flagOff]) {
                expect(res.status).toBe(201);
                expect((await workspaceBySlug(res.body.workspace_slug))?.organization_id).toBeNull();
            }
        });

        test('an existing coach joining gets a separate attributed workspace; nothing is merged', async () => {
            const academy = await createAcademy({ slug: 'epf' });
            const owner = await createTestUser();
            const original = await createTestWorkspace(owner.id);
            const cookie = await makeAuthCookie(owner.id, original.id);

            const res = await request.post('/api/academies/epf/join').set('Cookie', cookie).send({ workspaceName: 'My Academy Practice' });

            expect(res.status).toBe(201);
            expect(res.body.id).not.toBe(original.id);
            const joined = await testPrisma.workspaces.findUnique({ where: { id: res.body.id } });
            expect(joined).toMatchObject({ owner_id: owner.id, organization_id: academy.id, name: 'My Academy Practice' });
            const untouched = await testPrisma.workspaces.findUnique({ where: { id: original.id } });
            expect(untouched?.organization_id).toBeNull();
            expect(await testPrisma.workspaces.count({ where: { owner_id: owner.id } })).toBe(2);
        });

        test('joining twice returns the same academy workspace instead of creating a second one', async () => {
            await createAcademy({ slug: 'epf' });
            const owner = await createTestUser();
            const original = await createTestWorkspace(owner.id);
            const cookie = await makeAuthCookie(owner.id, original.id);

            const first  = await request.post('/api/academies/epf/join').set('Cookie', cookie).send({});
            const second = await request.post('/api/academies/epf/join').set('Cookie', cookie).send({});

            expect(first.status).toBe(201);
            expect(second.status).toBe(200);
            expect(second.body).toMatchObject({ id: first.body.id, created: false });
            expect(await testPrisma.workspaces.count({ where: { owner_id: owner.id } })).toBe(2);
        });

        test('joining requires a signed-in coach (401) and an active academy (404)', async () => {
            await createAcademy({ slug: 'epf' });
            const owner = await createTestUser();
            const workspace = await createTestWorkspace(owner.id);
            const cookie = await makeAuthCookie(owner.id, workspace.id);

            expect((await request.post('/api/academies/epf/join').send({})).status).toBe(401);
            expect((await request.post('/api/academies/missing-one/join').set('Cookie', cookie).send({})).status).toBe(404);
        });

        test('joining with a reserved workspace name falls back to a generated slug', async () => {
            await createAcademy({ slug: 'epf' });
            const owner = await createTestUser();
            const workspace = await createTestWorkspace(owner.id);
            const cookie = await makeAuthCookie(owner.id, workspace.id);

            const res = await request.post('/api/academies/epf/join').set('Cookie', cookie).send({ workspaceName: 'Admin' });

            expect(res.status).toBe(201);
            expect(res.body.slug).toMatch(/^coach-\d+$/);
        });

        test('an academy student can log in to join and switch to their academy workspace without a session collision', async () => {
            // They registered through the academy (so that workspace is their default), come back via
            // "log in to join": login → join (returns the same workspace) → switch-workspace to it, all
            // within the same second. Both tokens carry the same payload, which used to collide on
            // user_sessions.token_hash and answer 500 (and revoke the session they were using).
            await createAcademy({ slug: 'epf' });
            const { res, email } = await registerCoach({ academySlug: 'epf' });
            expect(res.status).toBe(201);
            await new Promise(resolve => setTimeout(resolve, 1100)); // keep register's own token out of the picture

            const login = await request.post('/api/auth/login').send({ email, password: 'password123' });
            expect(login.status).toBe(200);
            const cookie = (login.headers['set-cookie'] as unknown as string[]).map(c => c.split(';')[0]).join('; ');

            const join = await request.post('/api/academies/epf/join').set('Cookie', cookie).send({});
            expect(join.status).toBe(200);
            const switched = await request.post('/api/auth/switch-workspace').set('Cookie', cookie).send({ workspaceId: join.body.id });
            expect(switched.status).toBe(200);

            const newCookie = (switched.headers['set-cookie'] as unknown as string[]).map(c => c.split(';')[0]).join('; ');
            expect((await request.get('/api/auth/me').set('Cookie', newCookie)).status).toBe(200);
        });

        test('logging in right after registering through an academy works (same-second tokens)', async () => {
            await createAcademy({ slug: 'epf' });
            const { res, email } = await registerCoach({ academySlug: 'epf' });
            expect(res.status).toBe(201);

            const login = await request.post('/api/auth/login').send({ email, password: 'password123' });
            expect(login.status).toBe(200);
        });

        test('attribution is permanent: the database refuses to change or clear it', async () => {
            const first  = await createAcademy({ slug: 'first-one' });
            const second = await createAcademy({ slug: 'second-one' });
            const owner = await createTestUser();
            const workspace = await testPrisma.workspaces.create({
                data: { id: createId(), name: 'W', slug: `w-${createId()}`, owner_id: owner.id, organization_id: first.id, attributed_at: new Date() },
            });

            await expect(testPrisma.workspaces.update({ where: { id: workspace.id }, data: { organization_id: second.id } }))
                .rejects.toThrow(/permanent/);
            await expect(testPrisma.workspaces.update({ where: { id: workspace.id }, data: { organization_id: null } }))
                .rejects.toThrow(/permanent/);
            // ordinary updates, even re-saving the same academy, still work
            await expect(testPrisma.workspaces.update({ where: { id: workspace.id }, data: { name: 'Renamed' } })).resolves.toBeTruthy();
            await expect(testPrisma.workspaces.update({ where: { id: workspace.id }, data: { organization_id: first.id } })).resolves.toBeTruthy();
        });

        test('an academy with linked workspaces cannot be deleted', async () => {
            const academy = await createAcademy();
            const owner = await createTestUser();
            await testPrisma.workspaces.create({
                data: { id: createId(), name: 'W', slug: `w-${createId()}`, owner_id: owner.id, organization_id: academy.id },
            });

            await expect(testPrisma.organizations.delete({ where: { id: academy.id } })).rejects.toThrow();
        });
    });

    describe('coach shell theme — GET /api/auth/me', () => {
        test('an attributed workspace gets its own academy theme and nobody else does', async () => {
            const mine  = await createAcademy({ slug: 'mine-one', name: 'Mine', accent_color: '#112233' });
            await createAcademy({ slug: 'other-one', name: 'Other', accent_color: '#445566' });

            const attributedOwner = await createTestUser();
            const attributed = await testPrisma.workspaces.create({
                data: { id: createId(), name: 'A', slug: `a-${createId()}`, owner_id: attributedOwner.id, organization_id: mine.id, attributed_at: new Date() },
            });
            const plainOwner = await createTestUser();
            const plain = await createTestWorkspace(plainOwner.id);

            const withAcademy = await request.get('/api/auth/me').set('Cookie', await makeAuthCookie(attributedOwner.id, attributed.id));
            const without     = await request.get('/api/auth/me').set('Cookie', await makeAuthCookie(plainOwner.id, plain.id));

            expect(withAcademy.status).toBe(200);
            expect(withAcademy.body.currentWorkspace.academy).toMatchObject({ slug: 'mine-one', name: 'Mine', accentColor: '#112233' });
            expect(JSON.stringify(withAcademy.body)).not.toContain('other-one');
            expect(without.status).toBe(200);
            expect(without.body.currentWorkspace.academy).toBeNull();
        });

        test('theme is null for an archived academy or when the flag is off', async () => {
            const academy = await createAcademy({ slug: 'mine-one' });
            const owner = await createTestUser();
            const workspace = await testPrisma.workspaces.create({
                data: { id: createId(), name: 'A', slug: `a-${createId()}`, owner_id: owner.id, organization_id: academy.id, attributed_at: new Date() },
            });
            const cookie = await makeAuthCookie(owner.id, workspace.id);

            env.ACADEMIES_ENABLED = false;
            expect((await request.get('/api/auth/me').set('Cookie', cookie)).body.currentWorkspace.academy).toBeNull();

            env.ACADEMIES_ENABLED = true;
            await testPrisma.organizations.update({ where: { id: academy.id }, data: { archived_at: new Date() } });
            expect((await request.get('/api/auth/me').set('Cookie', cookie)).body.currentWorkspace.academy).toBeNull();
        });
    });

    describe('existing coaches are unaffected', () => {
        test('register, login and workspace creation behave as before with no academy involved', async () => {
            const { res, email } = await registerCoach({ email: `existing-${createId()}@test.com` });
            expect(res.status).toBe(201);
            expect(res.body.workspace_slug).toBeTruthy();

            // register() already issued a token; an identical login token within the same second
            // would collide on user_sessions.token_hash (pre-existing, unrelated to academies).
            await new Promise(resolve => setTimeout(resolve, 1100));
            const login = await request.post('/api/auth/login').send({ email, password: 'password123' });
            expect(login.status).toBe(200);
            const cookie = (login.headers['set-cookie'] as unknown as string[]).map(c => c.split(';')[0]).join('; ');

            const me = await request.get('/api/auth/me').set('Cookie', cookie);
            expect(me.body.currentWorkspace.academy).toBeNull();

            const created = await request.post('/api/workspaces').set('Cookie', cookie).send({ name: 'Second Workspace' });
            expect(created.status).toBe(201);
            expect(created.body.slug).toBe('second-workspace');
            const stored = await testPrisma.workspaces.findUnique({ where: { id: created.body.id } });
            expect(stored?.organization_id).toBeNull();
        });
    });

    describe('admin', () => {
        test('every academy endpoint requires an admin (401 without one)', async () => {
            const academy = await createAcademy();
            expect((await request.get('/api/admin/academies')).status).toBe(401);
            expect((await request.post('/api/admin/academies').send({ slug: 'xyz', name: 'X' })).status).toBe(401);
            expect((await request.put(`/api/admin/academies/${academy.id}`).send({ name: 'Y' })).status).toBe(401);
            expect((await request.post(`/api/admin/academies/${academy.id}/archive`)).status).toBe(401);
        });

        test('lists academies with linked-workspace counts and filters the workspace list by academy', async () => {
            const withTwo = await createAcademy({ slug: 'two-ws', name: 'Two' });
            const empty   = await createAcademy({ slug: 'no-ws', name: 'None' });
            const owner = await createTestUser();
            for (const n of [1, 2]) {
                await testPrisma.workspaces.create({
                    data: { id: createId(), name: `Linked ${n}`, slug: `linked-${n}-${createId()}`, owner_id: owner.id, organization_id: withTwo.id },
                });
            }
            await createTestWorkspace(owner.id);

            const list = await request.get('/api/admin/academies').set('Cookie', adminCookie());
            const counts = Object.fromEntries(list.body.academies.map((a: { slug: string; workspaceCount: number }) => [a.slug, a.workspaceCount]));
            expect(counts).toEqual({ 'two-ws': 2, 'no-ws': 0 });

            const filtered = await request.get(`/api/admin/workspaces?academyId=${withTwo.id}`).set('Cookie', adminCookie());
            expect(filtered.body.total).toBe(2);
            expect(filtered.body.workspaces.every((w: { academy_name: string }) => w.academy_name === 'Two')).toBe(true);

            const none = await request.get(`/api/admin/workspaces?academyId=${empty.id}`).set('Cookie', adminCookie());
            expect(none.body.total).toBe(0);
        });

        test('edits name and accent, bumps the version, and archiving stops the public page', async () => {
            const academy = await createAcademy({ slug: 'epf' });

            const edited = await request.put(`/api/admin/academies/${academy.id}`).set('Cookie', adminCookie())
                .send({ name: 'New Name', accent_color: '#0099ff' });
            expect(edited.status).toBe(200);
            expect(edited.body).toMatchObject({ name: 'New Name', accent_color: '#0099ff', version: 2, slug: 'epf' });
            expect((await request.get('/api/academies/epf')).body.name).toBe('New Name');

            const archived = await request.post(`/api/admin/academies/${academy.id}/archive`).set('Cookie', adminCookie());
            expect(archived.status).toBe(200);
            expect((await request.get('/api/academies/epf')).status).toBe(404);

            await request.post(`/api/admin/academies/${academy.id}/restore`).set('Cookie', adminCookie());
            expect((await request.get('/api/academies/epf')).status).toBe(200);
        });

        test('uploads a logo, re-encoded as WebP, and rejects a non-image', async () => {
            const academy = await createAcademy();
            const png = await sharp({ create: { width: 300, height: 100, channels: 3, background: '#159bff' } }).png().toBuffer();

            const ok = await request.post(`/api/admin/academies/${academy.id}/logo`).set('Cookie', adminCookie())
                .attach('file', png, 'logo.png');
            expect(ok.status).toBe(200);
            expect(ok.body.logoUrl).toMatch(/branding\/org-.*\.webp$/);

            const bad = await request.post(`/api/admin/academies/${academy.id}/logo`).set('Cookie', adminCookie())
                .attach('file', Buffer.from('not an image'), 'logo.png');
            expect(bad.status).toBe(400);
        });
    });
});
