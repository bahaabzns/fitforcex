import { Request, Response } from 'express';
import { createId } from '@paralleldrive/cuid2';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { lockSlug, getSlugStatus, normalizeSlug, ACADEMY_SLUG_PATTERN } from '../../lib/slugRegistry';
import { toPublicUrl } from '../../lib/storage';
import { processAndStoreImage, removeStoredImage, isHexColor, type LogoVariant } from '../branding/branding.service';
import { clearAcademyCache } from '../academies/academies.service';

const HEX_ERROR = 'accent_color must be a #RRGGBB hex value';

// Plans and commission settings, editable at any time. commission_months null = lifetime.
const settingsFields = {
    plans_mode:         z.enum(['public', 'custom']).optional(),
    commission_percent: z.number().min(0, 'commission_percent must be between 0 and 100').max(100, 'commission_percent must be between 0 and 100')
        .refine(value => Math.round(value * 100) / 100 === value, 'commission_percent allows at most 2 decimals').optional(),
    commission_months:  z.number().int('commission_months must be a whole number').positive('commission_months must be at least 1 (leave empty for lifetime)').nullable().optional(),
};

const createSchema = z.object({
    slug:         z.string().trim().min(1),
    name:         z.string().trim().min(1).max(100),
    name_ar:      z.string().trim().max(100).nullish(),
    accent_color: z.string().nullish(),
    ...settingsFields,
});

const updateSchema = z.object({
    name:         z.string().trim().min(1).max(100).optional(),
    name_ar:      z.string().trim().max(100).nullish(),
    accent_color: z.string().nullish(),
    ...settingsFields,
});

type AcademyRow = NonNullable<Awaited<ReturnType<typeof prisma.organizations.findFirst>>>;

function toAdminView(row: AcademyRow, workspaceCount: number, variationIds?: string[]) {
    return {
        id: row.id, slug: row.slug, name: row.name, name_ar: row.name_ar,
        logoUrl:      toPublicUrl(row.logo_key),
        logoDarkUrl:  toPublicUrl(row.logo_dark_key),
        accent_color: row.accent_color,
        version:      row.version,
        archived_at:  row.archived_at,
        created_at:   row.created_at,
        workspaceCount,
        plansMode:         row.plans_mode,
        commissionPercent: Number(row.commission_percent),
        commissionMonths:  row.commission_months,
        ...(variationIds ? { variationIds } : {}),
    };
}

async function countWorkspaces(organizationId: string): Promise<number> {
    return prisma.workspaces.count({ where: { organization_id: organizationId } });
}

/** Empty string / null clear the colour; anything else must be #RRGGBB. */
function isAcceptableAccent(value: string | null | undefined): boolean {
    return value === undefined || value === null || value === '' || isHexColor(value);
}

export async function listAcademies(_req: Request, res: Response) {
    const [rows, counts] = await Promise.all([
        prisma.organizations.findMany({ orderBy: { created_at: 'desc' } }),
        prisma.workspaces.groupBy({ by: ['organization_id'], where: { organization_id: { not: null } }, _count: { _all: true } }),
    ]);
    const countById = new Map(counts.map(c => [c.organization_id, c._count._all]));
    res.json({ academies: rows.map(row => toAdminView(row, countById.get(row.id) ?? 0)) });
}

export async function getAcademy(req: Request, res: Response) {
    const row = await prisma.organizations.findUnique({ where: { id: req.params.id as string } });
    if (!row) return res.status(404).json({ message: 'Academy not found' });
    const assigned = await prisma.organization_plan_variations.findMany({ where: { organization_id: row.id }, select: { variation_id: true } });
    res.json(toAdminView(row, await countWorkspaces(row.id), assigned.map(a => a.variation_id)));
}

