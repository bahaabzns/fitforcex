import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    LANDING_SECTION_IDS, REQUIRED_SECTIONS, SHOT_IDS, SHOT_LAYOUT, landingImageFolder, shotShapeProblem, normalizeContact, plainTextProblem, publishProblems,
    referencedImageKeys, textKeyProblem, validateLandingConfig, type LandingConfig,
} from '../../src/lib/landingConfig';

const ORG = 'org1';
const folder = `branding/${landingImageFolder(ORG)}`;
const ok = (input: unknown) => {
    const result = validateLandingConfig(input, ORG);
    if (!result.ok) throw new Error(result.errors.join('; '));
    return result.config;
};
const errors = (input: unknown) => {
    const result = validateLandingConfig(input, ORG);
    return result.ok ? [] : result.errors;
};

describe('section ids stay in step with the client registry', () => {
    const source = readFileSync(join(__dirname, '../../../client/lib/landingSections.js'), 'utf8');
    const clientIds = [...source.matchAll(/\{\s*id:\s*"(\w+)"/g)].map(m => m[1]);
    const clientRequired = [...source.matchAll(/\{\s*id:\s*"(\w+)"[^}]*?required:\s*true/g)].map(m => m[1]);

    test('same ids in the same order', () => expect([...LANDING_SECTION_IDS]).toEqual(clientIds));
    test('same required sections', () => expect([...REQUIRED_SECTIONS].sort()).toEqual(clientRequired.sort()));
});

describe('plain text', () => {
    test.each(['<b>hi</b>', 'a > b', 'x{y}', '{{count}}', 'bad‮text', 'nul\u0000'])('rejects %j', value => {
        expect(plainTextProblem(value, 100)).not.toBeNull();
    });
    test('accepts Arabic, emoji, newlines and bidi marks', () => {
        expect(plainTextProblem('مرحبا 👋\nسطر ثان‏', 100)).toBeNull();
    });
    test('empty is fine (means "use the default")', () => expect(plainTextProblem('   ', 10)).toBeNull());
    test('enforces the length limit and type', () => {
        expect(plainTextProblem('x'.repeat(11), 10)).toMatch(/too long/);
        expect(plainTextProblem(5, 10)).toMatch(/text/);
    });
    test('a text must keep its own placeholders and may add no other braces', () => {
        expect(plainTextProblem('© {year} Academy', 100, 'footer.rights')).toBeNull();
        expect(plainTextProblem('© Academy', 100, 'footer.rights')).toMatch(/must keep {year}/);
        expect(plainTextProblem('© {name}', 100, 'footer.rights')).toMatch(/unknown placeholder/);
        expect(plainTextProblem('© {year} {', 100, 'footer.rights')).toMatch(/except {year}/);
        expect(plainTextProblem('© {year}', 100, 'hero.title')).toMatch(/unknown placeholder/);
        expect(plainTextProblem('Up to {count} clients', 100, 'pricing.upTo')).toBeNull();
        expect(plainTextProblem('Billed {amount}', 100, 'pricing.billedEvery')).toMatch(/must keep {months}/);
    });
});

describe('text keys', () => {
    test.each(['hero.title', 'faq.title', 'footer.rights', 'cta.title'])('allows %s', key => expect(textKeyProblem(key)).toBeNull());
    test.each(['coaches.title', 'phones.x', '__proto__', 'hero..title', 'pricing.seats', 'faq.items', 'faq.items.0.q', 'wa.questions.1', 'hero.title<'])('rejects %s', key => {
        expect(textKeyProblem(key)).not.toBeNull();
    });
});

describe('contact link', () => {
    test('normalises a WhatsApp number', () => {
        expect(normalizeContact({ kind: 'whatsapp', value: '+20 100-123 4567' })).toEqual({ value: { kind: 'whatsapp', value: '201001234567' } });
        expect(normalizeContact({ kind: 'whatsapp', value: '00201001234567' })).toEqual({ value: { kind: 'whatsapp', value: '201001234567' } });
    });
    test('rejects short numbers, http, javascript:, credentials and bad e-mail', () => {
        for (const bad of [
            { kind: 'whatsapp', value: '123' }, { kind: 'url', value: 'http://a.com' }, { kind: 'url', value: 'javascript:alert(1)' },
            { kind: 'url', value: 'https://u:p@a.com' }, { kind: 'email', value: 'a@b' }, { kind: 'sms', value: '1' }, null,
        ]) expect(normalizeContact(bad)).toHaveProperty('error');
    });
    test('accepts https and e-mail', () => {
        expect(normalizeContact({ kind: 'url', value: 'https://wa.me/201' })).toHaveProperty('value');
        expect(normalizeContact({ kind: 'email', value: 'hi@academy.com' })).toHaveProperty('value');
    });
});

describe('validateLandingConfig', () => {
    test('empty config is valid and stays empty', () => expect(ok({})).toEqual({}));

    test('drops empty values so only real overrides are stored', () => {
        expect(ok({ text: { en: { 'hero.title': '  ', 'hero.subtitle': 'Hi ' } }, theme: { accent: '' }, seo: { en: { title: '' } } }))
            .toEqual({ v: 1, text: { en: { 'hero.subtitle': 'Hi' } } });
    });

    test('rejects unknown top-level keys and non-objects', () => {
        expect(errors({ html: '<script>' })[0]).toMatch(/html/);
        expect(errors('x')).toHaveLength(1);
        expect(errors([])).toHaveLength(1);
    });

    test('never accepts partially: one bad field rejects the whole config', () => {
        expect(validateLandingConfig({ text: { en: { 'hero.title': 'Fine', 'hero.subtitle': '<i>' } } }, ORG).ok).toBe(false);
    });

    describe('theme', () => {
        test('accepts a light accent on the default dark page', () => expect(ok({ theme: { accent: '#FF8800' } }).theme).toEqual({ accent: '#ff8800' }));
        test('rejects an accent that cannot be read on the dark page', () => expect(errors({ theme: { accent: '#111111' } })[0]).toMatch(/too dark/));
        test('rejects non-hex and non-dark backgrounds', () => {
            expect(errors({ theme: { accent: 'red' } })[0]).toMatch(/#RRGGBB/);
            expect(errors({ theme: { background: '#ffffff' } })[0]).toMatch(/dark/);
        });
        test('judges the accent against the chosen background', () => {
            expect(ok({ theme: { background: '#000000', accent: '#4d4dff' } }).theme?.accent).toBe('#4d4dff');
        });
    });

    describe('sections', () => {
        test('can hide optional sections', () => expect(ok({ sections: { faq: false, stats: true } }).sections).toEqual({ faq: false, stats: true }));
        test('cannot hide the frame, or name unknown sections', () => {
            expect(errors({ sections: { hero: false } })[0]).toMatch(/cannot be hidden/);
            expect(errors({ sections: { nav: false } })).toHaveLength(1);
            expect(errors({ sections: { nope: true } })[0]).toMatch(/not a known section/);
            expect(errors({ sections: { faq: 'no' } })[0]).toMatch(/true or false/);
        });
    });

    describe('links', () => {
        test('validates the video id', () => {
            expect(ok({ links: { demoVideoId: 'dQw4w9WgXcQ' } }).links?.demoVideoId).toBe('dQw4w9WgXcQ');
            expect(errors({ links: { demoVideoId: 'x" onload="y' } })).toHaveLength(1);
        });
    });

    describe('images', () => {
        const ref = (key: string) => ({ key, width: 2400, height: 1200 });
        test('accepts this academy\'s own landing images', () => {
            expect(ok({ images: { hero: ref(`${folder}/hero-1.webp`) } }).images?.hero?.key).toBe(`${folder}/hero-1.webp`);
        });
        test('rejects other academies\' files, other folders, traversal and unknown slots', () => {
            for (const key of ['branding/org2/landing/hero.webp', 'branding/org1/logo.webp', `${folder}/../../x.webp`, 'https://evil.com/x.webp', `${folder}/a b.webp`]) {
                expect(errors({ images: { hero: ref(key) } })).toHaveLength(1);
            }
            expect(errors({ images: { banner: ref(`${folder}/x.webp`) } })[0]).toMatch(/not a known image/);
        });
        test('rejects absurd dimensions', () => expect(errors({ images: { hero: { key: `${folder}/x.webp`, width: 0, height: 5 } } })).toHaveLength(1));
    });

    describe('seo', () => {
        test('limits length per field and language', () => {
            expect(errors({ seo: { en: { title: 'x'.repeat(71) } } })[0]).toMatch(/too long/);
            expect(errors({ seo: { fr: { title: 'x' } } })[0]).toMatch(/not a supported language/);
            expect(ok({ seo: { ar: { description: 'وصف' } } }).seo?.ar?.description).toBe('وصف');
        });
    });

    describe('text', () => {
        test('rejects locked, list and unknown keys', () => {
            expect(errors({ text: { en: { 'pricing.seats': 'x' } } })).toHaveLength(1);
            expect(errors({ text: { en: { 'faq.items': 'x' } } })).toHaveLength(1);
            expect(errors({ text: { en: { 'coaches.title': 'x' } } })).toHaveLength(1);
        });
        test('limits the number of keys per language', () => {
            const many = Object.fromEntries(Array.from({ length: 401 }, (_, i) => [`hero.k${i}`, 'x']));
            expect(errors({ text: { en: many } })[0]).toMatch(/too many/);
        });
    });

    describe('lists', () => {
        test('stores FAQ and quick questions, trimmed', () => {
            const config = ok({ lists: { en: { 'faq.items': [{ q: ' Q? ', a: ' A ' }], 'wa.questions': [' hi ', ''] } } });
            expect(config.lists?.en).toEqual({ 'faq.items': [{ q: 'Q?', a: 'A' }], 'wa.questions': ['hi'] });
        });
        test('an empty FAQ list is kept (it means: no questions)', () => {
            expect(ok({ lists: { en: { 'faq.items': [] } } }).lists?.en?.['faq.items']).toEqual([]);
        });
        test('rejects half-filled items, markup, too many items and unknown lists', () => {
            expect(errors({ lists: { en: { 'faq.items': [{ q: 'Q', a: '' }] } } })[0]).toMatch(/both/);
            expect(errors({ lists: { en: { 'faq.items': [{ q: '<b>', a: 'A' }] } } })).toHaveLength(1);
            expect(errors({ lists: { en: { 'faq.items': Array(21).fill({ q: 'q', a: 'a' }) } } })[0]).toMatch(/too many/);
            expect(errors({ lists: { en: { 'hero.bullets': [] } } })[0]).toMatch(/not an editable list/);
        });
    });

    test('rejects a config over the size cap', () => {
        const big = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`hero.k${i}`, 'x'.repeat(2000)]));
        expect(errors({ text: { en: big, ar: big } })[0]).toMatch(/too large/);
    });
});

