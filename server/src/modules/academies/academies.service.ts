import { prisma } from '../../lib/prisma';
import { env } from '../../config/env';
import { toPublicUrl } from '../../lib/storage';
import { TtlCache } from '../../lib/ttlCache';

// The public lookup is hit by the web proxy for every request to a non-reserved subdomain
// (workspace portals included), so answers — including "not an academy" — are cached briefly.
// Admin edits clear the cache in this process; other processes (if ever scaled out) catch up
// within the TTL.
const ACADEMY_CACHE_TTL_MS = env.NODE_ENV === 'test' ? 0 : 30_000;
const ACADEMY_CACHE_MAX_ENTRIES = 500;

export interface PublicAcademy {
    id:          string;
    slug:        string;
    name:        string;
    nameAr:      string | null;
    logoUrl:     string | null;
    logoDarkUrl: string | null;
    accentColor: string | null;
    version:     number;
}

const cache = new TtlCache<PublicAcademy | null>({ ttlMs: ACADEMY_CACHE_TTL_MS, maxEntries: ACADEMY_CACHE_MAX_ENTRIES });

export function clearAcademyCache(): void {
    cache.clear();
}

/** Theme fields only — never anything about the academy's workspaces or finances. */
export async function findActiveAcademyBySlug(slug: string): Promise<PublicAcademy | null> {
    if (!env.ACADEMIES_ENABLED) return null;
    return cache.getOrLoad(slug, async () => {
        const row = await prisma.organizations.findFirst({ where: { slug, archived_at: null } });
        if (!row) return null;
        return {
            id: row.id, slug: row.slug, name: row.name, nameAr: row.name_ar,
            logoUrl:     toPublicUrl(row.logo_key),
            logoDarkUrl: toPublicUrl(row.logo_dark_key),
            accentColor: row.accent_color,
            version:     row.version,
        };
    });
}

/** The branding a coach shell shows for a workspace — by permanent attribution, not by host. */
export async function findAcademyForWorkspace(workspaceId: string): Promise<Omit<PublicAcademy, 'id'> | null> {
    if (!env.ACADEMIES_ENABLED) return null;
    const workspace = await prisma.workspaces.findUnique({
        where:  { id: workspaceId },
        select: { organizations: true },
    });
    const row = workspace?.organizations;
    if (!row || row.archived_at) return null;
    return {
        slug: row.slug, name: row.name, nameAr: row.name_ar,
        logoUrl:     toPublicUrl(row.logo_key),
        logoDarkUrl: toPublicUrl(row.logo_dark_key),
        accentColor: row.accent_color,
        version:     row.version,
    };
}