export async function createAcademy(req: Request, res: Response) {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Invalid academy' });
    if (!isAcceptableAccent(parsed.data.accent_color)) return res.status(400).json({ message: HEX_ERROR });

    const slug = normalizeSlug(parsed.data.slug);
    if (!ACADEMY_SLUG_PATTERN.test(slug)) {
        return res.status(400).json({ message: 'Slug must be 3–40 characters: lowercase letters, digits and hyphens' });
    }

    const created = await prisma.$transaction(async (tx) => {
        await lockSlug(tx, slug);
        const status = await getSlugStatus(slug, { db: tx });
        if (status !== 'free') return { conflict: status };
        const row = await tx.organizations.create({
            data: {
                id: createId(), slug, name: parsed.data.name,
                name_ar:      parsed.data.name_ar || null,
                accent_color: parsed.data.accent_color || null,
                ...(parsed.data.plans_mode !== undefined ? { plans_mode: parsed.data.plans_mode } : {}),
                ...(parsed.data.commission_percent !== undefined ? { commission_percent: parsed.data.commission_percent } : {}),
                ...(parsed.data.commission_months !== undefined ? { commission_months: parsed.data.commission_months } : {}),
            },
        });
        return { row };
    });

    if ('conflict' in created) {
        const message = created.conflict === 'reserved'
            ? `"${slug}" is a reserved name and cannot be used`
            : `"${slug}" is already used by a ${created.conflict}`;
        return res.status(created.conflict === 'reserved' ? 400 : 409).json({ message });
    }
    clearAcademyCache();
    res.status(201).json(toAdminView(created.row, 0));
}

export async function updateAcademy(req: Request, res: Response) {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Invalid academy' });
    if (!isAcceptableAccent(parsed.data.accent_color)) return res.status(400).json({ message: HEX_ERROR });

    // The slug is deliberately not editable: it is the academy's public address.
    const { name, name_ar, accent_color, plans_mode, commission_percent, commission_months } = parsed.data;
    const result = await prisma.organizations.updateMany({
        where: { id: req.params.id as string },
        data: {
            ...(name !== undefined ? { name } : {}),
            ...(name_ar !== undefined ? { name_ar: name_ar || null } : {}),
            ...(accent_color !== undefined ? { accent_color: accent_color || null } : {}),
            ...(plans_mode !== undefined ? { plans_mode } : {}),
            ...(commission_percent !== undefined ? { commission_percent } : {}),
            ...(commission_months !== undefined ? { commission_months } : {}),
            version: { increment: 1 }, updated_at: new Date(),
        },
    });
    if (result.count === 0) return res.status(404).json({ message: 'Academy not found' });
    clearAcademyCache();
    return getAcademy(req, res);
}

export async function setAcademyArchived(req: Request, res: Response, archived: boolean) {
    const result = await prisma.organizations.updateMany({
        where: { id: req.params.id as string },
        data:  { archived_at: archived ? new Date() : null, updated_at: new Date() },
    });
    if (result.count === 0) return res.status(404).json({ message: 'Academy not found' });
    clearAcademyCache();
    return getAcademy(req, res);
}

function logoVariant(req: Request): LogoVariant {
    return req.query.variant === 'dark' ? 'dark' : 'light';
}

export async function uploadAcademyLogo(req: Request, res: Response) {
    if (!req.file) return res.status(400).json({ message: 'An image file is required' });
    const academy = await prisma.organizations.findUnique({ where: { id: req.params.id as string } });
    if (!academy) return res.status(404).json({ message: 'Academy not found' });

    const stored = await processAndStoreImage(req.file.buffer, `org-${academy.id}`, 'logo');
    if ('error' in stored) return res.status(400).json({ message: stored.error });

    const column = logoVariant(req) === 'dark' ? 'logo_dark_key' : 'logo_key';
    const previous = academy[column];
    await prisma.organizations.update({
        where: { id: academy.id },
        data:  { [column]: stored.key, version: { increment: 1 }, updated_at: new Date() },
    });
    await removeStoredImage(previous);
    clearAcademyCache();
    return getAcademy(req, res);
}

export async function removeAcademyLogo(req: Request, res: Response) {
    const academy = await prisma.organizations.findUnique({ where: { id: req.params.id as string } });
    if (!academy) return res.status(404).json({ message: 'Academy not found' });

    const column = logoVariant(req) === 'dark' ? 'logo_dark_key' : 'logo_key';
    const previous = academy[column];
    await prisma.organizations.update({
        where: { id: academy.id },
        data:  { [column]: null, version: { increment: 1 }, updated_at: new Date() },
    });
    await removeStoredImage(previous);
    clearAcademyCache();
    return getAcademy(req, res);
}
