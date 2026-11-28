'use client';

import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/axios';
import { useDateFormatter } from '@/utils/useDateFormatter';
import { Trash2 } from 'lucide-react';
import { Skeleton } from '@heroui/react/skeleton';
import { Button } from '@heroui/react/button';
import { Chip } from '@heroui/react/chip';
import { TextField } from '@heroui/react/textfield';
import { Input } from '@heroui/react/input';
import AppModal from '@/app/components/Modal';
import { FieldLabel, FieldErrorText } from '@/app/components/Field';

const money = (value) => Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function errorMessage(err, fallback) {
    return err.response?.data?.message || err.response?.data?.error || fallback;
}

function commissionTerms(academy) {
    if (!academy || !academy.commissionPercent) return 'No commission is set for this academy.';
    const period = academy.commissionMonths ? `for the first ${academy.commissionMonths} month(s) after a student joins` : 'for life';
    return `${academy.commissionPercent}% of what is collected, ${period}.`;
}

/**
 * Monthly commission statement for one academy: what was collected from its linked workspaces, the
 * commission on it (rate as it was when each payment was collected), what has been transferred, and
 * what is still owed. Transfers are made by hand; this screen only records them.
 */
export default function AcademyStatementsModal({ academy, onClose }) {
    const { formatDate } = useDateFormatter();
    const [months, setMonths] = useState([]);
    const [month, setMonth] = useState(null);
    const [statement, setStatement] = useState(null);
    const [error, setError] = useState('');
    const [payout, setPayout] = useState({ currency: 'EGP', amount: '', reference: '', notes: '' });
    const [saving, setSaving] = useState(false);

    const loadMonths = useCallback(async () => {
        const res = await api.get(`/api/admin/academies/${academy.id}/statements`);
        setMonths(res.data.months);
        return res.data.currentMonth;
    }, [academy.id]);

    const loadStatement = useCallback(async (value) => {
        const res = await api.get(`/api/admin/academies/${academy.id}/statements/${value}`);
        setStatement(res.data);
    }, [academy.id]);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const current = await loadMonths();
                if (cancelled) return;
                setMonth(current);
                await loadStatement(current);
            } catch (err) {
                if (!cancelled) setError(errorMessage(err, 'Could not load the statements'));
            }
        })();
        return () => { cancelled = true; };
    }, [loadMonths, loadStatement]);

    async function pickMonth(value) {
        setMonth(value);
        setStatement(null);
        setError('');
        try { await loadStatement(value); } catch (err) { setError(errorMessage(err, 'Could not load this month')); }
    }

    async function refreshAll() {
        await Promise.all([loadMonths(), loadStatement(month)]);
    }

    async function recordTransfer() {
        const amount = Number(payout.amount);
        if (!payout.currency.trim()) { setError('Choose a currency'); return; }
        if (!Number.isFinite(amount) || amount <= 0) { setError('Enter the amount you transferred'); return; }
        setSaving(true);
        setError('');
        try {
            await api.post(`/api/admin/academies/${academy.id}/payouts`, {
                month, currency: payout.currency.trim(), amount,
                reference: payout.reference.trim() || null, notes: payout.notes.trim() || null,
            });
            setPayout(p => ({ ...p, amount: '', reference: '', notes: '' }));
            await refreshAll();
        } catch (err) {
            setError(errorMessage(err, 'Could not record the transfer'));
        } finally {
            setSaving(false);
        }
    }

    async function undoTransfer(payoutId) {
        setError('');
        try {
            await api.delete(`/api/admin/academies/${academy.id}/payouts/${payoutId}`);
            await refreshAll();
        } catch (err) {
            setError(errorMessage(err, 'Could not undo the transfer'));
        }
    }

    // Months that have activity, plus the current one so a fresh month can be opened and a transfer logged.
    const monthOptions = [...new Set([...(month ? [month] : []), ...months.map(m => m.month)])].sort().reverse();
    const owed = statement?.statements?.filter(s => Number(s.outstanding) !== 0) ?? [];

    return (
        <AppModal open onClose={onClose} title={`Statements — ${academy.name}`} size="xl">
            <div className="flex flex-col gap-5">
                <p className="text-sm text-muted-foreground">{commissionTerms(statement?.academy ?? academy)}</p>

                <div className="flex flex-wrap items-center gap-3">
                    <FieldLabel>Month</FieldLabel>
                    <select
                        value={month ?? ''}
                        onChange={e => pickMonth(e.target.value)}
                        className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none"
                    >
                        {monthOptions.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                    <span className="text-xs text-muted-foreground">Months follow Cairo time.</span>
                </div>

                {!statement ? (
                    <Skeleton className="h-32 rounded-xl" />
                ) : (
                    <>
                        {statement.statements.length === 0 ? (
                            <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">No commission was collected in {statement.month}.</p>
                        ) : (
                            <div className="grid gap-3 sm:grid-cols-2">
                                {statement.statements.map(s => (
                                    <div key={s.currency} className="rounded-xl border border-border p-4 flex flex-col gap-1.5">
                                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{s.currency}</span>
                                        <div className="text-sm text-foreground flex justify-between"><span>Payments</span><span className="tabular-nums">{s.payments}</span></div>
                                        <div className="text-sm text-foreground flex justify-between"><span>Collected</span><span className="tabular-nums">{money(s.baseTotal)}</span></div>
                                        <div className="text-sm text-foreground flex justify-between"><span>Commission</span><span className="tabular-nums">{money(s.commissionTotal)}</span></div>
                                        <div className="text-sm text-foreground flex justify-between"><span>Transferred</span><span className="tabular-nums">{money(s.paidOut)}</span></div>
                                        <div className={`text-sm font-semibold flex justify-between ${Number(s.outstanding) > 0 ? 'text-orange-600' : 'text-foreground'}`}>
                                            <span>Still owed</span><span className="tabular-nums">{money(s.outstanding)}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {statement.entries.length > 0 && (
                            <div className="rounded-xl border border-border overflow-hidden">
                                <div className="grid grid-cols-[1.4fr_auto_auto_auto_auto] gap-3 px-3 py-2 bg-secondary/50 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                    <span>Workspace</span><span>Paid</span><span className="text-end">Collected</span><span className="text-end">Rate</span><span className="text-end">Commission</span>
                                </div>
                                {statement.entries.map((e, idx) => (
                                    <div key={e.id} className={`grid grid-cols-[1.4fr_auto_auto_auto_auto] gap-3 px-3 py-2 text-sm items-center ${idx > 0 ? 'border-t border-border' : ''} ${e.voided_at ? 'opacity-50' : ''}`}>
                                        <span className="truncate text-foreground">
                                            {e.workspace_name ?? 'Deleted workspace'}
                                            {e.voided_at && <Chip size="sm" className="ms-2 bg-red-500/15 text-red-700">voided</Chip>}
                                        </span>
                                        <span className="text-xs text-muted-foreground">{formatDate(e.paid_at)}</span>
                                        <span className="text-end tabular-nums">{money(e.base_amount)} {e.currency}</span>
                                        <span className="text-end tabular-nums">{Number(e.rate_percent)}%</span>
                                        <span className="text-end tabular-nums font-medium">{money(e.commission_amount)}</span>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="flex flex-col gap-3">
                            <h3 className="text-sm font-semibold text-foreground">Transfers for {statement.month}</h3>
                            {statement.payouts.length === 0 && <p className="text-sm text-muted-foreground">Nothing transferred yet.</p>}
                            {statement.payouts.map(p => (
                                <div key={p.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                                    <span className="text-foreground">
                                        {money(p.amount)} {p.currency}
                                        <span className="ms-2 text-xs text-muted-foreground">{formatDate(p.transferred_at)}{p.reference ? ` · ${p.reference}` : ''}{p.notes ? ` · ${p.notes}` : ''}</span>
                                    </span>
                                    <Button size="sm" variant="ghost" onClick={() => undoTransfer(p.id)} aria-label="Undo this transfer"><Trash2 size={13} /></Button>
                                </div>
                            ))}

                            <div className="rounded-xl border border-border p-3 flex flex-col gap-3">
                                <span className="text-sm font-medium text-foreground">Record a transfer you made</span>
                                {owed.length > 0 && (
                                    <p className="text-xs text-muted-foreground">Still owed: {owed.map(s => `${money(s.outstanding)} ${s.currency}`).join(' · ')}</p>
                                )}
                                <div className="grid gap-3 sm:grid-cols-[90px_1fr_1fr]">
                                    <TextField variant="secondary" aria-label="Currency" value={payout.currency} onChange={v => setPayout(p => ({ ...p, currency: v }))}>
                                        <Input type="text" placeholder="EGP" />
                                    </TextField>
                                    <TextField variant="secondary" aria-label="Amount" value={payout.amount} onChange={v => setPayout(p => ({ ...p, amount: v }))}>
                                        <Input type="text" inputMode="decimal" placeholder="Amount" />
                                    </TextField>
                                    <TextField variant="secondary" aria-label="Reference" value={payout.reference} onChange={v => setPayout(p => ({ ...p, reference: v }))}>
                                        <Input type="text" placeholder="Reference (InstaPay no., …)" />
                                    </TextField>
                                </div>
                                <TextField variant="secondary" aria-label="Notes" value={payout.notes} onChange={v => setPayout(p => ({ ...p, notes: v }))}>
                                    <Input type="text" placeholder="Notes (optional)" />
                                </TextField>
                                <div className="flex justify-end">
                                    <Button color="primary" isDisabled={saving} onClick={recordTransfer}>Record transfer</Button>
                                </div>
                            </div>
                        </div>
                    </>
                )}

                <FieldErrorText msg={error} />
            </div>
        </AppModal>
    );
}
