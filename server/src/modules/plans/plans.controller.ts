import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../lib/prisma';
import { listPlanCatalog } from '../../lib/planCatalog';

export async function getPlans(_req: Request, res: Response, next: NextFunction) {
    try {
        // Visibility rules (hidden variations, academy sets) live in lib/planCatalog.ts.
        res.json(await listPlanCatalog({ kind: 'public' }));
    } catch (err) {
        next(err);
    }
}

export async function getBillingDiscounts(_req: Request, res: Response, next: NextFunction) {
    try {
        const discounts = await prisma.billing_discounts.findMany({
            where: { is_active: true },
            select: {
                id: true, period_key: true, label: true, label_ar: true,
                save_label: true, save_label_ar: true, discount_percent: true, months: true,
            },
            orderBy: { sort_order: 'asc' },
        });
        res.json(discounts);
    } catch (err) {
        next(err);
    }
}

// ── Landing-page stats ───────────────────────────────────────────────────────
// Public, aggregate-only numbers for the marketing page (no names, no emails). "Coaches" follows
// the Super Admin dashboard (workspaces that are not archived); clients and plans are the live
// totals. Cached briefly so a traffic spike never turns into a spike of count queries.
const LANDING_STATS_TTL_MS = 5 * 60 * 1000;
let landingStatsCache: { at: number; data: { coaches: number; clients: number; plans: number } } | null = null;

export async function getLandingStats(_req: Request, res: Response, next: NextFunction) {
    try {
        if (!landingStatsCache || Date.now() - landingStatsCache.at > LANDING_STATS_TTL_MS) {
            const [coaches, clients, nutritionPlans, trainingPlans] = await Promise.all([
                prisma.workspaces.count({ where: { archived_at: null } }),
                prisma.clients.count({ where: { deleted_at: null, archived_at: null, is_demo: false } }),
                prisma.nutrition_plans.count({ where: { OR: [{ client_id: null }, { clients: { is_demo: false } }] } }),
                prisma.$queryRaw<[{ count: number }]>`
                    SELECT COUNT(*)::int AS count FROM training_plans tp
                    WHERE NOT EXISTS (SELECT 1 FROM clients c WHERE c.id = tp.client_id AND c.is_demo = TRUE)`
                    .then(([row]) => row.count),
            ]);
            landingStatsCache = { at: Date.now(), data: { coaches, clients, plans: nutritionPlans + trainingPlans } };
        }
        res.set('Cache-Control', 'public, max-age=300').json(landingStatsCache.data);
    } catch (err) {
        next(err);
    }
}
