import { describe, test, expect } from 'vitest';
import en from '../messages/en.json';
import ar from '../messages/ar.json';
import { accentTokens, faqJsonLd, landingIndexing, landingSeo, landingThemeCss, mergeLandingMessages } from './academyLanding';

describe('theme css', () => {
    test('nothing customised means no css at all', () => {
        expect(landingThemeCss(undefined)).toBe('');
        expect(landingThemeCss({})).toBe('');
    });
    test('accent re-points every accent token, outranking the page block', () => {
        const css = landingThemeCss({ accent: '#FF8800' });
        expect(css).toMatch(/^html \.lp\{/);
        expect(css).toContain('--lp-blue:#ff8800');
        expect(css).toContain('--lp-blue-rgb:255 136 0');
        expect(css).toContain('--lp-blue-soft:');
        expect(css).toContain('--lp-on-blue:');
    });
    test('text on the accent is dark on light accents and white on dark ones', () => {
        expect(accentTokens('#ffd400').onBlue).toBe('#06101f');
        expect(accentTokens('#3f2bd6').onBlue).toBe('#ffffff');
    });
    test('never writes a value that is not a plain hex colour', () => {
        expect(landingThemeCss({ accent: 'red;}body{display:none', background: 'url(x)' })).toBe('');
    });
    test('background token', () => expect(landingThemeCss({ background: '#000000' })).toBe('html .lp{--lp-bg:#000000}'));
});

describe('mergeLandingMessages', () => {
    const config = { text: { en: { 'hero.title': 'Academy title', 'nope.key': 'x', 'hero.__proto__': 'x' } }, lists: { en: { 'faq.items': [{ q: 'Q', a: 'A' }] } } };

    test('overrides what is filled in and keeps the default for everything else', () => {
        const lp = mergeLandingMessages(en.lp, config, 'en');
        expect(lp.hero.title).toBe('Academy title');
        expect(lp.hero.subtitle).toBe(en.lp.hero.subtitle);
        expect(lp.faq.items).toEqual([{ q: 'Q', a: 'A' }]);
    });
    test('does not mutate the defaults, ignores unknown keys and other languages', () => {
        const before = JSON.stringify(en.lp);
        mergeLandingMessages(en.lp, config, 'en');
        expect(JSON.stringify(en.lp)).toBe(before);
        expect(mergeLandingMessages(ar.lp, config, 'ar')).toEqual(ar.lp);
        expect(mergeLandingMessages(en.lp, config, 'en').nope).toBeUndefined();
    });
    test('an empty config is the default page', () => {
        expect(mergeLandingMessages(en.lp, undefined, 'en')).toEqual(en.lp);
        expect(mergeLandingMessages(en.lp, { text: { en: { 'hero.title': '  ' } } }, 'en')).toEqual(en.lp);
    });
    test('cannot replace a group with text', () => {
        expect(mergeLandingMessages(en.lp, { text: { en: { hero: 'x' } } }, 'en')).toEqual(en.lp);
    });
});

describe('landingSeo', () => {
    const meta = { title: 'Default', description: 'Default description' };
    test('falls back per field', () => {
        expect(landingSeo({ seo: { en: { title: 'Own' } } }, 'en', meta, null)).toEqual({ title: 'Own', description: 'Default description', image: null });
        expect(landingSeo({}, 'ar', meta, '/x.webp')).toEqual({ ...meta, image: '/x.webp' });
    });
});

describe('faqJsonLd', () => {
    test('skips placeholder answers', () => {
        const ld = faqJsonLd([{ q: 'a', a: 'real' }, { q: 'b', a: 'see [link]' }]);
        expect(ld.mainEntity).toHaveLength(1);
    });
});

describe('landingIndexing', () => {
    test('the plain page is indexable and canonical to itself', () => {
        expect(landingIndexing({})).toEqual({ alternates: { canonical: '/' } });
    });
    test('?lang variants and previews point at the base URL and are not indexed', () => {
        expect(landingIndexing({ lang: 'ar' })).toEqual({ alternates: { canonical: '/' }, robots: { index: false, follow: false } });
        expect(landingIndexing({ lang: 'junk' }).robots).toEqual({ index: false, follow: false });
        expect(landingIndexing({ isPreview: true }).robots).toEqual({ index: false, follow: false });
    });
});
