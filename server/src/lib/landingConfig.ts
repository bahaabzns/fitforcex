import { contrastRatio, isHexColor } from '../modules/branding/branding.service';
import placeholders from './landingPlaceholders.json';

/**
 * The content config of an academy's landing page, and the one place that decides what is allowed in it.
 *
 * Everything is optional: an empty config is a complete page (the FitForce defaults). Anything an admin
 * enters is validated here, on save, so a stored config can always be rendered without further checks:
 *   - text is plain text only (no markup, no ICU braces, no bidi-override tricks) and size-limited;
 *   - links are https URLs, WhatsApp numbers or e-mail addresses;
 *   - colours are hex and legible on the page's dark background;
 *   - image references can only point at this academy's own landing folder;
 *   - sections can only be ids the page knows, and the frame of the page cannot be hidden.
 *
 * `text` is a sparse map keyed by the landing page's message path (the `lp.*` messages without the `lp.`
 * prefix, e.g. "hero.title"), per language. Keys that the page does not read are harmless, so the Admin
 * editor generates its fields from the real messages and new strings need no change here.
 */

// ── Sections ─────────────────────────────────────────────────────────────────────────────
// Mirrors client/lib/landingSections.js; tests/unit/landingConfig.test.ts fails if they drift apart.
export const LANDING_SECTION_IDS = [
    'nav', 'hero', 'stats', 'problem', 'day', 'app', 'bring', 'coaches', 'pricing', 'faq', 'finalCta', 'footer', 'floating',
] as const;
export type LandingSectionId = typeof LANDING_SECTION_IDS[number];
export const REQUIRED_SECTIONS: readonly LandingSectionId[] = ['nav', 'hero', 'footer'];

export const LANDING_LOCALES = ['en', 'ar'] as const;
export type LandingLocale = typeof LANDING_LOCALES[number];

// ── Limits ───────────────────────────────────────────────────────────────────────────────
export const LANDING_LIMITS = {
    textMax:         2000,
    textKeysPerLocale: 400,
    keyMax:          120,
    seoTitleMax:     70,
    seoDescriptionMax: 200,
    faqMaxItems:     20,
    faqQuestionMax:  200,
    faqAnswerMax:    2000,
    quickQuestionsMax: 8,
    quickQuestionMax: 160,
    linkMax:         500,
    emailMax:        120,
    configMaxBytes:  100_000,
} as const;

export const LANDING_IMAGE_LIMITS = {
    heroMaxBytes:    3 * 1024 * 1024,
    heroMinWidthPx:  1200,
    heroMinHeightPx: 400,
    heroOutputWidth: 2400,
    shareMaxBytes:   3 * 1024 * 1024,
    shareMinWidthPx: 600,
    shareMinHeightPx: 315,
    shareWidth:      1200,
    shareHeight:     630,
    // Browser-tab icon: square, kept as a PNG (Safari and iOS do not take WebP icons).
    faviconMinPx:    64,
    faviconSize:     512,
} as const;

export const IMAGE_SLOTS = ['hero', 'share', 'favicon'] as const;
export type ImageSlot = typeof IMAGE_SLOTS[number];

// The product screens on the landing page (client/lib/landingConfig.js LANDING_SHOTS). An academy can replace each, per
// language, with a screenshot of its own branded app. A desktop screen also keeps a smaller copy for phones.
export const SHOT_IDS = [
    'addClient', 'nutrition', 'foodDiary', 'finance', 'clients', 'phoneNutrition', 'training', 'shopping', 'swap',
    'dashboard', 'bringForms', 'bringExercises',
] as const;
export type ShotId = typeof SHOT_IDS[number];

