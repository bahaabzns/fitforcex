import { createId } from '@paralleldrive/cuid2';
import type { PoolClient } from 'pg';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';

/**
 * Academy commission.
 *
 * One `organization_commission_entries` row per collected payment from a workspace attributed to an
 * academy. The academy's rate is snapshotted on the row, so editing the rate later never rewrites
 * what was already earned. Money amounts are NUMERIC end to end (computed in SQL / Prisma.Decimal),
 * never floats.
 *
 * The entry is written inside applyPayment's transaction — the single choke point every payment
 * path goes through (gateway webhook, callback, poll, admin manual confirmation) — so a payment is
 * either paid with its commission recorded, or neither.
 */

/** Statements are monthly; a "month" is a calendar month in the market's own time zone, so a payment
 *  at 00:30 Cairo time on the 1st belongs to the new month, not the previous one. */
export const STATEMENT_TIME_ZONE = 'Africa/Cairo';

/**
 * Records the commission for a payment that was just marked paid. Call inside the payment's
 * transaction, after `paid_at` is set. No-op unless the workspace is attributed to an academy with a
 * rate above 0 and the payment falls inside the academy's commission window (commission_months counted
 * from the workspace's attribution date; NULL = lifetime). Base = the amount actually collected, i.e.
 * after any upgrade credit and including add-ons.
 *
 * Re-paying a payment that was un-paid in between (admin correction) revives its voided entry at the
 * current rate instead of creating a duplicate; a payment that is already paid never reaches here twice.
 */
export async function recordCommissionForPayment(db: Pick<PoolClient, 'query'>, paymentId: string): Promise<void> {
    await db.query(`
        INSERT INTO organization_commission_entries
            (id, organization_id, workspace_id, payment_id, base_amount, currency, rate_percent, commission_amount, paid_at)
        SELECT $2, o.id, w.id, p.id, p.amount, p.currency, o.commission_percent,
               ROUND(p.amount * o.commission_percent / 100, 2), p.paid_at
        FROM workspace_payments p
        JOIN workspaces w     ON w.id = p.workspace_id
        JOIN organizations o  ON o.id = w.organization_id
        WHERE p.id = $1
          AND p.paid_at IS NOT NULL
          AND p.amount > 0
          AND o.commission_percent > 0
          AND (o.commission_months IS NULL
               OR p.paid_at < COALESCE(w.attributed_at, w.created_at) + make_interval(months => o.commission_months))
        ON CONFLICT (payment_id) DO UPDATE SET
            voided_at = NULL,
            base_amount = EXCLUDED.base_amount, currency = EXCLUDED.currency,
            rate_percent = EXCLUDED.rate_percent, commission_amount = EXCLUDED.commission_amount,
            paid_at = EXCLUDED.paid_at
    `, [paymentId, createId()]);
}

/** A payment stopped being paid (refund, or an admin moved it back): its commission no longer counts. */
export async function voidCommissionForPayment(paymentId: string): Promise<void> {
    await prisma.organization_commission_entries.updateMany({
        where: { payment_id: paymentId, voided_at: null },
        data:  { voided_at: new Date() },
    });
}

/** An admin corrected a paid payment's amount or currency: bring its live entry in line, keeping the
 *  rate that was snapshotted when it was collected. */
export async function syncCommissionForPayment(paymentId: string): Promise<void> {
    await prisma.$executeRaw`
        UPDATE organization_commission_entries e
        SET base_amount = p.amount,
            currency = p.currency,
            commission_amount = ROUND(p.amount * e.rate_percent / 100, 2)
        FROM workspace_payments p
        WHERE p.id = e.payment_id AND e.payment_id = ${paymentId} AND e.voided_at IS NULL
    `;
}

// ── Statements ───────────────────────────────────────────────────────────────────────────

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidStatementMonth(value: unknown): value is string {
    return typeof value === 'string' && MONTH_PATTERN.test(value);
}

export function currentStatementMonth(): string {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: STATEMENT_TIME_ZONE, year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    const get = (type: string) => parts.find(p => p.type === type)!.value;
    return `${get('year')}-${get('month')}`;
}

function monthStartDate(month: string): Date {
    return new Date(`${month}-01T00:00:00.000Z`); // payouts store the month as a plain DATE
}

export interface CurrencyStatement {
    currency:        string;
    payments:        number;
    baseTotal:       string;
    commissionTotal: string;
    paidOut:         string;
    outstanding:     string;
}

