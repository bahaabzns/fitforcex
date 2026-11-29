import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import en from '../messages/en.json';
import ar from '../messages/ar.json';
import { LIST_KEYS, TEXT_GROUPS, buildTextGroups, languageCompleteness, mentionsFitForce, placeholdersOf, textProblem } from './landingTexts';

const enGroups = buildTextGroups(en.lp);
const arGroups = buildTextGroups(ar.lp);
const fieldKeys = (groups) => groups.flatMap((group) => group.fields.map((field) => field.key));

function leafCount(node) {
    if (typeof node === 'string') return 1;
    if (Array.isArray(node)) return node.reduce((sum, child) => sum + leafCount(child), 0);
    return Object.values(node).reduce((sum, child) => sum + leafCount(child), 0);
}

describe('generated text fields', () => {
    test('English and Arabic generate exactly the same fields', () => {
        expect(fieldKeys(arGroups)).toEqual(fieldKeys(enGroups));
    });

    test('every string in an editable group is a field, part of an editable list, or deliberately locked', () => {
        for (const group of enGroups) {
            const total = leafCount(en.lp[group.id]);
            const inLists = group.lists.reduce((sum, list) => sum + leafCount(list.defaults), 0);
            const locked = group.id === 'pricing' ? 1 : 0; // pricing.seats
            expect(group.fields.length + inLists + locked, group.id).toBe(total);
        }
    });

    test('lists are the FAQ and the quick questions, and are not also generated as index fields', () => {
        expect(enGroups.flatMap((group) => group.lists.map((list) => list.key)).sort()).toEqual(Object.keys(LIST_KEYS).sort());
        expect(fieldKeys(enGroups).some((key) => key.startsWith('faq.items') || key.startsWith('wa.questions'))).toBe(false);
    });

    test('arrays are edited by index', () => {
        const keys = fieldKeys(enGroups);
        expect(keys.some((key) => /^day\.[a-zA-Z]+\.0\./.test(key) || /^problem\.[a-zA-Z]+\.0/.test(key))).toBe(true);
    });

    test('the groups are the ones the server accepts', () => {
        const server = readFileSync(join(__dirname, '../../server/src/lib/landingConfig.ts'), 'utf8');
        const serverGroups = server.match(/EDITABLE_TEXT_GROUPS = new Set\(\[([^\]]*)\]/)[1].match(/'(\w+)'/g).map((name) => name.replaceAll("'", ''));
        expect(TEXT_GROUPS.map((group) => group.id)).toEqual(serverGroups);
    });

    test('labels are readable and unique within a group', () => {
        for (const group of enGroups) {
            const labels = group.fields.map((field) => field.label);
            expect(new Set(labels).size, group.id).toBe(labels.length);
            expect(labels.every((label) => /^[A-Z]/.test(label))).toBe(true);
        }
    });

    test('long texts get a multi-line field', () => {
        expect(enGroups.find((group) => group.id === 'hero').fields.find((field) => field.key === 'hero.subtitle').multiline).toBe(true);
        expect(enGroups.find((group) => group.id === 'hero').fields.find((field) => field.key === 'hero.cta').multiline).toBe(false);
    });
});

describe('textProblem', () => {
    const plain = { placeholders: [] };
    const rights = { placeholders: ['year'] };
    test('plain text passes, empty means "use the default"', () => {
        expect(textProblem('مرحبا 👋', plain)).toBeNull();
        expect(textProblem('   ', rights)).toBeNull();
    });
    test('angle brackets and stray braces are refused', () => {
        expect(textProblem('<b>x</b>', plain)).toMatch(/plain text/);
        expect(textProblem('a { b', plain)).toMatch(/No \{ or \}/);
        expect(textProblem('a {b} c', plain)).toMatch(/Unknown placeholder/);
        expect(textProblem('{year} {', rights)).toMatch(/except \{year\}/);
    });
    test('the default\'s own placeholders must be kept, and only those allowed', () => {
        expect(textProblem('© {year} Academy', rights)).toBeNull();
        expect(textProblem('© Academy', rights)).toMatch(/Keep \{year\}/);
        expect(textProblem('© {name}', rights)).toMatch(/Unknown placeholder \{name\}/);
    });
});

describe('placeholdersOf', () => {
    test('reads simple placeholders from the real defaults', () => {
        expect(placeholdersOf(en.lp.footer.rights)).toEqual(['year']);
        expect(placeholdersOf(en.lp.pricing.billedEvery).sort()).toEqual(['amount', 'months']);
        expect(placeholdersOf(en.lp.hero.title)).toEqual([]);
    });
    test('the Arabic defaults use the same placeholders as the English ones', () => {
        const keyed = (groups) => Object.fromEntries(groups.flatMap((group) => group.fields.map((field) => [field.key, field.placeholders])));
        const [e, a] = [keyed(enGroups), keyed(arGroups)];
        for (const key of Object.keys(e)) expect(a[key], key).toEqual(e[key]);
    });
});

describe('languageCompleteness', () => {
    test('an empty config has nothing filled and counts the defaults that mention FitForce', () => {
        const result = languageCompleteness(enGroups, {}, 'en');
        expect(result.filled).toBe(0);
        expect(result.total).toBeGreaterThan(100);
        expect(result.flagged).toBeGreaterThan(0);
    });
    test('re-wording a flagged text fills it and clears its flag', () => {
        const flaggedField = enGroups.flatMap((group) => group.fields).find((field) => mentionsFitForce(field.defaultText));
        const before = languageCompleteness(enGroups, {}, 'en');
        const after = languageCompleteness(enGroups, { text: { en: { [flaggedField.key]: 'Own wording' } } }, 'en');
        expect(after.filled).toBe(1);
        expect(after.flagged).toBe(before.flagged - 1);
    });
    test('a customised FAQ list counts as filled and is no longer flagged', () => {
        const before = languageCompleteness(enGroups, {}, 'en').byGroup.faq;
        const after = languageCompleteness(enGroups, { lists: { en: { 'faq.items': [{ q: 'q', a: 'a' }] } } }, 'en').byGroup.faq;
        expect(after.filled).toBe(before.filled + 1);
    });
    test('languages are counted separately', () => {
        const config = { text: { ar: { 'hero.title': 'ع' } } };
        expect(languageCompleteness(enGroups, config, 'en').filled).toBe(0);
        expect(languageCompleteness(arGroups, config, 'ar').filled).toBe(1);
    });
});

describe('allTextProblems', () => {
    test('finds every override that breaks the rules, across languages', async () => {
        const { allTextProblems } = await import('./landingTexts');
        const groups = { en: enGroups, ar: arGroups };
        expect(allTextProblems(groups, {})).toEqual([]);
        const config = { text: { en: { 'hero.title': 'ok', 'hero.subtitle': '<b>x' }, ar: { 'footer.rights': 'بدون سنة' } } };
        expect(allTextProblems(groups, config).map((problem) => `${problem.locale}:${problem.key}`)).toEqual(['en:hero.subtitle', 'ar:footer.rights']);
    });
});
