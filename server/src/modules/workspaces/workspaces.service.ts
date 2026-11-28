import { createId } from '@paralleldrive/cuid2';
import { prisma } from '../../lib/prisma';
import { lockSlug, getSlugStatus } from '../../lib/slugRegistry';

export interface NewWorkspaceInput {
    ownerUserId:     string;
    name:            string;
    /** Already normalized. Pass `autoSuffix: true` when it was derived rather than typed by the user. */
    slug:            string;
    slugCustomized:  boolean;
    /** Academy to attribute the workspace to. Written once, here, and never changed afterwards. */
    organizationId?: string | null;
}

export class SlugUnavailableError extends Error {
    constructor(public slug: string, public reason: 'reserved' | 'workspace' | 'academy') {
        super(`Slug "${slug}" is not available`);
    }
}

/**
 * Creates a workspace on the Free plan (the same behaviour POST /workspaces has always had).
 * A taken slug gets the timestamp-suffix fallback; a reserved one is rejected so the caller can
 * answer 400. The slug check and the insert share one transaction + advisory lock, so a workspace
 * and an academy can never claim the same slug concurrently.
 */
export async function createFreePlanWorkspace(input: NewWorkspaceInput) {
    return prisma.$transaction(async (tx) => {
        let slug = input.slug;
        await lockSlug(tx, slug);

        const status = await getSlugStatus(slug, { db: tx });
        if (status === 'reserved') throw new SlugUnavailableError(slug, status);
        if (status !== 'free') {
            slug = `${slug}-${Date.now()}`;
            await lockSlug(tx, slug);
        }

        const workspace = await tx.workspaces.create({
            data: {
                id: createId(), slug, name: input.name, owner_id: input.ownerUserId,
                slug_customized: input.slugCustomized,
                ...(input.organizationId ? { organization_id: input.organizationId, attributed_at: new Date() } : {}),
            },
            select: { id: true, slug: true, name: true, owner_id: true, created_at: true },
        });

        const freePlan = await tx.plans.findFirst({ where: { name: 'free' }, select: { id: true } });
        if (freePlan) {
            await tx.workspace_subscriptions.create({
                data: { id: createId(), workspace_id: workspace.id, plan_id: freePlan.id },
            });
        }
        return workspace;
    });
}
