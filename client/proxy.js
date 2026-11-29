import { NextResponse } from 'next/server';

const ROOT_DOMAIN = process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'fitforce.app';

// Academies (white-label sign-up pages at <academy>.ROOT_DOMAIN). Off unless ACADEMIES_ENABLED=true;
// while off, this file makes no extra request and behaves exactly as it did before academies existed.
const ACADEMIES_ENABLED = process.env.ACADEMIES_ENABLED === 'true';
const API_URL = process.env.NEXT_PUBLIC_API_URL || '';
const ACADEMY_SLUG_HEADER = 'x-academy-slug';
const ACADEMY_LOOKUP_TTL_MS = 60_000;
const ACADEMY_LOOKUP_TIMEOUT_MS = 1500;
const ACADEMY_LOOKUP_MAX_ENTRIES = 2000;
// First path segments an academy host serves (the pre-login pages, and the plans/renewal page). Anything else goes to the marketing site.
const ACADEMY_PATHS = new Set(['', 'login', 'register', 'forgot-password', 'reset-password', 'check-mail', 'plans', 'favicon.ico']);

// Subdomains that are NOT coach slugs — route normally
const RESERVED = new Set(['my', 'admin', 'www', 'api', 'mail', 'smtp']);

// Local dev root domains where the incoming port must be preserved on
// subdomain redirects (see the port-setter comment below) — 'localhost' for
// plain dev, 'lvh.me' for subdomain smoke-testing (see client/.env.local).
const LOCAL_DEV_ROOT_DOMAINS = new Set(['localhost', 'lvh.me']);

// Best-effort per-process cache of "is this subdomain an academy?" answers (negative answers too:
// every workspace portal host goes through this lookup). Proxy may not keep module state between
// requests; if it doesn't, each request simply asks the API, which caches on its side as well.
const academyLookupCache = new Map();

/**
 * Asks the API whether `slug` is an active academy. Fails open: any error answers `false`, so the
 * request falls through to today's workspace-portal behaviour and an API blip can never take a
 * trainee portal down. Errors are not cached.
 */
async function isAcademySubdomain(slug) {
    const cached = academyLookupCache.get(slug);
    if (cached && cached.expiresAt > Date.now()) return cached.isAcademy;

    try {
        const res = await fetch(`${API_URL}/api/academies/${encodeURIComponent(slug)}`, {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(ACADEMY_LOOKUP_TIMEOUT_MS),
        });
        if (res.status !== 200 && res.status !== 404) return false;
        if (academyLookupCache.size >= ACADEMY_LOOKUP_MAX_ENTRIES) academyLookupCache.clear();
        academyLookupCache.set(slug, { isAcademy: res.status === 200, expiresAt: Date.now() + ACADEMY_LOOKUP_TTL_MS });
        return res.status === 200;
    } catch {
        return false;
    }
}

function routeAcademyRequest(request, slug, pathname) {
    // Dev-server internals (HMR etc.) must reach Next untouched.
    if (pathname.startsWith('/_next')) return NextResponse.next();

    const firstSegment = pathname.split('/')[1] || '';
    if (!ACADEMY_PATHS.has(firstSegment)) {
        // An academy host only serves its sign-up/login pages; send everything else to the marketing site.
        const url = request.nextUrl.clone();
        url.hostname = ROOT_DOMAIN;
        url.port = LOCAL_DEV_ROOT_DOMAINS.has(ROOT_DOMAIN) ? url.port : '';
        url.pathname = '/';
        url.search = '';
        return NextResponse.redirect(url);
    }

    // Force http: so the internal proxy hits http://localhost:3000 (not https).
    const url = request.nextUrl.clone();
    url.protocol = 'http:';
    url.pathname = `/academy/${slug}${pathname === '/' ? '' : pathname}`;
    // Lets the root layout know this is an academy page (no third-party trackers there). Set here, from the
    // verified host, so a visitor's own header is overwritten.
    const forwardedHeaders = new Headers(request.headers);
    forwardedHeaders.set(ACADEMY_SLUG_HEADER, slug);
    // ?lang=en|ar shows the page in that language (the Admin landing preview uses it); next-intl reads this header.
    const requestedLang = request.nextUrl.searchParams.get('lang');
    if (requestedLang === 'en' || requestedLang === 'ar') forwardedHeaders.set('x-next-intl-locale', requestedLang);
    return NextResponse.rewrite(url, { request: { headers: forwardedHeaders } });
}

