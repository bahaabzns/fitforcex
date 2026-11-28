/**
 * Read-only pre-flight for academies. Run it against production BEFORE creating the first academy.
 *
 *   npx ts-node src/scripts/verify-academy-slugs.ts epf another-academy
 *
 * For each candidate slug it reports whether the slug is free, or what already owns it (a workspace
 * whose trainee portal would collide, an existing academy, or a reserved name). It also lists any
 * existing workspace that already sits on a reserved slug. Writes nothing.
 */
import { prisma } from '../lib/prisma';
import { ACADEMY_SLUG_PATTERN, RESERVED_SLUGS, getSlugStatus, normalizeSlug } from '../lib/slugRegistry';

async function main(): Promise<void> {
    const candidates = process.argv.slice(2);

    const onReserved = await prisma.workspaces.findMany({
        where:  { slug: { in: [...RESERVED_SLUGS] } },
        select: { id: true, slug: true, name: true, archived_at: true },
    });
    console.log(`Workspaces already on a reserved slug: ${onReserved.length}`);
    for (const w of onReserved) {
        console.log(`  - ${w.slug} (${w.name}, id ${w.id}${w.archived_at ? ', archived' : ''})`);
    }

    if (!candidates.length) {
        console.log('\nNo candidate slugs given. Pass one or more: verify-academy-slugs.ts <slug> [<slug> ...]');
        return;
    }

    console.log('\nCandidate academy slugs:');
    let blocked = 0;
    for (const raw of candidates) {
        const slug = normalizeSlug(raw);
        if (!ACADEMY_SLUG_PATTERN.test(slug)) {
            console.log(`  ✗ ${raw} → "${slug}" is not a valid academy slug (3–40 chars: a-z, 0-9, hyphen)`);
            blocked++;
            continue;
        }
        const status = await getSlugStatus(slug);
        if (status === 'free') {
            console.log(`  ✓ ${slug} is free`);
        } else {
            blocked++;
            console.log(`  ✗ ${slug} is taken: ${status}`);
        }
    }
    if (blocked) process.exitCode = 1;
}

main()
    .catch((err) => { console.error(err); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
