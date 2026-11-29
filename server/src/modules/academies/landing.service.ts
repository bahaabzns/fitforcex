import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import { Prisma } from '@prisma/client';
import { createId } from '@paralleldrive/cuid2';
import { prisma } from '../../lib/prisma';
import { env } from '../../config/env';
import { putBuffer, toPublicUrl } from '../../lib/storage';
import { removeStoredImage } from '../branding/branding.service';
import {
    IMAGE_SLOTS, LANDING_IMAGE_LIMITS, landingImageFolder, publishProblems, referencedImageKeys,
    validateLandingConfig, type ImageRef, type ImageSlot, type LandingConfig, type LandingLocale, type PublishProblem, type ShotId, type ShotRef,
} from '../../lib/landingConfig';
import { TtlCache } from '../../lib/ttlCache';

const ALLOWED_IMAGE_FORMATS = ['jpeg', 'png', 'webp'];
const MAX_INPUT_PIXELS = 40_000_000;
const PREVIEW_TOKEN_TTL_SECONDS = 30 * 60;
const PREVIEW_AUDIENCE = 'academy-landing-preview';
const PUBLISHED_CACHE_TTL_MS = env.NODE_ENV === 'test' ? 0 : 30_000;

const publishedCache = new TtlCache<LandingConfig | null>({ ttlMs: PUBLISHED_CACHE_TTL_MS, maxEntries: 500 });
export const clearLandingCache = () => publishedCache.clear();

export class LandingConflictError extends Error {}
export class LandingPublishBlockedError extends Error {
    constructor(public problems: PublishProblem[]) { super('Landing page cannot be published yet'); }
}
export class LandingInvalidError extends Error {
    constructor(public errors: string[]) { super('Landing config is invalid'); }
}

// ── What the public page receives ────────────────────────────────────────────────────────
export interface PublicShot { url: string; smallUrl?: string; width: number; height: number }
export interface PublicLandingConfig extends Omit<LandingConfig, 'images' | 'shots'> {
    images?: Partial<Record<ImageSlot, { url: string; width: number; height: number }>>;
    shots?: Partial<Record<ShotId, Partial<Record<LandingLocale, PublicShot>>>>;
}

/** Storage keys become public URLs; nothing else about the row leaves the server. */
export function toPublicLanding(config: LandingConfig | null | undefined): PublicLandingConfig {
    const { images, shots, ...rest } = config ?? {};
    const publicImages: NonNullable<PublicLandingConfig['images']> = {};
    for (const slot of IMAGE_SLOTS) {
        const ref = images?.[slot];
        const url = ref && toPublicUrl(ref.key);
        if (ref && url) publicImages[slot] = { url, width: ref.width, height: ref.height };
    }
    const publicShots: NonNullable<PublicLandingConfig['shots']> = {};
    for (const [shotId, perLocale] of Object.entries(shots ?? {}) as Array<[ShotId, Partial<Record<LandingLocale, ShotRef>>]>) {
        for (const [locale, ref] of Object.entries(perLocale ?? {}) as Array<[LandingLocale, ShotRef | undefined]>) {
            const url = ref && toPublicUrl(ref.key);
            if (!ref || !url) continue;
            const smallUrl = ref.smallKey ? toPublicUrl(ref.smallKey) : null;
            publicShots[shotId] = { ...publicShots[shotId], [locale]: { url, ...(smallUrl ? { smallUrl } : {}), width: ref.width, height: ref.height } };
        }
    }
    return {
        ...rest,
        ...(Object.keys(publicImages).length ? { images: publicImages } : {}),
        ...(Object.keys(publicShots).length ? { shots: publicShots } : {}),
    };
}

/** What visitors see: the published config, or null when the academy never published one. */
export async function getPublishedLanding(organizationId: string): Promise<LandingConfig | null> {
    return publishedCache.getOrLoad(organizationId, async () => {
        const row = await prisma.organization_landing_pages.findUnique({ where: { organization_id: organizationId } });
        return (row?.published as LandingConfig | null) ?? null;
    });
}

// ── Admin: draft ─────────────────────────────────────────────────────────────────────────
export async function getLandingForAdmin(organizationId: string) {
    const row = await prisma.organization_landing_pages.findUnique({ where: { organization_id: organizationId } });
    const draft = (row?.draft ?? {}) as LandingConfig;
    return {
        draft:            toPublicLanding(draft),
        draftRaw:         draft,
        version:          row?.version ?? 0,
        isPublished:      !!row?.published,
        publishedVersion: row?.published_version ?? null,
        publishedAt:      row?.published_at ?? null,
        // Never published: there is something to publish only when the draft holds content (a reset leaves it empty).
        hasUnpublishedChanges: !!row && (row.published ? row.published_version !== row.version : Object.keys(draft).length > 0),
        publishProblems:  publishProblems(draft),
    };
}

/**
 * Saves the draft. `baseVersion` is the version the editor loaded: if somebody saved since, the save is
 * refused rather than silently overwriting their work. Images the new draft no longer references are
 * removed from storage, unless the published page still uses them.
 */
