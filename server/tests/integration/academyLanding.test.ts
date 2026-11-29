import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import { createId } from '@paralleldrive/cuid2';
import { request } from '../helpers/testServer';
import { testPrisma } from '../helpers/testDb';
import { env } from '../../src/config/env';
import { clearAcademyCache } from '../../src/modules/academies/academies.service';
import { clearLandingCache } from '../../src/modules/academies/landing.service';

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

async function makeAcademy() {
    return testPrisma.organizations.create({
        data: { id: createId(), slug: `land-${createId().slice(0, 8)}`, name: 'Landing Academy' },
    });
}

const PUBLISHABLE = {
    links: { contact: { kind: 'whatsapp', value: '201001234567' } },
    text: { ar: { 'hero.title': 'عنوان الأكاديمية', 'hero.subtitle': 'وصف الأكاديمية' }, en: { 'hero.title': 'Train with us' } },
    seo: { ar: { description: 'وصف الصفحة' } },
};

async function save(id: string, config: object, baseVersion: number) {
    return asAdmin.put(`/api/admin/academies/${id}/landing`, { baseVersion, config });
}

const upload = (url: string) => request.post(url).set('Cookie', adminCookie());

async function png(width: number, height: number) {
    return sharp({ create: { width, height, channels: 3, background: '#3366ff' } }).png().toBuffer();
}

