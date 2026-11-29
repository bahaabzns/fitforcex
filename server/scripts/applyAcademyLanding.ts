/**
 * Saves a landing page config (a JSON file like scripts/academy-landing/drasherif.json) as an academy's DRAFT,
 * through the same validation as the Admin editor. It does not publish unless you pass --publish.
 *
 *   npx ts-node scripts/applyAcademyLanding.ts <academy-slug> <config.json> [--hero <image>] [--share <image>] [--favicon <image>] [--logo-dark <image>] [--publish]
 *   npx ts-node scripts/applyAcademyLanding.ts <academy-slug> --publish-only   (publish the draft as it is)
 *   npx ts-node scripts/applyAcademyLanding.ts <academy-slug> --reset     (unpublish and clear)
 *
 * Needs the 117_academy_landing migration to be applied (it runs when the API starts).
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';

import { prisma } from '../src/lib/prisma';
import { processAndStoreImage, removeStoredImage } from '../src/modules/branding/branding.service';
import { getLandingForAdmin, processLandingImage, publishDraft, resetLanding, saveDraft, LandingInvalidError, LandingPublishBlockedError } from '../src/modules/academies/landing.service';

async function main() {
    const args = process.argv.slice(2);
    const valueOf = (flag: string) => { const at = args.indexOf(flag); return at >= 0 ? args[at + 1] : undefined; };
    const imageFiles = { hero: valueOf('--hero'), share: valueOf('--share'), favicon: valueOf('--favicon') };
    const darkLogoFile = valueOf('--logo-dark');
    const flags = args.filter(arg => arg.startsWith('--'));
    const [slug, file] = args.filter((arg, at) => !arg.startsWith('--') && !['--hero', '--share', '--favicon', '--logo-dark'].includes(args[at - 1]));
    if (!slug || (!file && !flags.includes('--reset') && !flags.includes('--publish-only'))) throw new Error('Usage: applyAcademyLanding.ts <academy-slug> <config.json> [--publish] | <academy-slug> --reset');

    const academy = await prisma.organizations.findFirst({ where: { slug } });
    if (!academy) throw new Error(`No academy with slug "${slug}"`);

    if (flags.includes('--reset')) {
        await resetLanding(academy.id);
        console.log(`${slug}: landing page reset to the FitForce defaults`);
        return;
    }

    if (flags.includes('--publish-only')) {
        const published = await publishDraft(academy.id);
        console.log(`${slug}: published (version ${published.publishedVersion}).`);
        return;
    }

    // The academy's dark-background logo (shared with its sign-up and coach pages), same pipeline as the Admin upload.
    if (darkLogoFile) {
        const stored = await processAndStoreImage(readFileSync(darkLogoFile), `org-${academy.id}`, 'logo');
        if ('error' in stored) throw new Error(`dark logo: ${stored.error}`);
        await prisma.organizations.update({ where: { id: academy.id }, data: { logo_dark_key: stored.key, version: { increment: 1 }, updated_at: new Date() } });
        await removeStoredImage(academy.logo_dark_key);
        console.log('dark-background logo replaced.');
    }

    const config = JSON.parse(readFileSync(file, 'utf8'));
    const current = await getLandingForAdmin(academy.id);
    // Images already in the draft stay unless a flag replaces them.
    if (current.draftRaw.images) config.images = { ...current.draftRaw.images, ...config.images };
    // Images go through the same pipeline as the Admin upload (validated by content, re-encoded to WebP).
    for (const [slot, imagePath] of Object.entries(imageFiles) as Array<['hero' | 'share' | 'favicon', string | undefined]>) {
        if (!imagePath) continue;
        const stored = await processLandingImage(readFileSync(imagePath), academy.id, slot);
        if ('error' in stored) throw new Error(`${slot} image: ${stored.error}`);
        config.images = { ...config.images, [slot]: stored.ref };
        console.log(`${slot} image stored (${stored.ref.width}x${stored.ref.height}).`);
    }
    const saved = await saveDraft(academy.id, config, current.version);
    console.log(`${slug}: draft saved (version ${saved.version}).`);
    if (saved.publishProblems.length) console.log('Not publishable yet:', saved.publishProblems.map(problem => problem.message).join(' | '));

    if (flags.includes('--publish')) {
        const published = await publishDraft(academy.id);
        console.log(`${slug}: published (version ${published.publishedVersion}).`);
    } else {
        console.log('Not published. Review it in Admin → Academies → Landing, then press Publish.');
    }
}

main()
    .catch(error => {
        if (error instanceof LandingInvalidError) console.error('The config is not valid:\n - ' + error.errors.join('\n - '));
        else if (error instanceof LandingPublishBlockedError) console.error(error.message + ':\n - ' + error.problems.map(problem => problem.message).join('\n - '));
        else console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
