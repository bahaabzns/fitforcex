import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tokenize, detokenize, findHardCoded } from '../scripts/tokenize-landing-accent.mjs';

const landingCss = readFileSync(join(__dirname, '..', 'app', 'landing.css'), 'utf8');

describe('landing.css accent tokens', () => {
    test('hard-codes the accent nowhere outside the token declarations', () => {
        // If this fails, run `node scripts/tokenize-landing-accent.mjs` (it is idempotent).
        expect(findHardCoded(landingCss)).toEqual([]);
    });

    test('declares each accent token once, with the FitForce values', () => {
        for (const [name, value] of [['--lp-blue', '#2fa9ff'], ['--lp-blue-rgb', '47 169 255'], ['--lp-blue-soft', '#a9deff']]) {
            const declarations = landingCss.match(new RegExp(`^\\s*${name}:\\s*[^;]+;`, 'gm')) ?? [];
            // --lp-blue is declared twice on purpose: the dark landing look and the light "embed" override.
            expect(declarations.length).toBe(name === '--lp-blue' ? 2 : 1);
            expect(declarations[0]).toContain(value);
        }
    });

    test('translucent uses read the channel token', () => {
        expect(landingCss).toContain('rgb(var(--lp-blue-rgb) / 0.26)');
        expect(landingCss).not.toMatch(/rgba\(\s*47\s*,\s*169\s*,\s*255/);
    });
});

describe('tokenize / detokenize', () => {
    const SAMPLE = [
        '.lp {',
        '  --lp-blue: #2fa9ff;',
        '  color: #fff;',
        '}',
        '.a { background: rgba(47, 169, 255, 0.26); }',
        '.b { box-shadow: 0 0 0 1px rgba(47,169,255,.12), 0 8px rgba(47, 169, 255, 0.4); }',
        '.c { background: linear-gradient(to right, #2fa9ff, #a9deff); }',
        '.d { color: rgb(47, 169, 255); }',
        '.e { background: rgba(255, 255, 255, 0.04); }',
    ].join('\n');

    test('rewrites every spacing variant of the accent, and nothing else', () => {
        const out = tokenize(SAMPLE);
        expect(out).toContain('.a { background: rgb(var(--lp-blue-rgb) / 0.26); }');
        expect(out).toContain('rgb(var(--lp-blue-rgb) / .12)');
        expect(out).toContain('linear-gradient(to right, var(--lp-blue), var(--lp-blue-soft))');
        expect(out).toContain('.d { color: rgb(var(--lp-blue-rgb)); }');
        expect(out).toContain('.e { background: rgba(255, 255, 255, 0.04); }');
        expect(findHardCoded(out)).toEqual([]);
    });

    test('declares the helper tokens right after --lp-blue, and only once', () => {
        const out = tokenize(SAMPLE);
        expect(out).toMatch(/--lp-blue: #2fa9ff;\n\s+--lp-blue-rgb: 47 169 255;\n\s+--lp-blue-soft: #a9deff;/);
        expect(out.match(/--lp-blue-rgb:/g)).toHaveLength(1);
    });

    test('is idempotent', () => {
        const once = tokenize(SAMPLE);
        expect(tokenize(once)).toBe(once);
    });

    test('detokenize restores the literal colours (the visual no-op guarantee)', () => {
        const restored = detokenize(tokenize('.a { background: rgba(47, 169, 255, 0.26); } .c { color: #a9deff; }'));
        expect(restored).toContain('rgba(47, 169, 255, 0.26)');
        expect(restored).toContain('#a9deff');
    });
});