// The size each screen is laid out for (client/lib/landingConfig.js LANDING_SHOTS). An upload must match its shape, or the
// page would stretch or crop it. The two dialog pictures only need a plausible width:height, their frame fits any.
export const SHOT_LAYOUT: Record<ShotId, { width: number; height: number; fixedShape: boolean }> = {
    addClient: { width: 2400, height: 1650, fixedShape: true },
    nutrition: { width: 2400, height: 1650, fixedShape: true },
    foodDiary: { width: 2400, height: 1650, fixedShape: true },
    finance: { width: 2400, height: 1650, fixedShape: true },
    clients: { width: 2304, height: 1440, fixedShape: true },
    dashboard: { width: 2400, height: 1440, fixedShape: true },
    phoneNutrition: { width: 1170, height: 2532, fixedShape: true },
    training: { width: 1170, height: 2532, fixedShape: true },
    shopping: { width: 1170, height: 2532, fixedShape: true },
    swap: { width: 1170, height: 2532, fixedShape: true },
    bringForms: { width: 1008, height: 528, fixedShape: false },
    bringExercises: { width: 1008, height: 528, fixedShape: false },
};
const SHOT_SHAPE_TOLERANCE = 0.04;
const DIALOG_MIN_RATIO = 1.2;
const DIALOG_MAX_RATIO = 3.2;
export const SHOT_MIN_WIDTH_PX = 400;

/** Why an uploaded picture does not fit this screen, or null. */
export function shotShapeProblem(shotId: ShotId, width: number, height: number): string | null {
    if (width < SHOT_MIN_WIDTH_PX) return `Image is too small: at least ${SHOT_MIN_WIDTH_PX}px wide`;
    const layout = SHOT_LAYOUT[shotId];
    const ratio = width / height;
    if (!layout.fixedShape) {
        return ratio >= DIALOG_MIN_RATIO && ratio <= DIALOG_MAX_RATIO ? null : 'Use a wide picture of the dialog (about 2:1)';
    }
    const expected = layout.width / layout.height;
    return Math.abs(ratio - expected) / expected <= SHOT_SHAPE_TOLERANCE
        ? null
        : `This screen needs a picture shaped ${layout.width}×${layout.height} (the one you uploaded is ${width}×${height})`;
}

/** Storage folder (under branding/) for one academy's landing images. */
export const landingImageFolder = (organizationId: string) => `org-${organizationId}/landing`;

// ── Text rules ───────────────────────────────────────────────────────────────────────────
// Which top-level `lp.*` groups an academy may re-word. SEO has its own field; `phones` / `coaches` / `demo` / `ui`
// belong to sections or labels academies do not get.
const EDITABLE_TEXT_GROUPS = new Set(['nav', 'hero', 'problem', 'day', 'bring', 'pricing', 'faq', 'cta', 'footer', 'bar', 'wa']);
// An ICU plural the plan cards fill in themselves; re-wording it could break the card, so it stays locked.
const LOCKED_TEXT_KEYS = new Set(['pricing.seats']);
// Lists of free length are edited as whole lists (see `lists`), never by index.
const LIST_KEYS = ['faq.items', 'wa.questions'] as const;
// The `{placeholders}` each default text uses (generated from client/messages/en.json by
// client/scripts/generate-landing-placeholders.mjs). An academy's wording must keep exactly these and add no other braces.
const DEFAULT_PLACEHOLDERS: Record<string, readonly string[]> = placeholders;

const KEY_PATTERN = /^[A-Za-z0-9]+(\.[A-Za-z0-9]+)*$/;
// Control characters (newline and tab excluded) and bidirectional overrides: the latter can make text read
// as something else, and an editor typing Arabic never needs them. LRM/RLM/ALM marks stay allowed.
// eslint-disable-next-line no-control-regex
const FORBIDDEN_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/;