export async function saveDraft(organizationId: string, input: unknown, baseVersion: number, updatedBy?: string) {
    const result = validateLandingConfig(input, organizationId);
    if (!result.ok) throw new LandingInvalidError(result.errors);

    const current = await prisma.organization_landing_pages.findUnique({ where: { organization_id: organizationId } });
    if ((current?.version ?? 0) !== baseVersion) throw new LandingConflictError();

    const row = current
        ? await prisma.organization_landing_pages.updateMany({
            where: { organization_id: organizationId, version: baseVersion },
            data:  { draft: result.config as object, version: { increment: 1 }, updated_by: updatedBy ?? null, updated_at: new Date() },
        })
        : await prisma.organization_landing_pages.create({
            data: { organization_id: organizationId, draft: result.config as object, version: 1, updated_by: updatedBy ?? null },
        }).then(() => ({ count: 1 }));
    if (row.count === 0) throw new LandingConflictError();

    await removeUnreferencedImages(organizationId, current?.draft as LandingConfig | undefined, result.config, current?.published as LandingConfig | null);
    return getLandingForAdmin(organizationId);
}

export async function publishDraft(organizationId: string, updatedBy?: string) {
    const row = await prisma.organization_landing_pages.findUnique({ where: { organization_id: organizationId } });
    const draft = (row?.draft ?? {}) as LandingConfig;
    const problems = publishProblems(draft);
    if (!row || problems.length) throw new LandingPublishBlockedError(problems.length ? problems : publishProblems({}));

    const previous = row.published as LandingConfig | null;
    await prisma.organization_landing_pages.update({
        where: { organization_id: organizationId },
        data:  { published: row.draft as object, published_version: row.version, published_at: new Date(), updated_by: updatedBy ?? null },
    });
    clearLandingCache();
    await removeUnreferencedImages(organizationId, previous ?? undefined, draft, draft);
    return getLandingForAdmin(organizationId);
}

/** Back to the FitForce defaults: unpublishes the page and empties the draft. */
export async function resetLanding(organizationId: string, updatedBy?: string) {
    const row = await prisma.organization_landing_pages.findUnique({ where: { organization_id: organizationId } });
    if (!row) return getLandingForAdmin(organizationId);
    await prisma.organization_landing_pages.update({
        where: { organization_id: organizationId },
        data:  { draft: {}, published: Prisma.DbNull, published_version: null, published_at: null, version: { increment: 1 }, updated_by: updatedBy ?? null },
    });
    clearLandingCache();
    await removeUnreferencedImages(organizationId, row.draft as LandingConfig, {}, null);
    await removeUnreferencedImages(organizationId, row.published as LandingConfig | undefined, {}, null);
    return getLandingForAdmin(organizationId);
}

// ── Images ───────────────────────────────────────────────────────────────────────────────
export type LandingImageResult = { ref: ImageRef } | { error: string };

/**
 * Hero: kept wide (2400px max), shown as a framed picture. Share: cropped to 1200×630, the size social
 * networks expect. Favicon: fitted into a transparent 512×512 square and kept as a PNG. All are validated by
 * decoded content and stripped of metadata; hero and share are re-encoded to WebP.
 */
