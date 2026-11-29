import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import sharp from 'sharp';
import { IMAGE_SLOTS, LANDING_IMAGE_LIMITS, LANDING_LOCALES, SHOT_IDS, shotShapeProblem, type ImageSlot, type LandingConfig, type LandingLocale, type ShotId } from '../../lib/landingConfig';
import {
    LandingConflictError, LandingInvalidError, LandingPublishBlockedError, PREVIEW_TTL_SECONDS,
    clearDraftShots, clearLandingCache, getLandingForAdmin, processLandingImage, publishDraft, resetLanding, saveDraft, setDraftShot, signPreviewToken, storeShot,
} from '../academies/landing.service';
import { removeStoredImage } from '../branding/branding.service';

const saveSchema = z.object({
    baseVersion: z.number().int().min(0),
    config:      z.unknown(),
});

async function findAcademyId(req: Request): Promise<string | null> {
    const academy = await prisma.organizations.findUnique({ where: { id: req.params.id as string }, select: { id: true } });
    return academy?.id ?? null;
}

function adminId(req: Request): string | undefined {
    return req.admin?.adminId as string | undefined;
}

/** Maps the service's typed failures onto the project's response shapes. */
function respondToFailure(res: Response, error: unknown): boolean {
    if (error instanceof LandingInvalidError) { res.status(400).json({ message: 'The landing page settings are not valid', errors: error.errors }); return true; }
    if (error instanceof LandingConflictError) { res.status(409).json({ message: 'The landing page was changed by someone else — reload it and apply your edit again' }); return true; }
    if (error instanceof LandingPublishBlockedError) { res.status(422).json({ message: error.message, problems: error.problems }); return true; }
    return false;
}

export async function getAcademyLanding(req: Request, res: Response) {
    const id = await findAcademyId(req);
    if (!id) return res.status(404).json({ message: 'Academy not found' });
    res.json({ ...(await getLandingForAdmin(id)), limits: LANDING_IMAGE_LIMITS });
}

export async function saveAcademyLanding(req: Request, res: Response) {
    const parsed = saveSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'baseVersion (whole number) and config are required' });
    const id = await findAcademyId(req);
    if (!id) return res.status(404).json({ message: 'Academy not found' });
    try {
        res.json(await saveDraft(id, parsed.data.config, parsed.data.baseVersion, adminId(req)));
    } catch (error) {
        if (!respondToFailure(res, error)) throw error;
    }
}

export async function publishAcademyLanding(req: Request, res: Response) {
    const id = await findAcademyId(req);
    if (!id) return res.status(404).json({ message: 'Academy not found' });
    try {
        res.json(await publishDraft(id, adminId(req)));
    } catch (error) {
        if (!respondToFailure(res, error)) throw error;
    }
}

export async function resetAcademyLanding(req: Request, res: Response) {
    const id = await findAcademyId(req);
    if (!id) return res.status(404).json({ message: 'Academy not found' });
    res.json(await resetLanding(id, adminId(req)));
}

function imageSlot(req: Request): ImageSlot | null {
    return (IMAGE_SLOTS as readonly string[]).includes(req.params.slot as string) ? req.params.slot as ImageSlot : null;
}

/** Uploads straight into the draft (and bumps its version), so a refresh keeps the picture. */
export async function uploadAcademyLandingImage(req: Request, res: Response) {
    const slot = imageSlot(req);
    if (!slot) return res.status(404).json({ message: 'Unknown image' });
    if (!req.file) return res.status(400).json({ message: 'An image file is required' });
    const id = await findAcademyId(req);
    if (!id) return res.status(404).json({ message: 'Academy not found' });

    const stored = await processLandingImage(req.file.buffer, id, slot);
    if ('error' in stored) return res.status(400).json({ message: stored.error });

    const current = await getLandingForAdmin(id);
    const draft: LandingConfig = { ...current.draftRaw, images: { ...current.draftRaw.images, [slot]: stored.ref } };
    try {
        res.json(await saveDraft(id, draft, current.version, adminId(req)));
    } catch (error) {
        await removeStoredImage(stored.ref.key); // the draft did not take it: do not leave an orphan in storage
        if (!respondToFailure(res, error)) throw error;
    }
}

export async function removeAcademyLandingImage(req: Request, res: Response) {
    const slot = imageSlot(req);
    if (!slot) return res.status(404).json({ message: 'Unknown image' });
    const id = await findAcademyId(req);
    if (!id) return res.status(404).json({ message: 'Academy not found' });

    const current = await getLandingForAdmin(id);
    const { [slot]: _removed, ...images } = current.draftRaw.images ?? {};
    try {
        res.json(await saveDraft(id, { ...current.draftRaw, images }, current.version, adminId(req)));
    } catch (error) {
        if (!respondToFailure(res, error)) throw error;
    }
}

/** A short-lived token the public page accepts as `?preview=` to render this academy's draft. */
export async function createAcademyLandingPreview(req: Request, res: Response) {
    const id = await findAcademyId(req);
    if (!id) return res.status(404).json({ message: 'Academy not found' });
    clearLandingCache();
    res.json({ token: signPreviewToken(id), expiresInSeconds: PREVIEW_TTL_SECONDS });
}

// ── Product screenshots the admin uploads, one per screen and language ───────────────────
function shotParams(req: Request): { shotId: ShotId; locale: LandingLocale } | null {
    const { shotId, locale } = req.params as Record<string, string>;
    if (!(SHOT_IDS as readonly string[]).includes(shotId) || !(LANDING_LOCALES as readonly string[]).includes(locale)) return null;
    return { shotId: shotId as ShotId, locale: locale as LandingLocale };
}

export async function uploadAcademyShot(req: Request, res: Response) {
    const params = shotParams(req);
    if (!params) return res.status(404).json({ message: 'Unknown screen or language' });
    if (!req.file) return res.status(400).json({ message: 'An image file is required' });
    const id = await findAcademyId(req);
    if (!id) return res.status(404).json({ message: 'Academy not found' });

    const size = await sharp(req.file.buffer).metadata().catch(() => null);
    if (!size?.width || !size.height) return res.status(400).json({ message: 'Could not read the image — upload a valid PNG, JPG or WebP file' });
    const shapeProblem = shotShapeProblem(params.shotId, size.width, size.height);
    if (shapeProblem) return res.status(400).json({ message: shapeProblem });

    const stored = await storeShot(req.file.buffer, id, params.shotId, params.locale);
    if ('error' in stored) return res.status(400).json({ message: stored.error });
    try {
        res.json(await setDraftShot(id, params.shotId, params.locale, stored, adminId(req)));
    } catch (error) {
        await removeStoredImage(stored.key);
        if (stored.smallKey) await removeStoredImage(stored.smallKey);
        if (!respondToFailure(res, error)) throw error;
    }
}

export async function removeAcademyShot(req: Request, res: Response) {
    const params = shotParams(req);
    if (!params) return res.status(404).json({ message: 'Unknown screen or language' });
    const id = await findAcademyId(req);
    if (!id) return res.status(404).json({ message: 'Academy not found' });
    try {
        res.json(await setDraftShot(id, params.shotId, params.locale, null, adminId(req)));
    } catch (error) {
        if (!respondToFailure(res, error)) throw error;
    }
}

/** Back to FitForce's own screenshots everywhere. */
export async function clearAcademyShots(req: Request, res: Response) {
    const id = await findAcademyId(req);
    if (!id) return res.status(404).json({ message: 'Academy not found' });
    try {
        res.json(await clearDraftShots(id, adminId(req)));
    } catch (error) {
        if (!respondToFailure(res, error)) throw error;
    }
}