export async function proxy(request) {
    const host = request.headers.get('host') || '';
    const hostname = host.split(':')[0]; // strip port if present

    // Only act on subdomains of ROOT_DOMAIN
    if (hostname !== ROOT_DOMAIN && !hostname.endsWith(`.${ROOT_DOMAIN}`)) {
        return NextResponse.next();
    }

    const subdomain = hostname.endsWith(`.${ROOT_DOMAIN}`)
        ? hostname.slice(0, -(ROOT_DOMAIN.length + 1))
        : '';

    const { pathname } = request.nextUrl;

    // /favicon.ico reaches this proxy on purpose (see `config`): an academy host serves its own icon there. Every other host
    // (root, my., admin., workspace portals, unknown) goes straight on to the static file exactly as before.
    if (pathname === '/favicon.ico') {
        if (ACADEMIES_ENABLED && subdomain && !RESERVED.has(subdomain) && await isAcademySubdomain(subdomain)) {
            return routeAcademyRequest(request, subdomain, pathname);
        }
        return NextResponse.next();
    }

    // Root domain (fitforce.app) — marketing + auth paths stay here;
    // workspace routes (/{slug}/...) redirect to my.ROOT_DOMAIN
    if (!subdomain) {
        const firstSegment = pathname.split('/')[1] || '';
        const PUBLIC_ROOT_SEGMENTS = new Set([
            '', 'login', 'register', 'forgot-password', 'reset-password',
            'check-mail', 'verify-email-required', 'portal', 'admin', 'api',
            'privacy', 'delete-account', 'about', 'contact', 'refund-policy',
            'delivery-policy',
        ]);
        if (firstSegment && !PUBLIC_ROOT_SEGMENTS.has(firstSegment)) {
            const url = request.nextUrl.clone();
            // Use hostname + port setters, not `url.host = ...`: the WHATWG
            // host setter only overwrites the port if the new value contains
            // an explicit ":port", so it would silently keep whatever port
            // was on the incoming request (e.g. an internal 3000 behind the
            // reverse proxy) and leak it into the production redirect.
            url.hostname = `my.${ROOT_DOMAIN}`;
            url.port = LOCAL_DEV_ROOT_DOMAINS.has(ROOT_DOMAIN) ? url.port : '';
            return NextResponse.redirect(url);
        }
        return NextResponse.next();
    }

    // Block /admin on non-admin subdomains → redirect to admin.ROOT_DOMAIN
    if (pathname.startsWith('/admin') && subdomain !== 'admin') {
        const url = request.nextUrl.clone();
        url.hostname = `admin.${ROOT_DOMAIN}`;
        url.port = LOCAL_DEV_ROOT_DOMAINS.has(ROOT_DOMAIN) ? url.port : '';
        return NextResponse.redirect(url);
    }

    // admin subdomain: serve clean URLs without the /admin prefix
    if (subdomain === 'admin') {
        if (pathname.startsWith('/admin')) {
            return new NextResponse(null, { status: 404 });
        }
        if (!pathname.startsWith('/api')) {
            // Rewrite /login → /admin/login so Next.js serves the admin routes.
            // Force http: so the internal proxy hits http://localhost:3000
            // instead of https://localhost:3000 (EPROTO — port 3000 is plain HTTP).
            const url = request.nextUrl.clone();
            url.protocol = 'http:';
            url.pathname = `/admin${pathname === '/' ? '' : pathname}`;
            return NextResponse.rewrite(url);
        }
        return NextResponse.next();
    }

    // Other reserved subdomains (my, api …) — pass through normally
    if (RESERVED.has(subdomain)) {
        return NextResponse.next();
    }

    // Academy subdomain (e.g. epf.fitforce.app) → branded sign-up/login pages. Slugs of academies
    // and workspaces share one namespace (server/src/lib/slugRegistry.ts), so a host is never both.
    if (ACADEMIES_ENABLED && await isAcademySubdomain(subdomain)) {
        return routeAcademyRequest(request, subdomain, pathname);
    }

    // Coach slug subdomain (e.g. pola.fitforce.app) → client portal
    // Already under /portal — pass through (handles post-login navigation)
    if (pathname.startsWith('/portal')) {
        return NextResponse.next();
    }

    // Rewrite root and any other path to /portal/[coachSlug][path].
    // Force http: so the internal proxy hits http://localhost:3000 (not https).
    const url = request.nextUrl.clone();
    url.protocol = 'http:';
    url.pathname = `/portal/${subdomain}${pathname === '/' ? '' : pathname}`;
    return NextResponse.rewrite(url);
}

export const config = {
    // Run on all paths except Next.js internals and static files. The trailing
    // `.*\\.[\\w]+$` also skips public/ assets (e.g. /ff_logo_main.svg) so the
    // coach-slug rewrite below doesn't turn them into /portal/{slug}/... 404s.
    // /favicon.ico is its own entry (entries are OR'd) so the exclusion below does not hide it from the academy-host rule.
    matcher: ['/favicon.ico', '/((?!_next/static|_next/image|favicon.ico|.*\\.[\\w]+$).*)'],
};
