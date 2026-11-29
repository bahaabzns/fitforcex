import { describe, test, expect } from 'vitest';
import { fitforceFallbackKeys, missingArabic, withContact, withDemoVideo, withSection, withSeo, withText, withTheme } from './landingEditor';

describe('landing editor helpers', () => {
    test('setting text adds it and clearing it removes every empty parent', () => {
        const filled = withText({}, 'en', 'hero.title', 'Hi');
        expect(filled).toEqual({ text: { en: { 'hero.title': 'Hi' } } });
        expect(withText(filled, 'en', 'hero.title', '   ')).toEqual({});
    });
    test('does not mutate its input', () => {
        const before = { text: { en: { 'hero.title': 'Hi' } } };
        withText(before, 'en', 'hero.subtitle', 'x');
        expect(before).toEqual({ text: { en: { 'hero.title': 'Hi' } } });
    });
    test('languages are independent', () => {
        const config = withText(withText({}, 'en', 'hero.title', 'A'), 'ar', 'hero.title', 'ب');
        expect(withText(config, 'en', 'hero.title', '')).toEqual({ text: { ar: { 'hero.title': 'ب' } } });
    });
    test('seo, theme and demo video follow the same rule', () => {
        expect(withSeo({}, 'ar', 'title', 'عنوان')).toEqual({ seo: { ar: { title: 'عنوان' } } });
        expect(withSeo({ seo: { ar: { title: 'x' } } }, 'ar', 'title', '')).toEqual({});
        expect(withTheme({}, 'accent', '#ff8a00')).toEqual({ theme: { accent: '#ff8a00' } });
        expect(withTheme({ theme: { accent: '#ff8a00' } }, 'accent', '')).toEqual({});
        expect(withDemoVideo({}, ' dQw4w9WgXcQ ')).toEqual({ links: { demoVideoId: 'dQw4w9WgXcQ' } });
    });
    test('a section back on its default is no override', () => {
        const hidden = withSection({}, 'faq', false, true);
        expect(hidden).toEqual({ sections: { faq: false } });
        expect(withSection(hidden, 'faq', true, true)).toEqual({});
        expect(withSection({}, 'stats', true, false)).toEqual({ sections: { stats: true } });
    });
    test('contact link', () => {
        expect(withContact({}, 'whatsapp', '201000000000')).toEqual({ links: { contact: { kind: 'whatsapp', value: '201000000000' } } });
        expect(withContact({ links: { contact: { kind: 'email', value: 'a@b.co' } } }, 'email', '')).toEqual({});
    });
    test('lists the missing Arabic requirements', () => {
        expect(missingArabic({})).toHaveLength(3);
        expect(missingArabic({ text: { ar: { 'hero.title': 'ع', 'hero.subtitle': 'ع' } }, seo: { ar: { description: 'ع' } } })).toEqual([]);
        expect(missingArabic({ text: { en: { 'hero.title': 'x' } } })).toHaveLength(3);
    });
    test('flags only the fallback strings that mention FitForce', () => {
        const defaults = { a: 'Run with FitForce', b: 'Plain text', c: 'فيت فورس' };
        expect(fitforceFallbackKeys(defaults, {}, 'en', ['a', 'b', 'c'])).toEqual(['a', 'c']);
        expect(fitforceFallbackKeys(defaults, { text: { en: { a: 'Own' } } }, 'en', ['a', 'b'])).toEqual([]);
    });
});

describe('lists', () => {
    test('a list override replaces the whole list; undefined restores the default', async () => {
        const { withList } = await import('./landingEditor');
        const custom = withList({}, 'en', 'faq.items', [{ q: 'Q', a: 'A' }]);
        expect(custom).toEqual({ lists: { en: { 'faq.items': [{ q: 'Q', a: 'A' }] } } });
        expect(withList(custom, 'en', 'faq.items', undefined)).toEqual({});
    });
    test('an empty list is kept: it means "no questions"', async () => {
        const { withList } = await import('./landingEditor');
        expect(withList({}, 'en', 'faq.items', [])).toEqual({ lists: { en: { 'faq.items': [] } } });
    });
});