describe('Academy landing page', () => {
    jest.setTimeout(60000);

    beforeEach(() => {
        env.ACADEMIES_ENABLED = true;
        clearAcademyCache();
        clearLandingCache();
    });

    describe('admin endpoints require an admin', () => {
        test('401 without an admin cookie', async () => {
            const academy = await makeAcademy();
            const base = `/api/admin/academies/${academy.id}/landing`;
            expect((await request.get(base)).status).toBe(401);
            expect((await request.put(base).send({})).status).toBe(401);
            expect((await request.post(`${base}/publish`).send({})).status).toBe(401);
            expect((await request.post(`${base}/reset`).send({})).status).toBe(401);
            expect((await request.post(`${base}/preview`).send({})).status).toBe(401);
            expect((await request.post(`${base}/images/hero`)).status).toBe(401);
            expect((await request.delete(`${base}/images/hero`)).status).toBe(401);
        });

        test('404 for an unknown academy', async () => {
            expect((await asAdmin.get('/api/admin/academies/nope/landing')).status).toBe(404);
        });
    });

    describe('draft', () => {
        test('a new academy has an empty, unpublished draft that is blocked on the publish requirements', async () => {
            const academy = await makeAcademy();
            const res = await asAdmin.get(`/api/admin/academies/${academy.id}/landing`);

            expect(res.status).toBe(200);
            expect(res.body).toMatchObject({ version: 0, isPublished: false, draftRaw: {} });
            expect(res.body.publishProblems.map((p: { code: string }) => p.code))
                .toEqual(['contact_required', 'arabic_hero_title', 'arabic_hero_subtitle', 'arabic_seo_description']);
        });

        test('saves a draft, bumps the version, and rejects an invalid config without saving anything', async () => {
            const academy = await makeAcademy();
            const saved = await save(academy.id, PUBLISHABLE, 0);
            expect(saved.status).toBe(200);
            expect(saved.body.version).toBe(1);
            expect(saved.body.publishProblems).toEqual([]);

            const bad = await save(academy.id, { text: { en: { 'hero.title': '<script>alert(1)</script>' } } }, 1);
            expect(bad.status).toBe(400);
            expect(bad.body.errors[0]).toMatch(/hero\.title/);
            expect((await asAdmin.get(`/api/admin/academies/${academy.id}/landing`)).body.version).toBe(1);
        });

        test('409 when saving on top of a newer version', async () => {
            const academy = await makeAcademy();
            await save(academy.id, PUBLISHABLE, 0);
            const stale = await save(academy.id, {}, 0);
            expect(stale.status).toBe(409);
        });

        test('400 without baseVersion', async () => {
            const academy = await makeAcademy();
            expect((await asAdmin.put(`/api/admin/academies/${academy.id}/landing`, { config: {} })).status).toBe(400);
        });
    });

    describe('publishing', () => {
        test('is blocked (422) with the list of what is missing', async () => {
            const academy = await makeAcademy();
            await save(academy.id, { text: { ar: { 'hero.title': 'عنوان' } } }, 0);
            const res = await asAdmin.post(`/api/admin/academies/${academy.id}/landing/publish`);

            expect(res.status).toBe(422);
            expect(res.body.problems.map((p: { code: string }) => p.code)).toEqual(['contact_required', 'arabic_hero_subtitle', 'arabic_seo_description']);
        });

        test('publishes once complete; visitors see it, drafts stay private until published', async () => {
            const academy = await makeAcademy();
            await save(academy.id, PUBLISHABLE, 0);

            const before = await request.get(`/api/academies/${academy.slug}/landing`);
            expect(before.body).toMatchObject({ customised: false, preview: false, landing: {} });

            const published = await asAdmin.post(`/api/admin/academies/${academy.id}/landing/publish`);
            expect(published.status).toBe(200);
            expect(published.body).toMatchObject({ isPublished: true, publishedVersion: 1, hasUnpublishedChanges: false });

            await save(academy.id, { ...PUBLISHABLE, text: { ...PUBLISHABLE.text, en: { 'hero.title': 'Edited, not yet live' } } }, 1);
            const live = await request.get(`/api/academies/${academy.slug}/landing`);
            expect(live.status).toBe(200);
            expect(live.body.customised).toBe(true);
            expect(live.body.landing.text.en['hero.title']).toBe('Train with us');
            expect((await asAdmin.get(`/api/admin/academies/${academy.id}/landing`)).body.hasUnpublishedChanges).toBe(true);
        });

        test('reset unpublishes and clears the draft', async () => {
            const academy = await makeAcademy();
            await save(academy.id, PUBLISHABLE, 0);
            await asAdmin.post(`/api/admin/academies/${academy.id}/landing/publish`);

            const reset = await asAdmin.post(`/api/admin/academies/${academy.id}/landing/reset`);
            expect(reset.body).toMatchObject({ isPublished: false, draftRaw: {}, hasUnpublishedChanges: false });
            expect((await request.get(`/api/academies/${academy.slug}/landing`)).body.customised).toBe(false);
        });
    });

    describe('public endpoint', () => {
        test('returns the theme and an empty landing for an academy that never customised', async () => {
            const academy = await makeAcademy();
            const res = await request.get(`/api/academies/${academy.slug}/landing`);

            expect(res.status).toBe(200);
            expect(res.body.academy).toMatchObject({ slug: academy.slug, name: 'Landing Academy' });
            expect(res.body.academy.id).toBeUndefined();
            expect(res.body).toMatchObject({ landing: {}, customised: false, preview: false });
            expect(res.headers['cache-control']).toMatch(/public/);
        });

        test('404 for unknown, archived and malformed slugs, and while the feature is off', async () => {
            const archived = await testPrisma.organizations.create({
                data: { id: createId(), slug: `arch-${createId().slice(0, 8)}`, name: 'Gone', archived_at: new Date() },
            });
            expect((await request.get('/api/academies/does-not-exist/landing')).status).toBe(404);
            expect((await request.get(`/api/academies/${archived.slug}/landing`)).status).toBe(404);
            expect((await request.get('/api/academies/BAD_SLUG!/landing')).status).toBe(404);

            const live = await makeAcademy();
            env.ACADEMIES_ENABLED = false;
            clearAcademyCache();
            expect((await request.get(`/api/academies/${live.slug}/landing`)).status).toBe(404);
        });
    });

    describe('preview', () => {
        test('a preview token shows the draft, uncached, for that academy only', async () => {
            const [a, b] = [await makeAcademy(), await makeAcademy()];
            await save(a.id, PUBLISHABLE, 0);
            const { token } = (await asAdmin.post(`/api/admin/academies/${a.id}/landing/preview`)).body;

            const own = await request.get(`/api/academies/${a.slug}/landing`).query({ preview: token });
            expect(own.body).toMatchObject({ preview: true, customised: true });
            expect(own.body.landing.text.en['hero.title']).toBe('Train with us');
            expect(own.headers['cache-control']).toBe('no-store');

            const other = await request.get(`/api/academies/${b.slug}/landing`).query({ preview: token });
            expect(other.body.preview).toBe(false);
            expect(other.body.landing).toEqual({});
        });

        test('garbage, expired and wrong-audience tokens fall back to the published page', async () => {
            const academy = await makeAcademy();
            await save(academy.id, PUBLISHABLE, 0);
            const expired = jwt.sign({ org: academy.id }, env.JWT_SECRET, { audience: 'academy-landing-preview', expiresIn: -10 });
            const wrongAudience = jwt.sign({ org: academy.id }, env.JWT_SECRET, { expiresIn: 60 });
            for (const token of ['x', expired, wrongAudience]) {
                const res = await request.get(`/api/academies/${academy.slug}/landing`).query({ preview: token });
                expect(res.body).toMatchObject({ preview: false, customised: false });
            }
        });
    });

    describe('images', () => {
        test('uploads a hero image into the draft, re-encoded to WebP under the academy\'s landing folder', async () => {
            const academy = await makeAcademy();
            const res = await upload(`/api/admin/academies/${academy.id}/landing/images/hero`).attach('file', await png(2600, 1400), 'hero.png');

            expect(res.status).toBe(200);
            const ref = res.body.draftRaw.images.hero;
            expect(ref.key).toMatch(new RegExp(`^branding/org-${academy.id}/landing/hero-.*\\.webp$`));
            expect(ref.width).toBe(2400);
            expect(res.body.draft.images.hero.url).toContain(ref.key);
            expect(res.body.version).toBe(1);
        });

        test('rejects too-small, non-image and unknown-slot uploads', async () => {
            const academy = await makeAcademy();
            const url = `/api/admin/academies/${academy.id}/landing/images`;
            const small = await upload(`${url}/hero`).attach('file', await png(300, 200), 'a.png');
            expect(small.status).toBe(400);
            expect(small.body.message).toMatch(/too small/);

            const notImage = await upload(`${url}/hero`).attach('file', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'a.svg');
            expect(notImage.status).toBe(400);

            expect((await upload(`${url}/banner`).attach('file', await png(2000, 1000), 'a.png')).status).toBe(404);
            expect((await upload(`${url}/hero`)).status).toBe(400);
        });

        test('the share image is cropped to 1200×630', async () => {
            const academy = await makeAcademy();
            const res = await upload(`/api/admin/academies/${academy.id}/landing/images/share`).attach('file', await png(1600, 1600), 's.png');
            expect(res.status).toBe(200);
            expect(res.body.draftRaw.images.share).toMatchObject({ width: 1200, height: 630 });
        });

        test('removing an image clears it from the draft; a config cannot reference another academy\'s image', async () => {
            const [a, b] = [await makeAcademy(), await makeAcademy()];
            const uploaded = await upload(`/api/admin/academies/${a.id}/landing/images/hero`).attach('file', await png(2000, 1000), 'h.png');
            const stolen = uploaded.body.draftRaw.images.hero;

            const cross = await save(b.id, { images: { hero: stolen } }, 0);
            expect(cross.status).toBe(400);

            const removed = await asAdmin.delete(`/api/admin/academies/${a.id}/landing/images/hero`);
            expect(removed.status).toBe(200);
            expect(removed.body.draftRaw.images).toBeUndefined();
        });
    });

    describe('product screenshots', () => {
        const shotUrl = (academyId: string, shotId: string, locale: string) => `/api/admin/academies/${academyId}/landing/shots/${shotId}/${locale}`;

        test('requires an admin', async () => {
            const academy = await makeAcademy();
            expect((await request.post(shotUrl(academy.id, 'nutrition', 'en'))).status).toBe(401);
            expect((await request.delete(shotUrl(academy.id, 'nutrition', 'en'))).status).toBe(401);
            expect((await request.delete(`/api/admin/academies/${academy.id}/landing/shots`)).status).toBe(401);
        });

        test('uploads a screenshot of the right shape into the draft, with a small copy for wide screens', async () => {
            const academy = await makeAcademy();
            const res = await upload(shotUrl(academy.id, 'nutrition', 'en')).attach('file', await png(2400, 1650), 'shot.png');

            expect(res.status).toBe(200);
            const ref = res.body.draftRaw.shots.nutrition.en;
            expect(ref.key).toMatch(new RegExp(`^branding/org-${academy.id}/landing/shot-nutrition-en-.*\\.webp$`));
            expect(ref.smallKey).toMatch(/-m\.webp$/);
            expect(ref).toMatchObject({ width: 2400, height: 1650 });
            expect(res.body.draft.shots.nutrition.en.url).toContain(ref.key);
        });

        test('a phone screen has no small copy', async () => {
            const academy = await makeAcademy();
            const res = await upload(shotUrl(academy.id, 'swap', 'ar')).attach('file', await png(1170, 2532), 'shot.png');
            expect(res.status).toBe(200);
            expect(res.body.draftRaw.shots.swap.ar.smallKey).toBeUndefined();
        });

        test('rejects the wrong shape, unknown screens and languages, and non-images', async () => {
            const academy = await makeAcademy();
            const wrong = await upload(shotUrl(academy.id, 'swap', 'en')).attach('file', await png(2400, 1650), 'shot.png');
            expect(wrong.status).toBe(400);
            expect(wrong.body.message).toMatch(/needs a picture shaped 1170×2532/);
            expect((await upload(shotUrl(academy.id, 'nope', 'en')).attach('file', await png(2400, 1650), 'a.png')).status).toBe(404);
            expect((await upload(shotUrl(academy.id, 'nutrition', 'fr')).attach('file', await png(2400, 1650), 'a.png')).status).toBe(404);
            expect((await upload(shotUrl(academy.id, 'nutrition', 'en')).attach('file', Buffer.from('not an image'), 'a.png')).status).toBe(400);
            expect((await upload(shotUrl(academy.id, 'nutrition', 'en'))).status).toBe(400);
            expect((await asAdmin.get(`/api/admin/academies/${academy.id}/landing`)).body.draftRaw.shots).toBeUndefined();
        });

        test('removes one screenshot, then all of them', async () => {
            const academy = await makeAcademy();
            await upload(shotUrl(academy.id, 'nutrition', 'en')).attach('file', await png(2400, 1650), 'a.png');
            await upload(shotUrl(academy.id, 'nutrition', 'ar')).attach('file', await png(2400, 1650), 'b.png');

            const one = await asAdmin.delete(shotUrl(academy.id, 'nutrition', 'en'));
            expect(one.body.draftRaw.shots.nutrition.en).toBeUndefined();
            expect(one.body.draftRaw.shots.nutrition.ar).toBeDefined();

            const all = await asAdmin.delete(`/api/admin/academies/${academy.id}/landing/shots`);
            expect(all.status).toBe(200);
            expect(all.body.draftRaw.shots).toBeUndefined();
        });

        test('the public page only gets screenshots once published', async () => {
            const academy = await makeAcademy();
            await upload(shotUrl(academy.id, 'nutrition', 'en')).attach('file', await png(2400, 1650), 'a.png');
            expect((await request.get(`/api/academies/${academy.slug}/landing`)).body.landing.shots).toBeUndefined();

            const draft = (await asAdmin.get(`/api/admin/academies/${academy.id}/landing`)).body;
            await save(academy.id, { ...PUBLISHABLE, shots: draft.draftRaw.shots }, draft.version);
            await asAdmin.post(`/api/admin/academies/${academy.id}/landing/publish`);
            const live = await request.get(`/api/academies/${academy.slug}/landing`);
            expect(live.body.landing.shots.nutrition.en.url).toBeTruthy();
            expect(live.body.landing.shots.nutrition.en.smallUrl).toBeTruthy();
        });
    });

    test('deleting the academy removes its landing row', async () => {
        const academy = await makeAcademy();
        await save(academy.id, PUBLISHABLE, 0);
        await testPrisma.organizations.delete({ where: { id: academy.id } });
        expect(await testPrisma.organization_landing_pages.count({ where: { organization_id: academy.id } })).toBe(0);
    });
});
