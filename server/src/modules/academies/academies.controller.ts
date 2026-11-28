import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { ACADEMY_SLUG_PATTERN, normalizeSlug } from '../../lib/slugRegistry';
import { createFreePlanWorkspace, SlugUnavailableError } from '../workspaces/workspaces.service';
import { listPlanCatalog, resolveCatalogScope } from '../../lib/planCatalog';
import { findActiveAcademyBySlug } from './academies.service';
import { getDraftLanding, getPublishedLanding, toPublicLanding, verifyPreviewToken } from './landing.service';

const PUBLIC_CACHE_SECONDS = 30;

const joinSchema = z.object({
    workspaceName: z.string().trim().min(1).max(100).optional(),
});

function isPlausibleSlug(slug: unknown): slug is string {
    return typeof slug === 'string' && ACADEMY_SLUG_PATTERN.test(slug);
}

/** Public: the theme fields of an active academy, used by the branded sign-up/login pages and the web proxy. */
export async function getPublicAcademy(req: Request, res: Response) {
    const slug = req.params.slug;
    if (!isPlausibleSlug(slug)) return res.status(404).json({ error: 'Academy not found' });

    const academy = await findActiveAcademyBySlug(slug);
    if (!academy) return res.status(404).json({ error: 'Academy not found' });

    const { id: _id, ...publicFields } = academy;
    res.set('Cache-Control', `public, max-age=${PUBLIC_CACHE_SECONDS}`).json(publicFields);
}

/**
 * Authenticated: an existing coach joins an academy by getting a NEW workspace attributed to it.
 * Nothing is merged with — or attached to — any workspace they already own.
 */
export async function joinAcademy(req: Request, res: Response) {
    const slug = req.params.slug;
    if (!isPlausibleSlug(slug)) return res.status(404).json({ error: 'Academy not found' });

    const parsed = joinSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'workspaceName must be 1–100 characters' });

    const academy = await findActiveAcademyBySlug(slug);
    if (!academy) return res.status(404).json({ error: 'Academy not found' });

    // A refresh or double click must not mint a second workspace: if this coach already owns one
    // attributed to the academy, hand that one back.
    const existing = await prisma.workspaces.findFirst({
        where:   { owner_id: req.user!.userId, organization_id: academy.id, archived_at: null },
        orderBy: { created_at: 'asc' },
        select:  { id: true, slug: true, name: true },
    });
    if (existing) return res.status(200).json({ ...existing, created: false });

    const user = await prisma.users.findUnique({
        where: { id: req.user!.userId }, select: { fname: true, email: true },
    });
    if (!user) return res.status(404).json({ error: 'Account not found' });

    const name = parsed.data.workspaceName ?? `${user.fname || user.email.split('@')[0]}'s Workspace`;
    try {
        const workspace = await createFreePlanWorkspace({
            ownerUserId: req.user!.userId, name,
            slug: normalizeSlug(name) || `coach-${Date.now()}`, slugCustomized: false,
            organizationId: academy.id,
        });
        res.status(201).json({ id: workspace.id, slug: workspace.slug, name: workspace.name, created: true });
    } catch (err) {
        if (err instanceof SlugUnavailableError) {
            // A reserved word is a legitimate workspace name ("Admin"): fall back to a generated slug.
            const fallback = await createFreePlanWorkspace({
                ownerUserId: req.user!.userId, name,
                slug: `coach-${Date.now()}`, slugCustomized: false, organizationId: academy.id,
            });
            return res.status(201).json({ id: fallback.id, slug: fallback.slug, name: fallback.name, created: true });
        }
        throw err;
    }
}

/**
 * Public: the plans this academy's page offers — the main site's plans, or the academy's own set when it
 * runs in 'custom' mode. Same payload shape as GET /api/plans.
 */
export async function getAcademyPlans(req: Request, res: Response) {
    const slug = req.params.slug;
    if (!isPlausibleSlug(slug)) return res.status(404).json({ error: 'Academy not found' });

    const academy = await findActiveAcademyBySlug(slug);
    if (!academy) return res.status(404).json({ error: 'Academy not found' });

    res.json(await listPlanCatalog(await resolveCatalogScope(academy.id)));
}

/** Authenticated: the signed-in coach's workspace linked to this academy, or null if they have none yet. */
export async function getMyAcademyWorkspace(req: Request, res: Response) {
    const slug = req.params.slug;
    if (!isPlausibleSlug(slug)) return res.status(404).json({ error: 'Academy not found' });

    const academy = await findActiveAcademyBySlug(slug);
    if (!academy) return res.status(404).json({ error: 'Academy not found' });

    const workspace = await prisma.workspaces.findFirst({
        where:   { owner_id: req.user!.userId, organization_id: academy.id, archived_at: null },
        orderBy: { created_at: 'asc' },
        select:  { id: true, slug: true, name: true },
    });
    res.json({ workspace });
}

/**
 * Public: what the academy's landing page renders — the academy's theme plus its published landing config
 * (an empty config when it never published one: the page then shows the FitForce defaults).
 * `?preview=<token>` returns the DRAFT instead, for the Admin editor's live preview only; never cached.
 */
export async function getAcademyLanding(req: Request, res: Response) {
    const slug = req.params.slug;
    if (!isPlausibleSlug(slug)) return res.status(404).json({ error: 'Academy not found' });

    const academy = await findActiveAcademyBySlug(slug);
    if (!academy) return res.status(404).json({ error: 'Academy not found' });

    const { id: _id, ...theme } = academy;
    const isPreview = verifyPreviewToken(req.query.preview, academy.id);
    const config = isPreview ? await getDraftLanding(academy.id) : await getPublishedLanding(academy.id);

    res.set('Cache-Control', isPreview ? 'no-store' : `public, max-age=${PUBLIC_CACHE_SECONDS}`).json({
        academy: theme,
        landing: toPublicLanding(config),
        customised: !!config,
        preview: isPreview,
    });
}
