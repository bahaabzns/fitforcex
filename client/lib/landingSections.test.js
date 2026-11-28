import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    LANDING_SECTIONS_META, LANDING_SECTION_IDS, defaultVisibility, academyDefaultVisibility, resolveVisibility,
} from './landingSections.js';

const read = (relative) => readFileSync(join(__dirname, '..', relative), 'utf8');

describe('landing section registry', () => {
    test('has unique ids, labels and boolean flags', () => {
        expect(new Set(LANDING_SECTION_IDS).size).toBe(LANDING_SECTION_IDS.length);
        for (const section of LANDING_SECTIONS_META) {
            expect(section.label).toBeTruthy();
            expect(typeof section.required).toBe('boolean');
            expect(typeof section.academyDefault).toBe('boolean');
        }
    });

    test('keeps the order the main landing page has always rendered', () => {
        expect(LANDING_SECTION_IDS).toEqual([
            'nav', 'hero', 'stats', 'problem', 'day', 'app', 'bring', 'coaches', 'pricing', 'faq', 'finalCta', 'footer', 'floating',
        ]);
    });

    test('the main FitForce page shows every section', () => {
        expect(Object.values(defaultVisibility()).every(Boolean)).toBe(true);
    });

    test('FitForce-specific proof is off by default for academies', () => {
        const academy = academyDefaultVisibility();
        expect(academy.stats).toBe(false);   // platform-wide FitForce numbers
        expect(academy.app).toBe(false);     // the FitForce demo iframe
        expect(academy.coaches).toBe(false); // FitForce's real coaches
        for (const id of ['nav', 'hero', 'problem', 'day', 'bring', 'pricing', 'faq', 'finalCta', 'footer', 'floating']) {
            expect(academy[id]).toBe(true);
        }
    });

    test('LandingPage renders a component for every registered section and nothing else', () => {
        // Source-level contract (components cannot be imported in this node-only test setup).
        const source = read('app/components/lp/LandingPage.js');
        const block = source.slice(source.indexOf('export const SECTION_COMPONENTS'), source.indexOf('};', source.indexOf('export const SECTION_COMPONENTS')));
        const keys = [...block.matchAll(/^\s{4}(\w+):/gm)].map((match) => match[1]);
        expect(keys.sort()).toEqual([...LANDING_SECTION_IDS].sort());
    });
});

describe('resolveVisibility', () => {
    test('an empty or missing config gives the academy defaults', () => {
        expect(resolveVisibility(undefined)).toEqual(academyDefaultVisibility());
        expect(resolveVisibility({})).toEqual(academyDefaultVisibility());
    });

    test('applies explicit toggles on top of the defaults', () => {
        const resolved = resolveVisibility({ stats: true, faq: false });
        expect(resolved.stats).toBe(true);
        expect(resolved.faq).toBe(false);
        expect(resolved.pricing).toBe(true);
    });

    test('required sections can never be hidden', () => {
        const resolved = resolveVisibility({ nav: false, hero: false, footer: false });
        expect(resolved.nav && resolved.hero && resolved.footer).toBe(true);
    });

    test('ignores unknown ids and non-boolean values so a bad config cannot blank the page', () => {
        const resolved = resolveVisibility({ pricing: 'no', faq: 0, nonsense: false, constructor: false });
        expect(resolved.pricing).toBe(true);
        expect(resolved.faq).toBe(true);
        expect(Object.keys(resolved).sort()).toEqual([...LANDING_SECTION_IDS].sort());
    });
});
