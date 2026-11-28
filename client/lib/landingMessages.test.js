import { describe, test, expect } from 'vitest';
import en from '../messages/en.json';
import ar from '../messages/ar.json';

// Every string the landing page shows is read from `lp.*`. An academy overrides some of them per language and
// anything it leaves empty falls back to the FitForce default in the SAME language, so the two languages
// must always carry exactly the same keys.
function leafPaths(value, prefix = '') {
    if (typeof value === 'string') return [prefix];
    if (Array.isArray(value)) return value.flatMap((item, index) => leafPaths(item, `${prefix}.${index}`));
    return Object.entries(value).flatMap(([key, child]) => leafPaths(child, prefix ? `${prefix}.${key}` : key));
}

describe('landing messages (lp.*)', () => {
    test('English and Arabic have exactly the same keys', () => {
        expect(leafPaths(ar.lp)).toEqual(leafPaths(en.lp));
    });

    test('the footer credit exists in both languages', () => {
        expect(en.lp.footer.poweredBy).toMatch(/FitForce/);
        expect(ar.lp.footer.poweredBy).toBeTruthy();
    });
});
