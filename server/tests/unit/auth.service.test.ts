import { normalizeSlug, cookieOptions, issueToken, hashToken } from '../../src/modules/auth/auth.service';
import { env } from '../../src/config/env';

describe('normalizeSlug', () => {
    test('lowercases and replaces spaces with hyphens', () => {
        expect(normalizeSlug('My Workspace')).toBe('my-workspace');
    });

    test('strips leading and trailing hyphens', () => {
        expect(normalizeSlug('--test--')).toBe('test');
    });

    test('collapses multiple special characters into one hyphen', () => {
        expect(normalizeSlug('hello   world!!!')).toBe('hello-world');
    });

    test('handles numeric input', () => {
        expect(normalizeSlug('Coach123')).toBe('coach123');
    });

    test('returns empty string for all-special input', () => {
        expect(normalizeSlug('---')).toBe('');
    });
});

describe('cookieOptions', () => {
    test('is always httpOnly', () => {
        expect(cookieOptions().httpOnly).toBe(true);
    });

    // 'lax', not 'strict' — the cookie carries an explicit `domain` (see
    // COOKIE_DOMAIN below) so it's shared across workspace subdomains
    // (my.fitforce.app -> acme.fitforce.app); Strict would drop it on that
    // top-level navigation. Deliberate tradeoff from abdd950.
    test('sameSite is lax', () => {
        expect(cookieOptions().sameSite).toBe('lax');
    });

    // env.NODE_ENV is captured at module load time from process.env.NODE_ENV.
    // In the test environment (NODE_ENV=test), secure is false.
    test('secure matches production check for current environment', () => {
        expect(cookieOptions().secure).toBe(env.NODE_ENV === 'production');
    });

    test('expires in 7 days', () => {
        const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
        expect(cookieOptions().maxAge).toBe(sevenDaysMs);
    });
});

describe('issueToken', () => {
    const payload = { userId: 'u1', workspaceId: 'w1', role: 'owner', permissions: null };

    test('returns a different token on every call, even for an identical payload in the same second', () => {
        // user_sessions.token_hash is unique: two sign-ins of the same user into the same workspace
        // within one second must not produce the same token (and so the same hash).
        const tokens = Array.from({ length: 20 }, () => issueToken(payload));
        expect(new Set(tokens).size).toBe(20);
        expect(new Set(tokens.map(hashToken)).size).toBe(20);
    });

    test('still carries the payload it was given', () => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const decoded = require('jsonwebtoken').decode(issueToken(payload));
        expect(decoded).toMatchObject(payload);
    });
});
