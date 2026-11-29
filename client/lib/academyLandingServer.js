import { cache } from "react";

// Server-side reads for the academy landing page. Public data only, cached briefly (the API caches too), so
// a visit never waits on more than the first uncached request. `preview` (the Admin editor's token) is
// never cached.
const API_URL = process.env.NEXT_PUBLIC_API_URL || "";
const REVALIDATE_SECONDS = 30;
const PLANS_REVALIDATE_SECONDS = 60;
const REQUEST_TIMEOUT_MS = 4000;

async function readJson(path, { preview, revalidate }) {
    try {
        const response = await fetch(`${API_URL}${path}`, {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            ...(preview ? { cache: "no-store" } : { next: { revalidate } }),
        });
        return response.ok ? await response.json() : null;
    } catch {
        return null;
    }
}

// Without object storage (local dev) the API returns /uploads/... paths served by the API itself.
const absolute = (url) => (typeof url === "string" && url.startsWith("/") ? `${API_URL}${url}` : url);

/** { academy, landing, customised, preview } for an active academy, or null (unknown, archived, API down). */
export const fetchAcademyLanding = cache(async (slug, preview) => {
    const query = preview ? `?preview=${encodeURIComponent(preview)}` : "";
    const data = await readJson(`/api/academies/${encodeURIComponent(slug)}/landing${query}`, { preview, revalidate: REVALIDATE_SECONDS });
    if (!data) return null;
    const images = Object.fromEntries(Object.entries(data.landing.images ?? {}).map(([slot, image]) => [slot, { ...image, url: absolute(image.url) }]));
    const shots = Object.fromEntries(Object.entries(data.landing.shots ?? {}).map(([shotId, perLocale]) => [shotId, Object.fromEntries(Object.entries(perLocale).map(([locale, shot]) => [locale, { ...shot, url: absolute(shot.url), ...(shot.smallUrl ? { smallUrl: absolute(shot.smallUrl) } : {}) }]))]));
    return {
        ...data,
        academy: { ...data.academy, logoUrl: absolute(data.academy.logoUrl), logoDarkUrl: absolute(data.academy.logoDarkUrl) },
        landing: { ...data.landing, ...(Object.keys(images).length ? { images } : {}), ...(Object.keys(shots).length ? { shots } : {}) },
    };
});

/**
 * The academy's own plan set and the billing periods, ready for the pricing section, or null when either
 * request failed (the section then loads them in the browser from the same academy-only URL).
 * Never reads the public plan list.
 */
export const fetchAcademyPricing = cache(async (slug) => {
    const [plans, discounts] = await Promise.all([
        readJson(`/api/academies/${encodeURIComponent(slug)}/plans`, { revalidate: PLANS_REVALIDATE_SECONDS }),
        readJson("/api/plans/billing-discounts", { revalidate: PLANS_REVALIDATE_SECONDS }),
    ]);
    return plans && discounts ? { plans, discounts } : null;
});

export const academyApiUrls = (slug) => ({
    plansUrl: `${API_URL}/api/academies/${encodeURIComponent(slug)}/plans`,
    discountsUrl: `${API_URL}/api/plans/billing-discounts`,
});

const ICON_REVALIDATE_SECONDS = 300;

/** The academy's favicon (PNG bytes), or null when it has none or it cannot be fetched: a missing tab icon is never an error. */
export async function fetchAcademyFavicon(slug) {
    const data = await fetchAcademyLanding(slug);
    const url = data?.landing.images?.favicon?.url;
    if (!url) return null;
    try {
        const response = await fetch(url, { next: { revalidate: ICON_REVALIDATE_SECONDS } });
        return response.ok ? await response.arrayBuffer() : null;
    } catch {
        return null;
    }
}
