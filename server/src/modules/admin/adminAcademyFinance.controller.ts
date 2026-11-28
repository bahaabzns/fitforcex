import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import {
    currentStatementMonth, getAcademyStatement, isValidStatementMonth, listAcademyStatementMonths, recordPayout,
} from '../../lib/commission';
import { getAcademy } from './adminAcademies.controller';

const payoutSchema = z.object({
    month:          z.string().refine(isValidStatementMonth, 'month must look like 2026-11'),
    currency:       z.string().trim().min(1).max(10),
    amount:         z.number().positive('amount must be greater than 0')
        .refine(value => Math.round(value * 100) / 100 === value, 'amount allows at most 2 decimals'),
    transferred_at: z.string().datetime({ offset: true }).optional(),
    reference:      z.string().trim().max(200).nullish(),
    notes:          z.string().trim().max(1000).nullish(),
});

async function requireAcademy(req: Request, res: Response) {
    const academy = await prisma.organizations.findUnique({ where: { id: req.params.id as string } });
    if (!academy) res.status(404).json({ message: 'Academy not found' });
    return academy;
}

// ── Plan assignment ──────────────────────────────────────────────────────────────────────

/** Replaces the set of plan variations an academy in 'custom' plans mode offers. */
export async function setAcademyVariations(req: Request, res: Response) {
    const parsed = z.object({ variationIds: z.array(z.string().min(1)).max(500) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'variationIds must be an array of plan variation ids' });

    const academy = await requireAcademy(req, res);
    if (!academy) return;

    const ids = [...new Set(parsed.data.variationIds)];
    const found = await prisma.plan_variations.count({ where: { id: { in: ids } } });
    if (found !== ids.length) return res.status(400).json({ message: 'One or more plan variations do not exist' });

    await prisma.$transaction([
        prisma.organization_plan_variations.deleteMany({ where: { organization_id: academy.id } }),
        prisma.organization_plan_variations.createMany({ data: ids.map(variation_id => ({ organization_id: academy.id, variation_id })) }),
    ]);
    return getAcademy(req, res);
}

// ── Commission statements ────────────────────────────────────────────────────────────────

/** Month-by-month overview: earned, transferred and still owed, per currency. */
export async function getStatementMonths(req: Request, res: Response) {
    const academy = await requireAcademy(req, res);
    if (!academy) return;
    res.json({ currentMonth: currentStatementMonth(), months: await listAcademyStatementMonths(academy.id) });
}

/** One month's statement: totals per currency, every entry (voided ones flagged), and the payouts made. */
export async function getMonthStatement(req: Request, res: Response) {
    const academy = await requireAcademy(req, res);
    if (!academy) return;
    const month = req.params.month as string;
    if (!isValidStatementMonth(month)) return res.status(400).json({ message: 'month must look like 2026-11' });
    res.json({
        academy: {
            id: academy.id, name: academy.name,
            commissionPercent: Number(academy.commission_percent), commissionMonths: academy.commission_months,
        },
        ...(await getAcademyStatement(academy.id, month)),
    });
}

/** Records a manual transfer made to the academy against a statement month. */
export async function createPayout(req: Request, res: Response) {
    const academy = await requireAcademy(req, res);
    if (!academy) return;
    const parsed = payoutSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Invalid payout' });

    const payout = await recordPayout({
        organizationId: academy.id, month: parsed.data.month, currency: parsed.data.currency.toUpperCase(),
        amount: parsed.data.amount,
        transferredAt: parsed.data.transferred_at ? new Date(parsed.data.transferred_at) : new Date(),
        reference: parsed.data.reference || null, notes: parsed.data.notes || null,
    });
    res.status(201).json({ id: payout.id });
}

/** Undoes a payout that was recorded by mistake. */
export async function deletePayout(req: Request, res: Response) {
    const removed = await prisma.organization_payouts.deleteMany({
        where: { id: req.params.payoutId as string, organization_id: req.params.id as string },
    });
    if (removed.count === 0) return res.status(404).json({ message: 'Payout not found' });
    res.json({ message: 'Payout removed' });
}
