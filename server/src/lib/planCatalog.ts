import { prisma } from './prisma';
import { formatPlanVariationLabel } from './planVariationLabel';

/**
 * Which plans a visitor or a workspace is offered.
 *
 *  - 'public'  — the main site's pricing: active plans shown on the landing page, and only their
 *                public variations (a variation flagged is_public = false is hidden from here).
 *  - 'academy' — an academy in 'custom' plans mode: exactly the variations assigned to it, whether
 *                or not they are public. Academies in 'public' mode use the public scope.
 *
 * This is the one place that decides plan visibility; the public /api/plans, the academy pages and
 * the in-app picker all go through it so they can never disagree.
 */
export type CatalogScope = { kind: 'public' } | { kind: 'academy'; organizationId: string };

/** The scope for a workspace (null/unattributed → public). An archived academy keeps serving its
 *  existing workspaces: attribution is permanent, so they must still be able to renew. */
export async function resolveCatalogScope(organizationId: string | null | undefined): Promise<CatalogScope> {
    if (!organizationId) return { kind: 'public' };
    const org = await prisma.organizations.findUnique({
        where: { id: organizationId }, select: { plans_mode: true },
    });
    return org?.plans_mode === 'custom' ? { kind: 'academy', organizationId } : { kind: 'public' };
}

export async function getWorkspaceCatalogScope(workspaceId: string): Promise<CatalogScope> {
    const workspace = await prisma.workspaces.findUnique({
        where: { id: workspaceId }, select: { organization_id: true },
    });
    return resolveCatalogScope(workspace?.organization_id);
}

const PLAN_FIELDS = {
    id: true, name: true, display_name: true, display_name_ar: true,
    subtitle: true, subtitle_ar: true,
    is_popular: true, max_team_seats: true,
    cta_text: true, cta_text_ar: true, cta_variant: true,
    features_header: true, features_header_ar: true,
    features_subheader: true, features_subheader_ar: true,
    features: true, features_ar: true, trial_days: true,
} as const;

export async function listPlanCatalog(scope: CatalogScope) {
    const plans = await prisma.plans.findMany({
        where:   scope.kind === 'public' ? { is_active: true, show_on_landing: true } : { is_active: true },
        select:  PLAN_FIELDS,
        orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
    });
    if (plans.length === 0) return [];

    const planIds = plans.map(p => p.id);
    const [links, activeVariations, assigned] = await Promise.all([
        prisma.plan_period_links.findMany({
            where:  { plan_id: { in: planIds }, payment_link: { not: null } },
            select: { plan_id: true, payment_link: true, billing_discounts: { select: { period_key: true } } },
        }),
        prisma.plan_variations.findMany({
            where:  { plan_id: { in: planIds }, is_active: true },
            select: {
                id: true, plan_id: true, max_clients: true, max_team_seats: true,
                price_monthly: true, currency: true, is_default: true, is_public: true,
            },
            orderBy: { sort_order: 'asc' },
        }),
        scope.kind === 'academy'
            ? prisma.organization_plan_variations.findMany({
                where: { organization_id: scope.organizationId }, select: { variation_id: true },
            })
            : Promise.resolve([]),
    ]);

    const assignedIds = new Set(assigned.map(a => a.variation_id));
    const offered = scope.kind === 'public'
        ? activeVariations.filter(v => v.is_public)
        : activeVariations.filter(v => assignedIds.has(v.id));

    const linkMap: Record<string, Record<string, string>> = {};
    for (const { plan_id, payment_link, billing_discounts } of links) {
        (linkMap[plan_id] ??= {})[billing_discounts.period_key] = payment_link!;
    }

    const offeredByPlan: Record<string, typeof offered> = {};
    for (const v of offered) (offeredByPlan[v.plan_id] ??= []).push(v);
    const hasActiveVariation = new Set(activeVariations.map(v => v.plan_id));

    const visiblePlans = plans.filter(plan => {
        if (scope.kind === 'academy') return (offeredByPlan[plan.id] ?? []).length > 0;
        // Public: a plan whose every active variation is hidden disappears; a plan with no variations
        // at all keeps showing exactly as it did before hidden variations existed.
        return (offeredByPlan[plan.id] ?? []).length > 0 || !hasActiveVariation.has(plan.id);
    });

    return visiblePlans.map(plan => ({
        ...plan,
        period_links: linkMap[plan.id] ?? {},
        variations: (offeredByPlan[plan.id] ?? []).map(({ is_public: _isPublic, ...v }) => ({
            ...v,
            label_en: formatPlanVariationLabel(v, 'en'),
            label_ar: formatPlanVariationLabel(v, 'ar'),
        })),
    }));
}

/**
 * May this workspace buy this variation? Public variations: anyone. A hidden variation: only
 * a workspace whose academy has it assigned, or one already on it (so renewals never break, even if
 * the academy later drops the assignment). Enforced at checkout because hiding a variation from the
 * pricing page alone would still let anyone holding its id buy it.
 */
export async function canPurchaseVariation(
    workspaceId: string, variation: { id: string; is_public: boolean },
): Promise<boolean> {
    if (variation.is_public) return true;

    const workspace = await prisma.workspaces.findUnique({
        where:  { id: workspaceId },
        select: { organization_id: true, workspace_subscriptions: { select: { variation_id: true } } },
    });
    if (workspace?.workspace_subscriptions?.variation_id === variation.id) return true;
    if (!workspace?.organization_id) return false;

    const link = await prisma.organization_plan_variations.findUnique({
        where: { organization_id_variation_id: { organization_id: workspace.organization_id, variation_id: variation.id } },
        select: { variation_id: true },
    });
    return !!link;
}
