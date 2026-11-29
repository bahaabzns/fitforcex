// Pure edit helpers for the Admin landing editor: each returns a NEW config and drops values that become
// empty, so the draft only ever holds real overrides (the server drops them too, this keeps the form honest).

const clean = (object) => (Object.keys(object).length ? object : undefined);
const without = (object, key) => Object.fromEntries(Object.entries(object ?? {}).filter(([name]) => name !== key));

function put(config, path, value) {
    const [group, ...rest] = path;
    const next = { ...config };
    if (rest.length === 0) {
        if (value === undefined || value === "") delete next[group]; else next[group] = value;
        return next;
    }
    const child = put(config[group] ?? {}, rest, value);
    const tidy = clean(child);
    if (tidy) next[group] = tidy; else delete next[group];
    return next;
}

/** Text override for one language; an empty string removes it (back to the FitForce default). */
export function withText(config, locale, key, value) {
    const trimmed = value.trim() === "" ? "" : value;
    const texts = trimmed ? { ...(config.text?.[locale] ?? {}), [key]: trimmed } : without(config.text?.[locale], key);
    return put(config, ["text", locale], clean(texts));
}

export function withSeo(config, locale, field, value) {
    const entry = value.trim() ? { ...(config.seo?.[locale] ?? {}), [field]: value } : without(config.seo?.[locale], field);
    return put(config, ["seo", locale], clean(entry));
}

export function withTheme(config, field, value) {
    return put(config, ["theme", field], value || undefined);
}

export function withSection(config, id, visible, defaultVisible) {
    // Back on its default = no override.
    return put(config, ["sections", id], visible === defaultVisible ? undefined : visible);
}

/** `kind` + `value` of the contact link; an empty value removes the link. */
export function withContact(config, kind, value) {
    return put(config, ["links", "contact"], value.trim() ? { kind, value } : undefined);
}

export function withDemoVideo(config, value) {
    return put(config, ["links", "demoVideoId"], value.trim() || undefined);
}

/** What the server will refuse to publish for want of Arabic (kept in step with publishProblems on the server). */
export const ARABIC_REQUIRED = [
    { key: "hero.title", label: "Arabic hero title", read: (config) => config.text?.ar?.["hero.title"] },
    { key: "hero.subtitle", label: "Arabic hero subtitle", read: (config) => config.text?.ar?.["hero.subtitle"] },
    { key: "seo.description", label: "Arabic SEO description", read: (config) => config.seo?.ar?.description },
];

export function missingArabic(config) {
    return ARABIC_REQUIRED.filter(({ read }) => !read(config)?.trim()).map(({ label }) => label);
}

/** Visible Arabic/English strings that still say "FitForce" because the academy did not reword them. */
export function fitforceFallbackKeys(defaults, config, locale, keys) {
    return keys.filter((key) => !config.text?.[locale]?.[key] && /fit\s*force|فيت\s*فورس/i.test(String(defaults[key] ?? "")));
}

/** Replaces a whole list (FAQ, quick questions) for one language; `undefined` goes back to the FitForce default list. */
export function withList(config, locale, key, list) {
    const lists = { ...(config.lists?.[locale] ?? {}) };
    if (list === undefined) delete lists[key]; else lists[key] = list;
    return put(config, ["lists", locale], clean(lists));
}
