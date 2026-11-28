/**
 * Dev helper: fills a sample landing page for an existing academy so the customised page can be seen
 * before the Admin editor exists. Goes through the real validation, image pipeline and publish checks.
 *
 *   npx ts-node scripts/seedAcademyLanding.ts <academy-slug>        (default slug: drasherif)
 *
 * Re-running replaces the draft and republishes. `--reset` unpublishes and clears it instead.
 */
import 'dotenv/config';
import sharp from 'sharp';
import { prisma } from '../src/lib/prisma';
import { getLandingForAdmin, processLandingImage, publishDraft, resetLanding, saveDraft } from '../src/modules/academies/landing.service';
import type { LandingConfig } from '../src/lib/landingConfig';

const SAMPLE_TEXT: LandingConfig['text'] = {
    en: {
        'hero.title': 'Coach smarter with Dr Sherif',
        'hero.highlight': 'and grow your clients.',
        'hero.subtitle': 'Training plans, nutrition and client check-ins in one place, built for the Dr Sherif coaching community.',
        'faq.title': 'Questions coaches ask',
        'cta.title': 'Join the Dr Sherif coaching community',
    },
    ar: {
        'hero.title': 'درّب بذكاء مع د. شريف',
        'hero.highlight': 'وحقق نتائج عملائك.',
        'hero.subtitle': 'خطط التدريب والتغذية ومتابعة العملاء في مكان واحد، مصمم لمجتمع المدربين مع د. شريف.',
        'faq.title': 'أسئلة يسألها المدربون',
        'cta.title': 'انضم إلى مجتمع المدربين مع د. شريف',
    },
};

async function heroImage(): Promise<Buffer> {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="1300">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff8a00"/><stop offset="1" stop-color="#7a1fa2"/></linearGradient></defs>
        <rect width="2400" height="1300" fill="url(#g)"/>
        <circle cx="1900" cy="300" r="380" fill="#ffffff" fill-opacity="0.12"/>
        <circle cx="500" cy="1050" r="520" fill="#ffffff" fill-opacity="0.10"/>
    </svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
}

async function main() {
    const args = process.argv.slice(2);
    const slug = args.find(arg => !arg.startsWith('--')) ?? 'drasherif';
    const flag = args.includes('--reset') ? '--reset' : null;
    const academy = await prisma.organizations.findFirst({ where: { slug } });
    if (!academy) throw new Error(`No academy with slug "${slug}"`);

    if (flag === '--reset') {
        await resetLanding(academy.id);
        console.log(`${slug}: landing page reset to the FitForce defaults`);
        return;
    }

    const image = await processLandingImage(await heroImage(), academy.id, 'hero');
    if ('error' in image) throw new Error(image.error);

    const config: LandingConfig = {
        theme: { accent: '#ff8a00' },
        sections: { faq: true, stats: false, coaches: false, app: false },
        links: { contact: { kind: 'whatsapp', value: '201000000000' } },
        images: { hero: image.ref },
        seo: {
            en: { title: 'Dr Sherif Coaching Platform', description: 'Training, nutrition and client management for coaches in the Dr Sherif community.' },
            ar: { title: 'منصة د. شريف للتدريب', description: 'التدريب والتغذية وإدارة العملاء للمدربين في مجتمع د. شريف.' },
        },
        text: SAMPLE_TEXT,
        lists: {
            en: { 'faq.items': [{ q: 'Who is this platform for?', a: 'Coaches in the Dr Sherif community who want one place for plans, nutrition and check-ins.' }, { q: 'Can I try it first?', a: 'Yes, you can start free and upgrade when you are ready.' }] },
            ar: { 'faq.items': [{ q: 'لمن هذه المنصة؟', a: 'للمدربين في مجتمع د. شريف الذين يريدون مكانًا واحدًا للخطط والتغذية والمتابعة.' }, { q: 'هل يمكنني التجربة أولًا؟', a: 'نعم، يمكنك البدء مجانًا والترقية عندما تكون مستعدًا.' }] },
        },
    };

    const current = await getLandingForAdmin(academy.id);
    await saveDraft(academy.id, config, current.version);
    const published = await publishDraft(academy.id);
    console.log(`${slug}: sample landing page published (version ${published.publishedVersion}). Contact number is a placeholder.`);
}

main().catch(error => { console.error(error instanceof Error ? error.message : error, (error as { errors?: string[] }).errors ?? ''); process.exitCode = 1; }).finally(() => prisma.$disconnect());
