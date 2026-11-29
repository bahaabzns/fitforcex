'use client';

import { useState } from 'react';
import api from '@/lib/axios';
import { LANDING_SHOTS } from '@/lib/landingConfig';
import { Upload, Trash2 } from 'lucide-react';
import { Button } from '@heroui/react/button';
import { Chip } from '@heroui/react/chip';
import { Panel, errorMessage } from './LandingFields';

// Every picture of the product on the landing page, in page order. Ids match LANDING_SHOTS (lib/landingConfig.js) and the server.
const SCREENS = [
    ['dashboard', 'Dashboard (top of the page)'],
    ['addClient', 'Add client dialog'],
    ['nutrition', 'Nutrition plan'],
    ['foodDiary', 'Client overview and measurements'],
    ['finance', 'Transactions'],
    ['clients', 'Clients list'],
    ['phoneNutrition', 'Phone: nutrition plan'],
    ['training', 'Phone: training plan'],
    ['shopping', 'Phone: shopping list'],
    ['swap', 'Phone: swap a food'],
    ['bringForms', 'Import a Google Form dialog'],
    ['bringExercises', 'Add an exercise dialog'],
];
const LOCALES = [['en', 'English'], ['ar', 'العربية']];
const FLEXIBLE_SHAPE = new Set(['bringForms', 'bringExercises']);

const countShots = (shots) => Object.values(shots ?? {}).reduce((sum, perLocale) => sum + Object.keys(perLocale).length, 0);

function Slot({ academyId, shotId, locale, shot, beforeChange, onChanged, onError }) {
    const [busy, setBusy] = useState(false);
    const url = `/api/admin/academies/${academyId}/landing/shots/${shotId}/${locale}`;

    async function run(action) {
        setBusy(true);
        onError('');
        try {
            if (!(await beforeChange())) return;
            await action();
            await onChanged();
        } catch (err) {
            onError(errorMessage(err, 'Could not change the screenshot'));
        } finally {
            setBusy(false);
        }
    }

    function upload(event) {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        run(() => {
            const form = new FormData();
            form.append('file', file);
            return api.post(url, form);
        });
    }

    return (
        <div className="flex items-center gap-2">
            {shot
                // eslint-disable-next-line @next/next/no-img-element -- admin-uploaded, already re-encoded server-side
                ? <img src={shot.smallUrl ?? shot.url} alt="" className="h-10 w-16 rounded border border-border object-cover object-top" />
                : <span className="flex h-10 w-16 items-center justify-center rounded border border-dashed border-border text-[10px] text-muted-foreground">FitForce</span>}
            <label className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-xs text-foreground ${busy ? 'pointer-events-none opacity-50' : ''}`}>
                <Upload size={12} /> {shot ? 'Replace' : 'Upload'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={upload} />
            </label>
            {shot && (
                <Button size="sm" variant="ghost" isDisabled={busy} aria-label="Use the FitForce screenshot" onClick={() => run(() => api.delete(url))}>
                    <Trash2 size={12} />
                </Button>
            )}
        </div>
    );
}

/**
 * The pictures of the product on the landing page (a dashboard and a phone, in both languages). By default they are FitForce's own;
 * here the academy's own screenshots replace them one by one. Each upload goes straight to the draft.
 */
export default function ScreenshotsPanel({ academyId, draftShots, beforeChange, onChanged, onError }) {
    const [busy, setBusy] = useState(false);
    const customCount = countShots(draftShots);

    async function clearAll() {
        setBusy(true);
        onError('');
        try {
            if (!(await beforeChange())) return;
            await api.delete(`/api/admin/academies/${academyId}/landing/shots`);
            await onChanged();
        } catch (err) {
            onError(errorMessage(err, 'Could not remove the screenshots'));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Panel title="Product screenshots" hint="The landing page shows the app on a dashboard and on a phone. Those are FitForce's own until you upload the academy's. Each picture must have the shape shown next to its name (PNG, JPG or WebP, up to 3 MB).">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Chip size="sm" color={customCount ? 'success' : 'default'}>
                    {customCount ? `${customCount} of ${SCREENS.length * LOCALES.length} pictures are the academy's own` : 'Showing the FitForce screenshots'}
                </Chip>
                <Button size="sm" variant="ghost" isDisabled={busy || customCount === 0} onClick={clearAll}>Use the FitForce screenshots</Button>
            </div>
            <div className="overflow-hidden rounded-lg border border-border">
                <div className="grid grid-cols-[1.3fr_1fr_1fr] gap-3 bg-secondary/50 px-3 py-2 text-xs font-semibold text-muted-foreground">
                    <span>Screen</span>{LOCALES.map(([code, label]) => <span key={code}>{label}</span>)}
                </div>
                {SCREENS.map(([shotId, label]) => (
                    <div key={shotId} className="grid grid-cols-[1.3fr_1fr_1fr] items-center gap-3 border-t border-border px-3 py-2">
                        <div>
                            <p className="text-sm text-foreground">{label}</p>
                            <p className="text-[11px] text-muted-foreground">
                                {FLEXIBLE_SHAPE.has(shotId) ? 'about 2:1, e.g. ' : ''}{LANDING_SHOTS[shotId].w}×{LANDING_SHOTS[shotId].h}
                            </p>
                        </div>
                        {LOCALES.map(([code]) => (
                            <Slot
                                key={code} academyId={academyId} shotId={shotId} locale={code} shot={draftShots?.[shotId]?.[code]}
                                beforeChange={beforeChange} onChanged={onChanged} onError={onError}
                            />
                        ))}
                    </div>
                ))}
            </div>
            <p className="text-xs text-muted-foreground">Like every edit here, this changes the draft. Press Publish to put it on the live page.</p>
        </Panel>
    );
}
