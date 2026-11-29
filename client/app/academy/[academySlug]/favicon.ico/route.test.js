import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

// Run with `vitest run --pool=vmThreads` (the default pool cannot load next/server). Like proxy.test.js, each test loads the
// route fresh with its own stand-in for the academy lookup, so the result does not depend on what other test files loaded.
const request = (host = 'epf.lvh.me:3000') => ({ headers: new Headers({ host }) });
const params = Promise.resolve({ academySlug: 'epf' });
const PNG = new Uint8Array([137, 80, 78, 71]).buffer;

describe('academy /favicon.ico', () => {
    let lookup;
    let GET;

    beforeEach(async () => {
        vi.resetModules();
        vi.stubEnv('NEXT_PUBLIC_ROOT_DOMAIN', 'lvh.me');
        lookup = vi.fn();
        vi.doMock('../../../../lib/academyLandingServer', () => ({ fetchAcademyFavicon: lookup }));
        ({ GET } = await import('./route.js'));
    });
    afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.doUnmock('../../../../lib/academyLandingServer'); });

    test('serves the academy\'s icon as a PNG', async () => {
        lookup.mockResolvedValue(PNG);

        const res = await GET(request(), { params });

        expect(res.status).toBe(200);
        expect(res.headers.get('content-type')).toBe('image/png');
        expect(res.headers.get('cache-control')).toMatch(/public/);
        expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array(PNG));
        expect(lookup).toHaveBeenCalledWith('epf');
    });

    test('falls back to FitForce\'s icon on the root domain (same port) when the academy has no icon', async () => {
        lookup.mockResolvedValue(null);
        const res = await GET(request(), { params });
        expect(res.status).toBe(307);
        expect(res.headers.get('location')).toBe('http://lvh.me:3000/favicon.ico');
    });

    test('uses https for a production host', async () => {
        lookup.mockResolvedValue(null);
        const res = await GET(request('epf.fitforce.app'), { params });
        expect(res.headers.get('location')).toBe('https://lvh.me/favicon.ico');
    });
});
