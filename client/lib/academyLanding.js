// Pure helpers that turn an academy's landing config (see server/src/lib/landingConfig.ts) into what the
// shared landing components render: CSS tokens, merged messages, SEO. No React, no browser, no network.

const HEX = /^#[0-9a-f]{6}$/i;
const ON_ACCENT_DARK = "#06101f";
const ON_ACCENT_LIGHT = "#ffffff";

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex) => {
    const [r, g, b] = channels(hex).map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};
const toHex = (values) => `#${values.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** Accent tokens for a validated #RRGGBB accent; `soft` ends the headline gradient (accent mixed with white). */
export function accentTokens(accent) {
    if (!HEX.test(accent ?? "")) return null;
    const rgb = channels(accent);
    return {
        blue: accent.toLowerCase(),
        rgb: rgb.join(" "),
        soft: toHex(rgb.map((c) => c + (255 - c) * 0.55)),
        onBlue: contrast(accent, ON_ACCENT_DARK) >= contrast(accent, ON_ACCENT_LIGHT) ? ON_ACCENT_DARK : ON_ACCENT_LIGHT,
    };
}

/**
 * CSS that re-points the landing's tokens for one academy, or "" when nothing is customised. Only ever built
 * from values the server validated as #RRGGBB, and re-checked here, so no config text reaches the stylesheet.
 * `html .lp` outranks the page's own `.lp` token block regardless of stylesheet order.
 */
export function landingThemeCss(theme) {
    const declarations = [];
    const accent = accentTokens(theme?.accent);
    if (accent) {
        declarations.push(`--lp-blue:${accent.blue}`, `--lp-blue-rgb:${accent.rgb}`, `--lp-blue-soft:${accent.soft}`, `--lp-on-blue:${accent.onBlue}`);
    }
    if (HEX.test(theme?.background ?? "")) declarations.push(`--lp-bg:${theme.background.toLowerCase()}`);
    return declarations.length ? `html .lp{${declarations.join(";")}}` : "";
}

function setPath(target, path, value) {
    const keys = path.split(".");
    let node = target;
    for (const key of keys.slice(0, -1)) {
        if (!Object.hasOwn(node, key) || !node[key] || typeof node[key] !== "object") return; // the page does not have this text: ignore
        node = node[key];
    }
    const last = keys[keys.length - 1];
    if (Object.hasOwn(node, last) && typeof node[last] === "string") node[last] = value;
}

/**
 * `lp` messages with the academy's text laid over them. Anything the academy did not fill in keeps the
 * FitForce default in the same language; keys the page does not read are ignored.
 */
export function mergeLandingMessages(defaultLp, config, locale) {
    const lp = structuredClone(defaultLp);
    for (const [path, value] of Object.entries(config?.text?.[locale] ?? {})) {
        if (typeof value === "string" && value.trim()) setPath(lp, path, value);
    }
    const lists = config?.lists?.[locale] ?? {};
    if (Array.isArray(lists["faq.items"]) && lp.faq) lp.faq.items = lists["faq.items"];
    if (Array.isArray(lists["wa.questions"]) && lp.wa) lp.wa.questions = lists["wa.questions"];
    return lp;
}

/** Title/description/share image for the page: the academy's own, else the FitForce defaults. */
export function landingSeo(config, locale, defaultMeta, shareImage) {
    const own = config?.seo?.[locale] ?? {};
    return {
        title: own.title || defaultMeta.title,
        description: own.description || defaultMeta.description,
        image: shareImage ?? null,
    };
}

/** FAQ rich-result data; answers still written as [placeholders] are not published. */
export function faqJsonLd(items) {
    return {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: (items ?? [])
            .filter(({ a }) => !/\[[^\]]+\]/.test(a))
            .map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    };
}

/**
 * Canonical + robots for the academy landing. Every variant of the page (a draft preview, or ?lang=… which only
 * exists so Admin can preview a language) points at the base URL and is kept out of the index, so the only
 * indexable page is the academy's own root in the visitor's language.
 */
export function landingIndexing({ isPreview, lang }) {
    const isVariant = Boolean(isPreview) || lang !== undefined;
    return {
        alternates: { canonical: "/" },
        ...(isVariant ? { robots: { index: false, follow: false } } : {}),
    };
}