describe('publishProblems', () => {
    const complete: LandingConfig = {
        links: { contact: { kind: 'whatsapp', value: '201001234567' } },
        text: { ar: { 'hero.title': 'عنوان', 'hero.subtitle': 'وصف' } },
        seo: { ar: { description: 'وصف الصفحة' } },
    };
    test('a complete config can be published', () => expect(publishProblems(complete)).toEqual([]));
    test('an empty config is blocked on all four requirements', () => {
        expect(publishProblems({}).map(p => p.code)).toEqual(['contact_required', 'arabic_hero_title', 'arabic_hero_subtitle', 'arabic_seo_description']);
    });
    test('English text does not satisfy the Arabic requirement', () => {
        const english: LandingConfig = { ...complete, text: { en: { 'hero.title': 'T', 'hero.subtitle': 'S' } }, seo: { en: { description: 'D' } } };
        expect(publishProblems(english).map(p => p.code)).toEqual(['arabic_hero_title', 'arabic_hero_subtitle', 'arabic_seo_description']);
    });
});

describe('referencedImageKeys', () => {
    test('lists every image key, tolerates empty', () => {
        expect(referencedImageKeys(null)).toEqual([]);
        expect(referencedImageKeys({ images: { hero: { key: 'a', width: 1, height: 1 }, share: { key: 'b', width: 1, height: 1 } } })).toEqual(['a', 'b']);
    });
});

