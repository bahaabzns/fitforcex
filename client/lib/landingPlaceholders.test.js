import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generate } from '../scripts/generate-landing-placeholders.mjs';

describe('server placeholder map', () => {
    test('server/src/lib/landingPlaceholders.json is up to date with messages/en.json', () => {
        const committed = readFileSync(join(__dirname, '../../server/src/lib/landingPlaceholders.json'), 'utf8');
        expect(committed, 'run: node scripts/generate-landing-placeholders.mjs').toBe(generate());
    });
});
