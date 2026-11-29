import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

// Run with `vitest run --pool=vmThreads` on this machine (the default pool cannot load next/server).
// proxy.js reads its configuration at import time, so each test sets the env first and re-imports it.
async function loadProxy({ academiesEnabled }) {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_ROOT_DOMAIN', 'lvh.me');
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
    vi.stubEnv('ACADEMIES_ENABLED', academiesEnabled ? 'true' : 'false');
    return (await import('./proxy.js')).proxy;
}

function requestTo(host, path = '/') {
    return new NextRequest(`http://${host}:3000${path}`, { headers: { host: `${host}:3000` } });
}

const rewriteTarget = (res) => res.headers.get('x-middleware-rewrite');
const isPassThrough = (res) => res.headers.get('x-middleware-next') === '1';

function mockAcademyLookup(statusBySlug) {
    return vi.fn(async (url) => {
        const slug = decodeURIComponent(String(url).split('/api/academies/')[1]);
        const status = statusBySlug[slug] ?? 404;
        return new Response(status === 200 ? '{}' : '{"error":"Academy not found"}', { status });
    });
}

describe('proxy — academy hosts', () => {
    beforeEach(() => { vi.restoreAllMocks(); });
    afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

    test('with the feature off it never calls the API and treats the host as a workspace portal', async () => {
        const fetchMock = mockAcademyLookup({ epf: 200 });
        vi.stubGlobal('fetch', fetchMock);
        const proxy = await loadProxy({ academiesEnabled: false });

        const res = await proxy(requestTo('epf.lvh.me', '/login'));

        expect(fetchMock).not.toHaveBeenCalled();
        expect(rewriteTarget(res)).toContain('/portal/epf/login');
    });

    test('an academy host rewrites its sign-up pages to /academy/<slug>/…', async () => {
        vi.stubGlobal('fetch', mockAcademyLookup({ epf: 200 }));
        const proxy = await loadProxy({ academiesEnabled: true });

        expect(rewriteTarget(await proxy(requestTo('epf.lvh.me', '/')))).toMatch(/\/academy\/epf$/);
        expect(rewriteTarget(await proxy(requestTo('epf.lvh.me', '/login')))).toContain('/academy/epf/login');
        expect(rewriteTarget(await proxy(requestTo('epf.lvh.me', '/register')))).toContain('/academy/epf/register');
        expect(rewriteTarget(await proxy(requestTo('epf.lvh.me', '/forgot-password')))).toContain('/academy/epf/forgot-password');
        expect(rewriteTarget(await proxy(requestTo('epf.lvh.me', '/plans')))).toContain('/academy/epf/plans');
    });

    test('?lang=en|ar on an academy host sets only the request locale header, never a cookie', async () => {
        vi.stubGlobal('fetch', mockAcademyLookup({ epf: 200 }));
        const proxy = await loadProxy({ academiesEnabled: true });

        for (const lang of ['en', 'ar']) {
            const res = await proxy(requestTo('epf.lvh.me', `/?lang=${lang}`));
            expect(res.headers.get('x-middleware-request-x-next-intl-locale')).toBe(lang);
            expect(res.headers.get('set-cookie')).toBeNull();
            expect(res.cookies.getAll()).toEqual([]);
        }
    });

    test('an unsupported ?lang is ignored, and a visitor cannot forge the academy header', async () => {
        vi.stubGlobal('fetch', mockAcademyLookup({ epf: 200 }));
        const proxy = await loadProxy({ academiesEnabled: true });

        const junk = await proxy(requestTo('epf.lvh.me', '/?lang=fr'));
        expect(junk.headers.get('x-middleware-request-x-next-intl-locale')).toBeNull();

        const forged = new NextRequest('http://epf.lvh.me:3000/', { headers: { host: 'epf.lvh.me:3000', 'x-academy-slug': 'someone-else' } });
        expect((await proxy(forged)).headers.get('x-middleware-request-x-academy-slug')).toBe('epf');
    });

    test('/favicon.ico only changes behaviour on an academy host; every other host passes straight through', async () => {
        vi.stubGlobal('fetch', mockAcademyLookup({ epf: 200 }));
        const proxy = await loadProxy({ academiesEnabled: true });

        for (const host of ['lvh.me', 'my.lvh.me', 'admin.lvh.me', 'pola.lvh.me', 'unknown.lvh.me']) {
            expect(isPassThrough(await proxy(requestTo(host, '/favicon.ico'))), host).toBe(true);
        }
    });

    test('the proxy is matched on /favicon.ico (otherwise the academy icon route is never reached)', async () => {
        vi.resetModules();
        vi.stubEnv('NEXT_PUBLIC_ROOT_DOMAIN', 'lvh.me');
        const { config } = await import('./proxy.js');
        expect(config.matcher).toContain('/favicon.ico');
    });

    test('the academy host serves its own /favicon.ico instead of redirecting it to the marketing site', async () => {
        vi.stubGlobal('fetch', mockAcademyLookup({ epf: 200 }));
        const proxy = await loadProxy({ academiesEnabled: true });

        expect(rewriteTarget(await proxy(requestTo('epf.lvh.me', '/favicon.ico')))).toContain('/academy/epf/favicon.ico');
    });

    test('an academy host sends everything else (portal, dashboard, admin…) to the marketing site', async () => {
        vi.stubGlobal('fetch', mockAcademyLookup({ epf: 200 }));
        const proxy = await loadProxy({ academiesEnabled: true });

        for (const path of ['/portal/home', '/my-workspace/dashboard', '/billing']) {
            const res = await proxy(requestTo('epf.lvh.me', path));
            expect(res.status).toBe(307);
            const location = new URL(res.headers.get('location'));
            expect(location.hostname).toBe('lvh.me');
            expect(location.pathname).toBe('/');
        }
    });

    test('dev-server internals on an academy host pass straight through', async () => {
        vi.stubGlobal('fetch', mockAcademyLookup({ epf: 200 }));
        const proxy = await loadProxy({ academiesEnabled: true });

        expect(isPassThrough(await proxy(requestTo('epf.lvh.me', '/_next/webpack-hmr')))).toBe(true);
    });

    test('a workspace subdomain that is not an academy keeps today’s portal behaviour', async () => {
        vi.stubGlobal('fetch', mockAcademyLookup({ epf: 200 }));
        const proxy = await loadProxy({ academiesEnabled: true });

        expect(rewriteTarget(await proxy(requestTo('pola.lvh.me', '/login')))).toContain('/portal/pola/login');
        expect(isPassThrough(await proxy(requestTo('pola.lvh.me', '/portal/home')))).toBe(true);
    });

    test('when the lookup fails the request falls back to the portal and the failure is not cached', async () => {
        const fetchMock = vi.fn()
            .mockRejectedValueOnce(new Error('API down'))
            .mockResolvedValueOnce(new Response('{}', { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);
        const proxy = await loadProxy({ academiesEnabled: true });

        expect(rewriteTarget(await proxy(requestTo('epf.lvh.me', '/login')))).toContain('/portal/epf/login');
        expect(rewriteTarget(await proxy(requestTo('epf.lvh.me', '/login')))).toContain('/academy/epf/login');
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    test('a server error from the API is treated as "unknown", not as "not an academy"', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })));
        const proxy = await loadProxy({ academiesEnabled: true });

        expect(rewriteTarget(await proxy(requestTo('epf.lvh.me', '/login')))).toContain('/portal/epf/login');
    });

    test('answers (including "not an academy") are cached so repeat requests do not hit the API', async () => {
        const fetchMock = mockAcademyLookup({ epf: 200 });
        vi.stubGlobal('fetch', fetchMock);
        const proxy = await loadProxy({ academiesEnabled: true });

        await proxy(requestTo('epf.lvh.me', '/login'));
        await proxy(requestTo('epf.lvh.me', '/register'));
        await proxy(requestTo('pola.lvh.me', '/login'));
        await proxy(requestTo('pola.lvh.me', '/login'));

        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    test('reserved subdomains, the admin host and the root domain never trigger a lookup', async () => {
        const fetchMock = mockAcademyLookup({ epf: 200 });
        vi.stubGlobal('fetch', fetchMock);
        const proxy = await loadProxy({ academiesEnabled: true });

        expect(isPassThrough(await proxy(requestTo('my.lvh.me', '/test/dashboard')))).toBe(true);
        expect(rewriteTarget(await proxy(requestTo('admin.lvh.me', '/login')))).toContain('/admin/login');
        expect(isPassThrough(await proxy(requestTo('lvh.me', '/')))).toBe(true);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    test('the lookup URL-encodes the subdomain it sends to the API', async () => {
        const fetchMock = mockAcademyLookup({});
        vi.stubGlobal('fetch', fetchMock);
        const proxy = await loadProxy({ academiesEnabled: true });

        await proxy(requestTo('some-slug.lvh.me', '/'));

        expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/api/academies/some-slug');
    });
});
