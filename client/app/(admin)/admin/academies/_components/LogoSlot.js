'use client';

import { useState } from 'react';
import api from '@/lib/axios';
import { Upload, Trash2 } from 'lucide-react';
import { Button } from '@heroui/react/button';
import { FieldLabel } from '@/app/components/Field';

function errorMessage(err, fallback) {
    return err.response?.data?.message || err.response?.data?.error || fallback;
}

export default function LogoSlot({ label, url, variant, academyId, onChanged, onError }) {
    const [busy, setBusy] = useState(false);

    async function upload(event) {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setBusy(true);
        onError('');
        try {
            const form = new FormData();
            form.append('file', file);
            await api.post(`/api/admin/academies/${academyId}/logo?variant=${variant}`, form);
            onChanged();
        } catch (err) {
            onError(errorMessage(err, 'Could not upload the logo'));
        } finally {
            setBusy(false);
        }
    }

    async function clear() {
        setBusy(true);
        onError('');
        try {
            await api.delete(`/api/admin/academies/${academyId}/logo?variant=${variant}`);
            onChanged();
        } catch (err) {
            onError(errorMessage(err, 'Could not clear the logo'));
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="flex flex-col gap-1.5">
            <FieldLabel>{label}</FieldLabel>
            <div className={`flex items-center gap-3 rounded-lg border border-border p-3 ${variant === 'dark' ? 'bg-zinc-900' : 'bg-white'}`}>
                {url
                    // eslint-disable-next-line @next/next/no-img-element -- admin-uploaded, already re-encoded server-side
                    ? <img src={url} alt={label} className="h-10 max-w-[160px] object-contain" />
                    : <span className="text-xs text-zinc-500">No logo</span>}
                <div className="ms-auto flex gap-2">
                    <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground ${busy ? 'pointer-events-none opacity-50' : ''}`}>
                        <Upload size={13} /> {url ? 'Replace' : 'Upload'}
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={upload} />
                    </label>
                    {url && (
                        <Button size="sm" variant="ghost" isDisabled={busy} onClick={clear} aria-label={`Clear ${label}`}>
                            <Trash2 size={13} />
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
}