/** Returns an error message, or null when `value` is acceptable plain text for the given message key. */
export function plainTextProblem(value: unknown, max: number, key = ''): string | null {
    if (typeof value !== 'string') return 'must be text';
    const text = value.trim();
    if (text.length === 0) return null; // empty = "use the default"; dropped by normalize
    if (text.length > max) return `is too long (max ${max} characters)`;
    if (FORBIDDEN_CHARS.test(text)) return 'contains characters that are not allowed';
    if (/[<>]/.test(text)) return 'cannot contain < or > (plain text only, no HTML)';
    const allowed = DEFAULT_PLACEHOLDERS[key] ?? [];
    const names = allowed.map(name => `{${name}}`).join(', ');
    const used = [...text.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map(match => match[1]);
    if (/[{}]/.test(text.replace(/\{([A-Za-z0-9_]+)\}/g, ''))) {
        return allowed.length ? `cannot contain { or } except ${names}` : 'cannot contain { or } (plain text only)';
    }
    const unknown = used.find(name => !allowed.includes(name));
    if (unknown) return `has an unknown placeholder {${unknown}}${allowed.length ? ` (allowed: ${names})` : ' (plain text only)'}`;
    const missing = allowed.filter(name => !used.includes(name));
    if (missing.length) return `must keep ${missing.map(name => `{${name}}`).join(', ')} — the page fills it in`;
    return null;
}

export function textKeyProblem(key: string): string | null {
    if (key.length > LANDING_LIMITS.keyMax || !KEY_PATTERN.test(key)) return 'is not a valid text key';
    if (!EDITABLE_TEXT_GROUPS.has(key.split('.')[0])) return 'is not an editable text';
    if (LOCKED_TEXT_KEYS.has(key)) return 'cannot be customised (the plan cards fill it in)';
    if (LIST_KEYS.some(list => key === list || key.startsWith(`${list}.`))) return 'is a list: edit it as a whole list';
    return null;
}

// ── Links ────────────────────────────────────────────────────────────────────────────────
export type ContactLink = { kind: 'whatsapp' | 'url' | 'email'; value: string };

/** Normalised contact link, or an error message. */
export function normalizeContact(input: unknown): { value: ContactLink } | { error: string } {
    if (!input || typeof input !== 'object') return { error: 'must be an object' };
    const { kind, value } = input as Record<string, unknown>;
    if (typeof value !== 'string') return { error: 'needs a value' };
    const raw = value.trim();
    if (kind === 'whatsapp') {
        const digits = raw.replace(/[\s\-().]/g, '').replace(/^\+/, '').replace(/^00/, '');
        return /^\d{8,15}$/.test(digits) ? { value: { kind, value: digits } } : { error: 'WhatsApp number must be 8–15 digits with the country code' };
    }
    if (kind === 'email') {
        return raw.length <= LANDING_LIMITS.emailMax && /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(raw)
            ? { value: { kind, value: raw } } : { error: 'is not a valid e-mail address' };
    }
    if (kind === 'url') {
        if (raw.length > LANDING_LIMITS.linkMax) return { error: `is too long (max ${LANDING_LIMITS.linkMax} characters)` };
        try {
            const url = new URL(raw);
            if (url.protocol !== 'https:') return { error: 'must start with https://' };
            if (url.username || url.password) return { error: 'cannot contain a username or password' };
            return { value: { kind, value: url.toString() } };
        } catch {
            return { error: 'is not a valid URL' };
        }
    }
    return { error: 'kind must be whatsapp, url or email' };
}

// ── Colours ──────────────────────────────────────────────────────────────────────────────
export const LANDING_DEFAULT_BACKGROUND = '#080d1a';
const MIN_ACCENT_CONTRAST = 3;       // accent vs the page background
const MAX_BACKGROUND_LUMINANCE_RATIO = 0.08; // the page is dark: backgrounds must be too

function relativeLuminance(hex: string): number {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// ── The config ───────────────────────────────────────────────────────────────────────────
export interface ImageRef { key: string; width: number; height: number }
export interface ShotRef extends ImageRef { smallKey?: string }

export interface LandingConfig {
    v?: 1;
    theme?:    { accent?: string; background?: string };
    sections?: Partial<Record<LandingSectionId, boolean>>;
    links?:    { contact?: ContactLink; demoVideoId?: string };
    images?:   Partial<Record<ImageSlot, ImageRef>>;
    shots?:    Partial<Record<ShotId, Partial<Record<LandingLocale, ShotRef>>>>;
    seo?:      Partial<Record<LandingLocale, { title?: string; description?: string }>>;
    text?:     Partial<Record<LandingLocale, Record<string, string>>>;
    lists?:    Partial<Record<LandingLocale, { 'faq.items'?: Array<{ q: string; a: string }>; 'wa.questions'?: string[] }>>;
}

const TOP_LEVEL_KEYS = new Set(['v', 'theme', 'sections', 'links', 'images', 'shots', 'seo', 'text', 'lists']);

/** An academy may only reference files in its own landing folder: no other academy's, no other path. */
function storedKeyProblem(key: unknown, folder: string): string | null {
    if (typeof key !== 'string' || !key.startsWith(folder) || key.includes('..') || !/^[A-Za-z0-9/_.-]+$/.test(key)) return 'must be an image uploaded for this academy';
    return null;
}
const validDimension = (value: unknown) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 10_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);

export type ValidationResult = { ok: true; config: LandingConfig } | { ok: false; errors: string[] };

/**
 * Validates and normalises a config submitted for `organizationId`. Empty values are dropped so a config only
 * ever holds real overrides. Nothing is partially accepted: any error rejects the whole config.
 */
export function validateLandingConfig(input: unknown, organizationId: string): ValidationResult {
    const errors: string[] = [];
    const fail = (path: string, message: string) => errors.push(`${path}: ${message}`);

    if (!isRecord(input)) return { ok: false, errors: ['config: must be an object'] };
    for (const key of Object.keys(input)) if (!TOP_LEVEL_KEYS.has(key)) fail(key, 'is not a known setting');
    if (input.v !== undefined && input.v !== 1) fail('v', 'must be 1');
    const config: LandingConfig = {};

    // theme ----------------------------------------------------------------------------
    if (input.theme !== undefined) {
        if (!isRecord(input.theme)) fail('theme', 'must be an object');
        else {
            const { accent, background } = input.theme;
            const theme: NonNullable<LandingConfig['theme']> = {};
            if (background !== undefined && background !== null && background !== '') {
                if (!isHexColor(background)) fail('theme.background', 'must be a #RRGGBB colour');
                else if (relativeLuminance(background) > MAX_BACKGROUND_LUMINANCE_RATIO) fail('theme.background', 'must be a dark colour (the landing page is dark)');
                else theme.background = background.toLowerCase();
            }
            if (accent !== undefined && accent !== null && accent !== '') {
                if (!isHexColor(accent)) fail('theme.accent', 'must be a #RRGGBB colour');
                else if (contrastRatio(accent, theme.background ?? LANDING_DEFAULT_BACKGROUND) < MIN_ACCENT_CONTRAST) {
                    fail('theme.accent', 'is too dark to read on the dark page — pick a lighter colour');
                } else theme.accent = accent.toLowerCase();
            }
            if (Object.keys(theme).length) config.theme = theme;
        }
    }

    // sections -------------------------------------------------------------------------
    if (input.sections !== undefined) {
        if (!isRecord(input.sections)) fail('sections', 'must be an object');
        else {
            const sections: Partial<Record<LandingSectionId, boolean>> = {};
            for (const [id, visible] of Object.entries(input.sections)) {
                if (!(LANDING_SECTION_IDS as readonly string[]).includes(id)) { fail(`sections.${id}`, 'is not a known section'); continue; }
                if (typeof visible !== 'boolean') { fail(`sections.${id}`, 'must be true or false'); continue; }
                if (!visible && (REQUIRED_SECTIONS as readonly string[]).includes(id)) { fail(`sections.${id}`, 'cannot be hidden'); continue; }
                sections[id as LandingSectionId] = visible;
            }
            if (Object.keys(sections).length) config.sections = sections;
        }
    }

    // links ----------------------------------------------------------------------------
    if (input.links !== undefined) {
        if (!isRecord(input.links)) fail('links', 'must be an object');
        else {
            const links: NonNullable<LandingConfig['links']> = {};
            if (input.links.contact !== undefined && input.links.contact !== null) {
                const result = normalizeContact(input.links.contact);
                if ('error' in result) fail('links.contact', result.error); else links.contact = result.value;
            }
            const video = input.links.demoVideoId;
            if (video !== undefined && video !== null && video !== '') {
                if (typeof video !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(video)) fail('links.demoVideoId', 'must be an 11-character YouTube video id');
                else links.demoVideoId = video;
            }
            if (Object.keys(links).length) config.links = links;
        }
    }

    // images ---------------------------------------------------------------------------
    if (input.images !== undefined) {
        if (!isRecord(input.images)) fail('images', 'must be an object');
        else {
            const images: NonNullable<LandingConfig['images']> = {};
            const folder = `branding/${landingImageFolder(organizationId)}/`;
            for (const [slot, ref] of Object.entries(input.images)) {
                if (!(IMAGE_SLOTS as readonly string[]).includes(slot)) { fail(`images.${slot}`, 'is not a known image'); continue; }
                if (ref === null || ref === undefined) continue;
                if (!isRecord(ref) || typeof ref.key !== 'string' || !Number.isInteger(ref.width) || !Number.isInteger(ref.height)) { fail(`images.${slot}`, 'must be { key, width, height }'); continue; }
                const { key, width, height } = ref as { key: string; width: number; height: number };
                // An academy may only reference files in its own landing folder: no other academy's, no other path.
                if (!key.startsWith(folder) || key.includes('..') || !/^[A-Za-z0-9/_.-]+$/.test(key)) { fail(`images.${slot}`, 'must be an image uploaded for this academy'); continue; }
                if (width < 1 || height < 1 || width > 10_000 || height > 10_000) { fail(`images.${slot}`, 'has invalid dimensions'); continue; }
                images[slot as ImageSlot] = { key, width, height };
            }
            if (Object.keys(images).length) config.images = images;
        }
    }

    // shots ----------------------------------------------------------------------------
    if (input.shots !== undefined) {
        if (!isRecord(input.shots)) fail('shots', 'must be an object');
        else {
            const shots: NonNullable<LandingConfig['shots']> = {};
            const folder = `branding/${landingImageFolder(organizationId)}/`;
            for (const [shotId, perLocale] of Object.entries(input.shots)) {
                if (!(SHOT_IDS as readonly string[]).includes(shotId)) { fail(`shots.${shotId}`, 'is not a known screenshot'); continue; }
                if (!isRecord(perLocale)) { fail(`shots.${shotId}`, 'must be an object'); continue; }
                const clean: Partial<Record<LandingLocale, ShotRef>> = {};
                for (const [locale, ref] of Object.entries(perLocale)) {
                    const where = `shots.${shotId}.${locale}`;
                    if (!(LANDING_LOCALES as readonly string[]).includes(locale)) { fail(where, 'is not a supported language'); continue; }
                    if (ref === null || ref === undefined) continue;
                    if (!isRecord(ref) || !validDimension(ref.width) || !validDimension(ref.height)) { fail(where, 'must be { key, width, height }'); continue; }
                    const keyProblem = storedKeyProblem(ref.key, folder) ?? (ref.smallKey !== undefined ? storedKeyProblem(ref.smallKey, folder) : null);
                    if (keyProblem) { fail(where, keyProblem); continue; }
                    clean[locale as LandingLocale] = {
                        key: ref.key as string, width: ref.width as number, height: ref.height as number,
                        ...(ref.smallKey !== undefined ? { smallKey: ref.smallKey as string } : {}),
                    };
                }
                if (Object.keys(clean).length) shots[shotId as ShotId] = clean;
            }
            if (Object.keys(shots).length) config.shots = shots;
        }
    }

    // seo ------------------------------------------------------------------------------
    if (input.seo !== undefined) {
        if (!isRecord(input.seo)) fail('seo', 'must be an object');
        else {
            const seo: NonNullable<LandingConfig['seo']> = {};
            for (const [locale, entry] of Object.entries(input.seo)) {
                if (!(LANDING_LOCALES as readonly string[]).includes(locale)) { fail(`seo.${locale}`, 'is not a supported language'); continue; }
                if (!isRecord(entry)) { fail(`seo.${locale}`, 'must be an object'); continue; }
                const clean: { title?: string; description?: string } = {};
                for (const [field, max] of [['title', LANDING_LIMITS.seoTitleMax], ['description', LANDING_LIMITS.seoDescriptionMax]] as const) {
                    const value = entry[field];
                    if (value === undefined || value === null) continue;
                    const problem = plainTextProblem(value, max);
                    if (problem) fail(`seo.${locale}.${field}`, problem);
                    else if ((value as string).trim()) clean[field] = (value as string).trim();
                }
                if (Object.keys(clean).length) seo[locale as LandingLocale] = clean;
            }
            if (Object.keys(seo).length) config.seo = seo;
        }
    }

    // text -----------------------------------------------------------------------------
    if (input.text !== undefined) {
        if (!isRecord(input.text)) fail('text', 'must be an object');
        else {
            const text: NonNullable<LandingConfig['text']> = {};
            for (const [locale, entries] of Object.entries(input.text)) {
                if (!(LANDING_LOCALES as readonly string[]).includes(locale)) { fail(`text.${locale}`, 'is not a supported language'); continue; }
                if (!isRecord(entries)) { fail(`text.${locale}`, 'must be an object'); continue; }
                if (Object.keys(entries).length > LANDING_LIMITS.textKeysPerLocale) { fail(`text.${locale}`, `has too many texts (max ${LANDING_LIMITS.textKeysPerLocale})`); continue; }
                const clean: Record<string, string> = {};
                for (const [key, value] of Object.entries(entries)) {
                    const keyProblem = textKeyProblem(key);
                    if (keyProblem) { fail(`text.${locale}.${key.slice(0, 40)}`, keyProblem); continue; }
                    const problem = plainTextProblem(value, LANDING_LIMITS.textMax, key);
                    if (problem) fail(`text.${locale}.${key}`, problem);
                    else if ((value as string).trim()) clean[key] = (value as string).trim();
                }
                if (Object.keys(clean).length) text[locale as LandingLocale] = clean;
            }
            if (Object.keys(text).length) config.text = text;
        }
    }

    // lists ----------------------------------------------------------------------------
    if (input.lists !== undefined) {
        if (!isRecord(input.lists)) fail('lists', 'must be an object');
        else {
            const lists: NonNullable<LandingConfig['lists']> = {};
            for (const [locale, entry] of Object.entries(input.lists)) {
                if (!(LANDING_LOCALES as readonly string[]).includes(locale)) { fail(`lists.${locale}`, 'is not a supported language'); continue; }
                if (!isRecord(entry)) { fail(`lists.${locale}`, 'must be an object'); continue; }
                const clean: NonNullable<LandingConfig['lists']>[LandingLocale] = {};
                for (const key of Object.keys(entry)) if (!(LIST_KEYS as readonly string[]).includes(key)) fail(`lists.${locale}.${key}`, 'is not an editable list');

                if (entry['faq.items'] !== undefined) {
                    const items = entry['faq.items'];
                    if (!Array.isArray(items)) fail(`lists.${locale}.faq.items`, 'must be a list');
                    else if (items.length > LANDING_LIMITS.faqMaxItems) fail(`lists.${locale}.faq.items`, `has too many questions (max ${LANDING_LIMITS.faqMaxItems})`);
                    else {
                        const faq: Array<{ q: string; a: string }> = [];
                        items.forEach((item, index) => {
                            const where = `lists.${locale}.faq.items.${index}`;
                            if (!isRecord(item)) { fail(where, 'must be { q, a }'); return; }
                            const qProblem = plainTextProblem(item.q, LANDING_LIMITS.faqQuestionMax);
                            const aProblem = plainTextProblem(item.a, LANDING_LIMITS.faqAnswerMax);
                            if (qProblem) fail(`${where}.q`, qProblem);
                            if (aProblem) fail(`${where}.a`, aProblem);
                            if (qProblem || aProblem) return;
                            const [q, a] = [String(item.q ?? '').trim(), String(item.a ?? '').trim()];
                            if (q && a) faq.push({ q, a });
                            else if (q || a) fail(where, 'needs both a question and an answer');
                        });
                        clean['faq.items'] = faq; // an empty list is meaningful: it hides the FAQ's questions
                    }
                }
                if (entry['wa.questions'] !== undefined) {
                    const questions = entry['wa.questions'];
                    if (!Array.isArray(questions)) fail(`lists.${locale}.wa.questions`, 'must be a list');
                    else if (questions.length > LANDING_LIMITS.quickQuestionsMax) fail(`lists.${locale}.wa.questions`, `has too many questions (max ${LANDING_LIMITS.quickQuestionsMax})`);
                    else {
                        const clean2: string[] = [];
                        questions.forEach((question, index) => {
                            const problem = plainTextProblem(question, LANDING_LIMITS.quickQuestionMax);
                            if (problem) fail(`lists.${locale}.wa.questions.${index}`, problem);
                            else if ((question as string).trim()) clean2.push((question as string).trim());
                        });
                        clean['wa.questions'] = clean2;
                    }
                }
                if (Object.keys(clean).length) lists[locale as LandingLocale] = clean;
            }
            if (Object.keys(lists).length) config.lists = lists;
        }
    }

    if (errors.length) return { ok: false, errors };

    if (Object.keys(config).length) config.v = 1;
    if (Buffer.byteLength(JSON.stringify(config)) > LANDING_LIMITS.configMaxBytes) {
        return { ok: false, errors: [`config: is too large (max ${LANDING_LIMITS.configMaxBytes / 1000} KB)`] };
    }
    return { ok: true, config };
}

// ── Publishing ───────────────────────────────────────────────────────────────────────────
export interface PublishProblem { code: 'contact_required' | 'arabic_hero_title' | 'arabic_hero_subtitle' | 'arabic_seo_description'; message: string }

/**
 * What must be true before a config can go live. Anything an academy leaves empty falls back to the
 * FitForce default in the same language, but these four would make the page wrong for its visitors:
 * no way to reach the academy, or Arabic that still says FitForce's headline and description.
 */
export function publishProblems(config: LandingConfig): PublishProblem[] {
    const problems: PublishProblem[] = [];
    if (!config.links?.contact) problems.push({ code: 'contact_required', message: 'Add a contact link (WhatsApp, URL or e-mail) before publishing.' });
    if (!config.text?.ar?.['hero.title']) problems.push({ code: 'arabic_hero_title', message: 'Fill in the Arabic hero title before publishing.' });
    if (!config.text?.ar?.['hero.subtitle']) problems.push({ code: 'arabic_hero_subtitle', message: 'Fill in the Arabic hero subtitle before publishing.' });
    if (!config.seo?.ar?.description) problems.push({ code: 'arabic_seo_description', message: 'Fill in the Arabic SEO description before publishing.' });
    return problems;
}

/** Storage keys of every image a config references. */
export function referencedImageKeys(config: LandingConfig | null | undefined): string[] {
    const shotKeys = Object.values(config?.shots ?? {}).flatMap(perLocale => Object.values(perLocale ?? {}).flatMap(ref => (ref ? [ref.key, ...(ref.smallKey ? [ref.smallKey] : [])] : [])));
    return [...Object.values(config?.images ?? {}).map(ref => ref.key), ...shotKeys];
}