export async function processLandingImage(buffer: Buffer, organizationId: string, slot: ImageSlot): Promise<LandingImageResult> {
    const meta = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata().catch(() => null);
    if (!meta) return { error: 'Could not read the image — upload a valid PNG, JPG or WebP file' };
    if (!meta.format || !ALLOWED_IMAGE_FORMATS.includes(meta.format) || !meta.width || !meta.height) {
        return { error: 'Unsupported image type — use PNG, JPG or WebP' };
    }
    if (meta.pages && meta.pages > 1) return { error: 'Animated images are not supported' };

    const limits = LANDING_IMAGE_LIMITS;
    const [minWidth, minHeight] = ({
        hero:    [limits.heroMinWidthPx, limits.heroMinHeightPx],
        share:   [limits.shareMinWidthPx, limits.shareMinHeightPx],
        favicon: [limits.faviconMinPx, limits.faviconMinPx],
    } as const)[slot];
    if (meta.width < minWidth || meta.height < minHeight) return { error: `Image is too small — at least ${minWidth}×${minHeight}px` };

    const base = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).rotate(); // applies EXIF orientation; output drops metadata
    const isFavicon = slot === 'favicon';
    const pipeline = slot === 'hero'
        ? base.resize({ width: limits.heroOutputWidth, withoutEnlargement: true })
        : isFavicon
            ? base.resize({ width: limits.faviconSize, height: limits.faviconSize, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
            : base.resize({ width: limits.shareWidth, height: limits.shareHeight, fit: 'cover' });
    const { data, info } = await (isFavicon ? pipeline.png() : pipeline.webp({ quality: 82 })).toBuffer({ resolveWithObject: true });

    const extension = isFavicon ? 'png' : 'webp';
    const key = await putBuffer(`branding/${landingImageFolder(organizationId)}`, `${slot}-${Date.now()}-${createId().slice(0, 8)}.${extension}`, data, `image/${extension}`);
    return { ref: { key, width: info.width, height: info.height } };
}

const SHOT_MAX_WIDTH_PX = 2400;
const SHOT_SMALL_WIDTH_PX = 1200;

/**
 * Stores one screenshot of a product screen: validated by content, kept at its own size (up to 2400px wide) as WebP, plus
 * a 1200px copy for phones when it is wider than that (desktop screens only; phone screens are already small).
 */
export async function storeShot(buffer: Buffer, organizationId: string, shotId: ShotId, locale: LandingLocale): Promise<ShotRef | { error: string }> {
    const meta = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata().catch(() => null);
    if (!meta?.width || !meta.height || !meta.format || !ALLOWED_IMAGE_FORMATS.includes(meta.format)) return { error: 'Not a valid PNG, JPG or WebP image' };

    const full = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).rotate()
        .resize({ width: SHOT_MAX_WIDTH_PX, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
    const folder = `branding/${landingImageFolder(organizationId)}`;
    const stamp = `${Date.now()}-${createId().slice(0, 8)}`;
    const key = await putBuffer(folder, `shot-${shotId}-${locale}-${stamp}.webp`, full.data, 'image/webp');

    let smallKey: string | undefined;
    if (full.info.width > SHOT_SMALL_WIDTH_PX) {
        const small = await sharp(full.data).resize({ width: SHOT_SMALL_WIDTH_PX }).webp({ quality: 80 }).toBuffer();
        smallKey = await putBuffer(folder, `shot-${shotId}-${locale}-${stamp}-m.webp`, small, 'image/webp');
    }
    return { key, width: full.info.width, height: full.info.height, ...(smallKey ? { smallKey } : {}) };
}

/** Sets (or, with `ref` null, removes) the academy's screenshot of one screen in one language, in the draft. */
export async function setDraftShot(organizationId: string, shotId: ShotId, locale: LandingLocale, ref: ShotRef | null, updatedBy?: string) {
    for (let attempt = 0; attempt < 2; attempt++) {
        const current = await getLandingForAdmin(organizationId);
        const shots = { ...current.draftRaw.shots };
        const perLocale = { ...shots[shotId] };
        if (ref) perLocale[locale] = ref; else delete perLocale[locale];
        if (Object.keys(perLocale).length) shots[shotId] = perLocale; else delete shots[shotId];
        const { shots: _previous, ...rest } = current.draftRaw;
        try {
            return await saveDraft(organizationId, { ...rest, ...(Object.keys(shots).length ? { shots } : {}) }, current.version, updatedBy);
        } catch (error) {
            if (!(error instanceof LandingConflictError) || attempt === 1) throw error; // someone saved meanwhile: re-read once and retry
        }
    }
    throw new LandingConflictError();
}

/** Back to FitForce's own screenshots: removes every academy screenshot from the draft. */
export async function clearDraftShots(organizationId: string, updatedBy?: string) {
    const current = await getLandingForAdmin(organizationId);
    const { shots: _previous, ...rest } = current.draftRaw;
    return saveDraft(organizationId, rest, current.version, updatedBy);
}

/** Deletes images that were referenced before, are not in the new draft, and are not live. */
async function removeUnreferencedImages(
    organizationId: string, before: LandingConfig | undefined, draft: LandingConfig, published: LandingConfig | null | undefined,
) {
    const stillUsed = new Set([...referencedImageKeys(draft), ...referencedImageKeys(published)]);
    const folder = `branding/${landingImageFolder(organizationId)}/`;
    for (const key of referencedImageKeys(before)) {
        if (!stillUsed.has(key) && key.startsWith(folder)) await removeStoredImage(key);
    }
}

// ── Preview ──────────────────────────────────────────────────────────────────────────────
/** Short-lived token that lets the public page render the DRAFT of exactly one academy. */
export function signPreviewToken(organizationId: string): string {
    return jwt.sign({ org: organizationId }, env.JWT_SECRET, { audience: PREVIEW_AUDIENCE, expiresIn: PREVIEW_TOKEN_TTL_SECONDS });
}

export function verifyPreviewToken(token: unknown, organizationId: string): boolean {
    if (typeof token !== 'string' || token.length > 1000) return false;
    try {
        const payload = jwt.verify(token, env.JWT_SECRET, { audience: PREVIEW_AUDIENCE }) as { org?: string };
        return payload.org === organizationId;
    } catch {
        return false;
    }
}

export async function getDraftLanding(organizationId: string): Promise<LandingConfig> {
    const row = await prisma.organization_landing_pages.findUnique({ where: { organization_id: organizationId } });
    return (row?.draft ?? {}) as LandingConfig;
}

export const PREVIEW_TTL_SECONDS = PREVIEW_TOKEN_TTL_SECONDS;
