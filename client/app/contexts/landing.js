'use client';
import { createContext, useContext, useMemo } from 'react';
import { DEMO_VIDEO_ID, WHATSAPP_URL, whatsappLink } from '@/lib/landingConfig';
import { defaultVisibility } from '@/lib/landingSections';

// Everything on the landing page that is not translated copy and is not the same for every page that
// renders it. The main FitForce landing page renders with DEFAULT_LANDING_CONTENT — exactly the values the
// sections used to hard-code — so it is unchanged. An academy page passes overrides.
//
// Text is NOT here: sections read their copy from `lp.*` messages, and an academy's text overrides are
// merged into those messages (see docs/landing-contract.md).

const API_URL = process.env.NEXT_PUBLIC_API_URL;

export const DEFAULT_LANDING_CONTENT = {
    // 'fitforce' = the main marketing page; 'academy' = a partner's page.
    variant: 'fitforce',

    brand: {
        name: 'FitForce',
        // `external` logos (an academy's upload on object storage) render with a plain <img>; the bundled
        // FitForce logo keeps using next/image.
        logo: { src: '/blue_white.png', external: false },
        homeHref: '/',
        // "Powered by FitForce" credit in the footer, for pages that are not FitForce's own.
        poweredBy: false,
    },

    // Section id -> visible. LandingPage renders the registry in lib/landingSections.js filtered by this.
    sections: defaultVisibility(),

    // The contact channel behind the WhatsApp / contact buttons. `enabled: false` removes every one of them.
    // `chat` = the quick-questions popover (WhatsApp only); otherwise the floating button is a plain link.
    contact: {
        enabled: true,
        // 'whatsapp' | 'url' | 'email': decides the icon, colour and label of every contact button.
        kind: 'whatsapp',
        chat: true,
        url: WHATSAPP_URL,
        hrefForText: whatsappLink,
    },

    // Hero artwork: null keeps the product screenshots; { src, alt } replaces them with one image.
    heroImage: null,

    // Per-screen replacements for the product screenshots: { [shotId]: { [locale]: { src, small } } }. Empty = FitForce's own.
    shots: {},

    // YouTube id of the demo video, or null to drop the "Watch the demo" button.
    demoVideoId: DEMO_VIDEO_ID,

    pricing: {
        plansUrl: `${API_URL}/api/plans`,
        discountsUrl: `${API_URL}/api/plans/billing-discounts`,
        // Plans and billing periods already fetched on the server: render them immediately, no skeleton.
        initial: null,
    },

    // Prefix for footer links to FitForce's legal pages ('' = same host; an academy page points them at the root domain).
    legalBase: '',

    // Where the "Go to dashboard" call to action goes for a signed-in coach.
    dashboardHref: (workspaceSlug) => `/${workspaceSlug}/dashboard`,
};

const LandingContentContext = createContext(DEFAULT_LANDING_CONTENT);

/** Shallow-merges one level deep, so `contact: { enabled: false }` does not drop `url`. */
function mergeContent(overrides) {
    if (!overrides) return DEFAULT_LANDING_CONTENT;
    const merged = { ...DEFAULT_LANDING_CONTENT };
    for (const [key, value] of Object.entries(overrides)) {
        const base = DEFAULT_LANDING_CONTENT[key];
        const isPlainObject = value && typeof value === 'object' && !Array.isArray(value);
        merged[key] = isPlainObject && base && typeof base === 'object' && !Array.isArray(base) ? { ...base, ...value } : value;
    }
    return merged;
}

export function LandingContentProvider({ value, children }) {
    const merged = useMemo(() => mergeContent(value), [value]);
    return <LandingContentContext.Provider value={merged}>{children}</LandingContentContext.Provider>;
}

export function useLandingContent() {
    return useContext(LandingContentContext);
}
