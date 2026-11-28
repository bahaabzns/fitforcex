'use client';

import { useEffect, useState } from 'react';
import api from '@/lib/axios';
import { Chip } from '@heroui/react/chip';
import { FieldLabel } from '@/app/components/Field';

function variationLabel(plan, variation) {
    const clients = variation.max_clients == null ? 'unlimited clients' : `${variation.max_clients} clients`;
    const price = variation.price_monthly == null ? 'custom price' : `${Number(variation.price_monthly).toLocaleString()} ${variation.currency}`;
    return `${plan.display_name} — ${clients} · ${price}`;
}

/**
 * Which plans an academy's page offers: the same as the public site, or a hand-picked set of plan
 * variations (including hidden ones that exist only for academies). Selection is controlled by the parent.
 */
export default function AcademyPlansField({ mode, onModeChange, variationIds, onVariationIdsChange }) {
    const [plans, setPlans] = useState(null);
    const [loadFailed, setLoadFailed] = useState(false);

    useEffect(() => {
        let cancelled = false;
        api.get('/api/admin/plans')
            .then(res => { if (!cancelled) setPlans(res.data); })
            .catch(() => { if (!cancelled) setLoadFailed(true); });
        return () => { cancelled = true; };
    }, []);

    function toggle(id) {
        onVariationIdsChange(variationIds.includes(id) ? variationIds.filter(v => v !== id) : [...variationIds, id]);
    }

    return (
        <div className="flex flex-col gap-2.5">
            <FieldLabel>Plans shown on the academy&apos;s page</FieldLabel>
            <label className="flex items-start gap-2 text-sm text-foreground cursor-pointer">
                <input type="radio" name="plans-mode" checked={mode === 'public'} onChange={() => onModeChange('public')} className="mt-1" />
                <span>The same plans as the public site</span>
            </label>
            <label className="flex items-start gap-2 text-sm text-foreground cursor-pointer">
                <input type="radio" name="plans-mode" checked={mode === 'custom'} onChange={() => onModeChange('custom')} className="mt-1" />
                <span>Its own set of plans (pick the variations below)</span>
            </label>

            {mode === 'custom' && (
                <div className="rounded-lg border border-border p-3 flex flex-col gap-3 max-h-64 overflow-y-auto">
                    {loadFailed && <p className="text-xs text-destructive">Couldn&apos;t load the plans.</p>}
                    {!plans && !loadFailed && <p className="text-xs text-muted-foreground">Loading plans…</p>}
                    {plans?.map(plan => (
                        <div key={plan.id} className="flex flex-col gap-1.5">
                            {(plan.variations ?? []).map(variation => (
                                <label key={variation.id} className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                                    <input type="checkbox" checked={variationIds.includes(variation.id)} onChange={() => toggle(variation.id)} className="rounded" />
                                    <span className="min-w-0 truncate">{variationLabel(plan, variation)}</span>
                                    {variation.is_public === false && <Chip size="sm" className="bg-purple-500/15 text-purple-700 shrink-0">hidden</Chip>}
                                    {variation.is_active === false && <Chip size="sm" className="bg-secondary text-muted-foreground shrink-0">inactive</Chip>}
                                </label>
                            ))}
                        </div>
                    ))}
                    {plans && variationIds.length === 0 && (
                        <p className="text-xs text-orange-600">
                            Nothing selected: this academy&apos;s page would show no plans. Hide variations from the public site in Plans, then pick them here.
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