describe('placeholder map', () => {
    test('landingPlaceholders.json matches the placeholders in the client default messages', () => {
        const messages = JSON.parse(readFileSync(join(__dirname, '../../../client/messages/en.json'), 'utf8')).lp;
        const found: Record<string, string[]> = {};
        const walk = (node: unknown, path: string[]) => {
            if (typeof node === 'string') {
                const names = [...new Set([...node.matchAll(/{([A-Za-z0-9_]+)}/g)].map(match => match[1]))].sort();
                if (names.length) found[path.join('.')] = names;
            } else if (node && typeof node === 'object') {
                Object.entries(node).forEach(([name, child]) => walk(child, [...path, name]));
            }
        };
        walk(messages, []);
        const committed = JSON.parse(readFileSync(join(__dirname, '../../src/lib/landingPlaceholders.json'), 'utf8'));
        expect(committed).toEqual(found);
    });
});

describe('screenshots (shots)', () => {
    const shot = (name: string) => ({ key: `${folder}/shot-${name}.webp`, width: 2400, height: 1650 });

    test('accepts the academy\'s own screenshots per screen and language, with an optional small copy', () => {
        const config = ok({ shots: { clients: { en: { ...shot('clients-en'), smallKey: `${folder}/shot-clients-en-m.webp` }, ar: shot('clients-ar') } } });
        expect(config.shots?.clients?.en?.smallKey).toBe(`${folder}/shot-clients-en-m.webp`);
        expect(config.shots?.clients?.ar?.key).toBe(`${folder}/shot-clients-ar.webp`);
    });

    test('rejects unknown screens and languages, other academies\' files and bad dimensions', () => {
        expect(errors({ shots: { nope: { en: shot('x') } } })[0]).toMatch(/not a known screenshot/);
        expect(errors({ shots: { clients: { fr: shot('x') } } })[0]).toMatch(/not a supported language/);
        expect(errors({ shots: { clients: { en: { ...shot('x'), key: 'branding/org2/landing/shot.webp' } } } })).toHaveLength(1);
        expect(errors({ shots: { clients: { en: { ...shot('x'), smallKey: 'https://evil.example/x.webp' } } } })).toHaveLength(1);
        expect(errors({ shots: { clients: { en: { key: `${folder}/x.webp`, width: 0, height: 5 } } } })).toHaveLength(1);
    });

    test('screenshots count as referenced images (so unused ones are cleaned up)', () => {
        const keys = referencedImageKeys(ok({ shots: { swap: { en: { ...shot('swap-en'), smallKey: `${folder}/shot-swap-en-m.webp` } } } }));
        expect(keys).toEqual([`${folder}/shot-swap-en.webp`, `${folder}/shot-swap-en-m.webp`]);
    });

    test('the screen ids stay in step with the client registry', () => {
        const source = readFileSync(join(__dirname, '../../../client/lib/landingConfig.js'), 'utf8');
        const block = source.slice(source.indexOf('export const LANDING_SHOTS'), source.indexOf('// Order matters'));
        const clientIds = [...block.matchAll(/^\s{4}(\w+): \{ kind:/gm)].map(m => m[1]);
        expect([...SHOT_IDS].sort()).toEqual(clientIds.sort());
    });
});

describe('uploaded screenshot shape', () => {
    test('accepts the exact size and small deviations, per screen', () => {
        expect(shotShapeProblem('nutrition', 2400, 1650)).toBeNull();
        expect(shotShapeProblem('nutrition', 1200, 826)).toBeNull();      // half size, same shape
        expect(shotShapeProblem('swap', 1170, 2532)).toBeNull();
        expect(shotShapeProblem('swap', 780, 1688)).toBeNull();
    });

    test('rejects a picture shaped for another screen, and tiny pictures', () => {
        expect(shotShapeProblem('swap', 2400, 1650)).toMatch(/needs a picture shaped 1170×2532/);
        expect(shotShapeProblem('clients', 1170, 2532)).toMatch(/needs a picture shaped 2304×1440/);
        expect(shotShapeProblem('nutrition', 300, 206)).toMatch(/too small/);
    });

    test('the two dialog pictures take any wide shape', () => {
        expect(shotShapeProblem('bringForms', 1008, 528)).toBeNull();
        expect(shotShapeProblem('bringExercises', 1344, 800)).toBeNull();
        expect(shotShapeProblem('bringForms', 1000, 1000)).toMatch(/wide picture/);
        expect(shotShapeProblem('bringForms', 2000, 400)).toMatch(/wide picture/);
    });

    test('every screen has a layout, matching the client registry sizes', () => {
        const source = readFileSync(join(__dirname, '../../../client/lib/landingConfig.js'), 'utf8');
        for (const id of SHOT_IDS) {
            const match = source.match(new RegExp(`\\b${id}: \\{ kind: "\\w+", file: "[^"]+", w: (\\d+), h: (\\d+)`));
            expect(match).not.toBeNull();
            expect([SHOT_LAYOUT[id].width, SHOT_LAYOUT[id].height]).toEqual([Number(match![1]), Number(match![2])]);
        }
    });
});