export async function getAcademyStatement(organizationId: string, month: string) {
    const monthDate = monthStartDate(month);
    const monthWindow = Prisma.sql`
        paid_at >= (${month + '-01'}::date)::timestamp AT TIME ZONE ${STATEMENT_TIME_ZONE}
        AND paid_at < ((${month + '-01'}::date + interval '1 month'))::timestamp AT TIME ZONE ${STATEMENT_TIME_ZONE}`;

    const [totals, entries, payouts] = await Promise.all([
        prisma.$queryRaw<Array<{ currency: string; payments: number; base_total: Prisma.Decimal; commission_total: Prisma.Decimal }>>`
            SELECT currency,
                   (COUNT(*) FILTER (WHERE voided_at IS NULL))::int AS payments,
                   COALESCE(SUM(base_amount) FILTER (WHERE voided_at IS NULL), 0) AS base_total,
                   COALESCE(SUM(commission_amount) FILTER (WHERE voided_at IS NULL), 0) AS commission_total
            FROM organization_commission_entries
            WHERE organization_id = ${organizationId} AND ${monthWindow}
            GROUP BY currency`,
        prisma.$queryRaw<Array<Record<string, unknown>>>`
            SELECT e.id, e.workspace_id, w.name AS workspace_name, w.slug AS workspace_slug, e.payment_id,
                   e.base_amount, e.currency, e.rate_percent, e.commission_amount, e.paid_at, e.voided_at
            FROM organization_commission_entries e
            LEFT JOIN workspaces w ON w.id = e.workspace_id
            WHERE e.organization_id = ${organizationId}
              AND e.paid_at >= (${month + '-01'}::date)::timestamp AT TIME ZONE ${STATEMENT_TIME_ZONE}
              AND e.paid_at <  ((${month + '-01'}::date + interval '1 month'))::timestamp AT TIME ZONE ${STATEMENT_TIME_ZONE}
            ORDER BY e.paid_at ASC`,
        prisma.organization_payouts.findMany({
            where: { organization_id: organizationId, period_month: monthDate },
            orderBy: { transferred_at: 'asc' },
        }),
    ]);

    const currencies = new Set<string>([...totals.map(t => t.currency), ...payouts.map(p => p.currency)]);
    const statements: CurrencyStatement[] = [...currencies].sort().map(currency => {
        const total = totals.find(t => t.currency === currency);
        const commission = new Prisma.Decimal(total?.commission_total ?? 0);
        const paidOut = payouts.filter(p => p.currency === currency).reduce((sum, p) => sum.plus(p.amount), new Prisma.Decimal(0));
        return {
            currency,
            payments:        total?.payments ?? 0,
            baseTotal:       new Prisma.Decimal(total?.base_total ?? 0).toFixed(2),
            commissionTotal: commission.toFixed(2),
            paidOut:         paidOut.toFixed(2),
            outstanding:     commission.minus(paidOut).toFixed(2),
        };
    });

    return { month, statements, entries, payouts };
}

/** Month-by-month overview (newest first): what was earned, transferred and is still owed, per currency. */
export async function listAcademyStatementMonths(organizationId: string) {
    const [earned, paid] = await Promise.all([
        prisma.$queryRaw<Array<{ month: string; currency: string; payments: number; commission: Prisma.Decimal }>>`
            SELECT to_char(date_trunc('month', paid_at AT TIME ZONE ${STATEMENT_TIME_ZONE}), 'YYYY-MM') AS month,
                   currency,
                   (COUNT(*) FILTER (WHERE voided_at IS NULL))::int AS payments,
                   COALESCE(SUM(commission_amount) FILTER (WHERE voided_at IS NULL), 0) AS commission
            FROM organization_commission_entries
            WHERE organization_id = ${organizationId}
            GROUP BY 1, 2`,
        prisma.$queryRaw<Array<{ month: string; currency: string; amount: Prisma.Decimal }>>`
            SELECT to_char(period_month, 'YYYY-MM') AS month, currency, SUM(amount) AS amount
            FROM organization_payouts
            WHERE organization_id = ${organizationId}
            GROUP BY 1, 2`,
    ]);

    const rows = new Map<string, { month: string; currency: string; payments: number; commission: Prisma.Decimal; paidOut: Prisma.Decimal }>();
    const rowFor = (month: string, currency: string) => {
        const key = `${month}|${currency}`;
        if (!rows.has(key)) rows.set(key, { month, currency, payments: 0, commission: new Prisma.Decimal(0), paidOut: new Prisma.Decimal(0) });
        return rows.get(key)!;
    };
    for (const e of earned) { const r = rowFor(e.month, e.currency); r.payments = e.payments; r.commission = new Prisma.Decimal(e.commission); }
    for (const p of paid)   { rowFor(p.month, p.currency).paidOut = new Prisma.Decimal(p.amount); }

    return [...rows.values()]
        .sort((a, b) => (a.month === b.month ? a.currency.localeCompare(b.currency) : b.month.localeCompare(a.month)))
        .map(r => ({
            month: r.month, currency: r.currency, payments: r.payments,
            commissionTotal: r.commission.toFixed(2), paidOut: r.paidOut.toFixed(2),
            outstanding: r.commission.minus(r.paidOut).toFixed(2),
        }));
}

export async function recordPayout(input: {
    organizationId: string; month: string; currency: string; amount: number;
    transferredAt: Date; reference: string | null; notes: string | null;
}) {
    return prisma.organization_payouts.create({
        data: {
            id: createId(), organization_id: input.organizationId, period_month: monthStartDate(input.month),
            currency: input.currency, amount: input.amount, transferred_at: input.transferredAt,
            reference: input.reference, notes: input.notes,
        },
    });
}
