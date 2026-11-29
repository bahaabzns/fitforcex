// Generates the Admin text editor's fields from the REAL landing messages (messages/en.json + ar.json, `lp.*`),
// so a new string on the landing page appears in Admin with no extra work (see docs/landing-contract.md).
//
// What an academy may re-word is decided on the server (server/src/lib/landingConfig.ts); the groups and locked
// keys below must match it. lib/landingTexts.test.js checks the generated keys against the server's rules.

/** Top-level `lp` groups an academy may edit, in page order, with their Admin labels. SEO has its own fields. */
export const TEXT_GROUPS = [
    { id: "nav", label: "Navigation" },
    { id: "hero", label: "Hero" },
    { id: "problem", label: "Before / after" },
    { id: "day", label: "A day with the product" },
    { id: "bring", label: "Bring your own content" },
    { id: "pricing", label: "Pricing" },
    { id: "faq", label: "FAQ" },
    { id: "cta", label: "Closing call to action" },
    { id: "footer", label: "Footer" },
    { id: "bar", label: "Floating contact button" },
    { id: "wa", label: "WhatsApp chat" },
];

// The plan cards fill these in themselves (an ICU plural); an academy cannot re-word them.
const LOCKED_KEYS = new Set(["pricing.seats"]);
// Free-length lists, edited as whole lists rather than by index.
export const LIST_KEYS = { "faq.items": "faq", "wa.questions": "strings" };
const LONG_TEXT_CHARS = 70;
const PLACEHOLDER = /\{([A-Za-z0-9_]+)\}/g;
const FITFORCE_MENTION = /fit\s*force|فيت\s*فورس/i;

const labelOf = (part) => part.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

function collect(node, path, fields) {
    if (typeof node === "string") {
        fields.push({ key: path.join("."), path, defaultText: node });
    } else if (Array.isArray(node)) {
        node.forEach((child, index) => collect(child, [...path, String(index)], fields));
    } else if (node && typeof node === "object") {
        Object.entries(node).forEach(([name, child]) => collect(child, [...path, name], fields));
    }
}

/** Human label for a field: "Title", "Steps 2 · Description" (the group is the accordion heading). */
function fieldLabel(path) {
    const parts = [];
    path.slice(1).forEach((part) => {
        if (!/^\d+$/.test(part)) { parts.push(labelOf(part)); return; }
        if (parts.length === 0) parts.push("Item");
        parts[parts.length - 1] = `${parts[parts.length - 1]} ${Number(part) + 1}`;
    });
    return parts.join(" · ") || labelOf(path[0]);
}

/** Names of the `{placeholders}` a default text uses. ICU plural/select messages are not editable. */
export function placeholdersOf(text) {
    return [...String(text).matchAll(PLACEHOLDER)].map((match) => match[1]);
}

/**
 * Groups of editable fields for one language: [{ id, label, fields: [{ key, label, defaultText, multiline,
 * placeholders }], lists: [{ key, kind, defaults }] }].
 */
export function buildTextGroups(lp) {
    return TEXT_GROUPS.filter(({ id }) => lp[id]).map(({ id, label }) => {
        const fields = [];
        const lists = [];
        for (const [listKey, kind] of Object.entries(LIST_KEYS)) {
            const [group, name] = listKey.split(".");
            if (group === id && Array.isArray(lp[group]?.[name])) lists.push({ key: listKey, kind, defaults: lp[group][name] });
        }
        const own = {};
        for (const [name, child] of Object.entries(lp[id])) {
            if (!Object.keys(LIST_KEYS).includes(`${id}.${name}`)) own[name] = child;
        }
        collect(own, [id], fields);
        return {
            id, label, lists,
            fields: fields.filter(({ key }) => !LOCKED_KEYS.has(key)).map((field) => ({
                key: field.key,
                label: fieldLabel(field.path),
                defaultText: field.defaultText,
                multiline: field.defaultText.length > LONG_TEXT_CHARS,
                placeholders: placeholdersOf(field.defaultText),
            })),
        };
    });
}

/**
 * Problem with `value` as an override of `field`, or null. Plain text only: no angle brackets, no braces, except
 * the default text's own `{placeholders}`, which must all be kept (the page fills them in).
 */
export function textProblem(value, field) {
    const text = value.trim();
    if (!text) return null;
    if (/[<>]/.test(text)) return "No < or > (plain text only).";
    const used = placeholdersOf(text);
    const rest = text.replace(PLACEHOLDER, "");
    if (/[{}]/.test(rest)) return field.placeholders.length ? `No { or } except ${field.placeholders.map((name) => `{${name}}`).join(", ")}.` : "No { or } (plain text only).";
    const unknown = used.filter((name) => !field.placeholders.includes(name));
    if (unknown.length) return `Unknown placeholder {${unknown[0]}}; allowed: ${field.placeholders.map((name) => `{${name}}`).join(", ") || "none"}.`;
    const missing = field.placeholders.filter((name) => !used.includes(name));
    if (missing.length) return `Keep ${missing.map((name) => `{${name}}`).join(", ")} in the text: the page fills it in.`;
    return null;
}

export const mentionsFitForce = (text) => FITFORCE_MENTION.test(String(text ?? ""));

/**
 * Completeness of one language: how many editable fields the academy has re-worded, how many fall back to a default
 * that mentions FitForce, and a per-group breakdown. Lists count as one field each.
 */
export function languageCompleteness(groups, config, locale) {
    const overrides = config.text?.[locale] ?? {};
    const lists = config.lists?.[locale] ?? {};
    const byGroup = {};
    let total = 0, filled = 0, flagged = 0;
    for (const group of groups) {
        const entry = { total: 0, filled: 0, flagged: 0 };
        for (const field of group.fields) {
            entry.total++;
            if (overrides[field.key]) entry.filled++;
            else if (mentionsFitForce(field.defaultText)) entry.flagged++;
        }
        for (const list of group.lists) {
            entry.total++;
            if (lists[list.key]) entry.filled++;
            else if (list.defaults.some((item) => mentionsFitForce(typeof item === "string" ? item : `${item.q} ${item.a}`))) entry.flagged++;
        }
        byGroup[group.id] = entry;
        total += entry.total; filled += entry.filled; flagged += entry.flagged;
    }
    return { total, filled, flagged, byGroup };
}

/** Every override that breaks the text rules: [{ locale, key, message }]. The editor blocks saving while any exist. */
export function allTextProblems(groupsByLocale, config) {
    const problems = [];
    for (const [locale, groups] of Object.entries(groupsByLocale)) {
        const overrides = config.text?.[locale] ?? {};
        for (const field of groups.flatMap((group) => group.fields)) {
            const message = overrides[field.key] ? textProblem(overrides[field.key], field) : null;
            if (message) problems.push({ locale, key: field.key, message });
        }
    }
    return problems;
}
