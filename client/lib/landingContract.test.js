import { describe, test, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Guards for docs/landing-contract.md: a landing section must take FitForce-specific values (contact number,
// plans source, logo) from the landing content, never hard-wire them, or an academy page would leak them.
const SECTIONS_DIR = join(__dirname, '../app/components/lp');
const files = readdirSync(SECTIONS_DIR).filter((name) => name.endsWith('.js'));
const source = (name) => readFileSync(join(SECTIONS_DIR, name), 'utf8');

// Sections that may read a FitForce-only value because an academy page hides them by default
// (lib/landingSections.js: academyDefault false) or shows them only on purpose.
const FITFORCE_ONLY_SECTIONS = new Set(['LpStats.js']);

describe('landing sections do not hard-wire FitForce values', () => {
    test.each(files.filter((name) => !FITFORCE_ONLY_SECTIONS.has(name)))('%s', (name) => {
        const code = source(name);
        expect(code, 'import the contact from useLandingContent()').not.toMatch(/WHATSAPP_(NUMBER|URL)|whatsappLink/);
        expect(code, 'pricing sources come from useLandingContent().pricing').not.toMatch(/\/api\/plans/);
        expect(code, 'the logo comes from useLandingContent().brand').not.toMatch(/blue_white/);
    });

    test('the FitForce-only sections are hidden by default on an academy page', () => {
        const registry = readFileSync(join(__dirname, 'landingSections.js'), 'utf8');
        expect(registry).toMatch(/id: "stats"[^}]*academyDefault: false/);
    });

    test('pricing never falls back to the public plans', () => {
        expect(source('LpPricing.js')).toMatch(/usePricingData\(pricing\)/);
    });
});
