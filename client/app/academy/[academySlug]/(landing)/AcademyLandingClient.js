"use client";

import { useMemo } from "react";
import { NextIntlClientProvider } from "next-intl";
import LandingPage from "@/app/components/lp/LandingPage";
import { resolveVisibility } from "@/lib/landingSections";

const FITFORCE_LOGO = { src: "/blue_white.png", external: false };

/** The contact channel behind every contact button; no link at all means no contact buttons. */
function contactFor(link) {
    if (!link) return { enabled: false, kind: "url", chat: false, url: "", hrefForText: () => "" };
    if (link.kind === "whatsapp") {
        const base = `https://wa.me/${link.value}`;
        return { enabled: true, kind: "whatsapp", chat: true, url: base, hrefForText: (text) => `${base}?text=${encodeURIComponent(text)}` };
    }
    if (link.kind === "email") {
        const base = `mailto:${link.value}`;
        return { enabled: true, kind: "email", chat: false, url: base, hrefForText: (text) => `${base}?body=${encodeURIComponent(text)}` };
    }
    return { enabled: true, kind: "url", chat: false, url: link.value, hrefForText: () => link.value };
}

// The academy's own screenshots, in the shape the landing's screenshot component reads.
function shotOverrides(shots) {
    const overrides = {};
    for (const [shotId, perLocale] of Object.entries(shots ?? {})) {
        overrides[shotId] = Object.fromEntries(Object.entries(perLocale).map(([locale, shot]) => [locale, { src: shot.url, small: shot.smallUrl ?? null }]));
    }
    return overrides;
}

// "Go to dashboard" lives on the coach app host (my.<root>), not on the academy host.
function coachDashboardHref(workspaceSlug) {
    const { protocol, host } = window.location;
    const root = host.split(".").slice(1).join(".");
    return `${protocol}//my.${root}/${workspaceSlug}/dashboard`;
}

/**
 * The academy's landing page: the shared FitForce landing components, rendered with the academy's content.
 * Everything arrives already resolved by the server (merged messages, public image URLs, plans), so the
 * first paint is the finished page.
 */
export default function AcademyLandingClient({ locale, lpMessages, academy, config, pricing, marketingBase }) {
    const content = useMemo(() => ({
        variant: "academy",
        brand: {
            name: academy.name,
            logo: academy.logoUrl ? { src: academy.logoUrl, external: true } : FITFORCE_LOGO,
            homeHref: "/",
            poweredBy: true,
        },
        sections: resolveVisibility(config.sections),
        contact: contactFor(config.links?.contact),
        heroImage: config.images?.hero ? { src: config.images.hero.url, width: config.images.hero.width, height: config.images.hero.height, alt: "" } : null,
        demoVideoId: config.links?.demoVideoId ?? null,
        shots: shotOverrides(config.shots),
        pricing,
        legalBase: marketingBase,
        dashboardHref: coachDashboardHref,
    }), [academy, config, pricing, marketingBase]);

    // The landing only reads `lp.*`, so the nested provider carries just that namespace.
    return (
        <NextIntlClientProvider locale={locale} messages={{ lp: lpMessages }}>
            <LandingPage content={content} />
        </NextIntlClientProvider>
    );
}
