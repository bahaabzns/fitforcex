import { Prisma } from '@prisma/client';
import { prisma } from './prisma';

/**
 * One namespace for every subdomain label under ROOT_DOMAIN: workspace slugs (the trainee portal
 * lives at <slug>.<root>), academy slugs (<slug>.<root> is the academy's branded page) and the
 * infrastructure names below. Every code path that creates or renames a workspace or an academy
 * goes through this file, so the three can never collide.
 *
 * Keep in sync with RESERVED in client/proxy.js (the proxy only needs the routing-critical subset).
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
    'my', 'admin', 'www', 'api', 'mail', 'smtp',
    'app', 'portal', 'management', 'static', 'assets', 'cdn',
    'academy', 'academies',
]);

export type SlugStatus = 'free' | 'reserved' | 'workspace' | 'academy';

type Db = Prisma.TransactionClient | typeof prisma;

export function normalizeSlug(raw: string): string {
    return raw
        .toString()
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
}

/** Who (if anyone) already owns this slug. `exceptWorkspaceId` lets a workspace keep its own slug. */
export async function getSlugStatus(
    slug: string, opts: { exceptWorkspaceId?: string; db?: Db } = {},
): Promise<SlugStatus> {
    const db = opts.db ?? prisma;
    if (RESERVED_SLUGS.has(slug)) return 'reserved';

    const [workspace, academy] = await Promise.all([
        db.workspaces.findFirst({
            where:  { slug, ...(opts.exceptWorkspaceId ? { id: { not: opts.exceptWorkspaceId } } : {}) },
            select: { id: true },
        }),
        db.organizations.findFirst({ where: { slug }, select: { id: true } }),
    ]);
    if (workspace) return 'workspace';
    if (academy) return 'academy';
    return 'free';
}

/** Serialises concurrent claims of the same slug (workspace vs academy) for the rest of the transaction. */
export async function lockSlug(tx: Prisma.TransactionClient, slug: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`slug:${slug}`}))`;
}

/**
 * For slugs derived automatically (from an email prefix or a workspace name): returns the
 * candidate if it is free, otherwise the candidate with a timestamp suffix — the same fallback
 * workspace creation has always used on a conflict.
 */
export async function deriveAvailableSlug(candidate: string, db: Db = prisma): Promise<string> {
    const base = candidate || `coach-${Date.now()}`;
    return (await getSlugStatus(base, { db })) === 'free' ? base : `${base}-${Date.now()}`;
}

/** Same rules as the academy table's CHECK constraint, so the API can answer with a 400 instead of a DB error. */
export const ACADEMY_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
