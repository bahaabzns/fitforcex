'use client';

import { useState } from 'react';
import api from '@/lib/axios';
import { Upload, Trash2 } from 'lucide-react';
import { Button } from '@heroui/react/button';
import { TextField } from '@heroui/react/textfield';
import { Input } from '@heroui/react/input';
import { TextArea } from '@heroui/react/textarea';
import { FieldLabel } from '@/app/components/Field';

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function errorMessage(err, fallback) {
    const data = err.response?.data;
    return data?.errors?.length ? `${data.message}: ${data.errors.slice(0, 3).join('; ')}` : data?.message || data?.error || fallback;
}

export function Panel({ title, hint, children }) {
    return (
        <section className="flex flex-col gap-4 rounded-xl border border-border p-4">
            <div>
                <h2 className="text-base font-semibold text-foreground">{title}</h2>
                {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
            </div>
            {children}
        </section>
    );
}

/** One text, with the FitForce default shown as the placeholder: empty = use the default. */
export function TextValue({ label, value, placeholder, onChange, rtl = false, multiline = false, max, flag, error }) {
    return (
        <div className="flex flex-col gap-1.5">
            <FieldLabel>{label}</FieldLabel>
            <TextField variant="secondary" fullWidth aria-label={label} value={value ?? ''} onChange={onChange}>
                {multiline
                    ? <TextArea rows={3} dir={rtl ? 'rtl' : 'ltr'} placeholder={placeholder} maxLength={max} />
                    : <Input type="text" dir={rtl ? 'rtl' : 'ltr'} placeholder={placeholder} maxLength={max} />}
            </TextField>
            {error && <p className="text-xs text-red-500">{error}</p>}
            {flag && !error && <p className="text-xs text-amber-600">{flag}</p>}
        </div>
    );
}

export function ColorValue({ label, value, fallback, onChange, hint }) {
    return (
        <div className="flex flex-col gap-1.5">
            <FieldLabel>{label}</FieldLabel>
            <div className="flex items-center gap-2">
                <input
                    type="color" aria-label={`Pick ${label}`}
                    value={HEX_COLOR.test(value ?? '') ? value : fallback}
                    onChange={(event) => onChange(event.target.value)}
                    className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent"
                />
                <TextField variant="secondary" aria-label={label} value={value ?? ''} onChange={onChange} className="flex-1">
                    <Input type="text" placeholder={hint} />
                </TextField>
            </div>
        </div>
    );
}

/** Hero or share picture. Uploads go straight to the draft (the page saves pending edits first). */
export function ImageValue({ label, hint, slot, academyId, image, beforeUpload, onUploaded, onError }) {
    const [busy, setBusy] = useState(false);

    async function upload(event) {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setBusy(true);
        onError('');
        try {
            if (!(await beforeUpload())) return;
            const form = new FormData();
            form.append('file', file);
            onUploaded((await api.post(`/api/admin/academies/${academyId}/landing/images/${slot}`, form)).data);
        } catch (err) {
            onError(errorMessage(err, 'Could not upload the image'));
        } finally {
            setBusy(false);
        }
    }

    async function remove() {
        setBusy(true);
        onError('');
        try {
            if (!(await beforeUpload())) return;
            onUploaded((await api.delete(`/api/admin/academies/${academyId}/landing/images/${slot}`)).data);
        } catch (err) {
            onError(errorMessage(err, 'Could not remove the image'));
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="flex flex-col gap-1.5">
            <FieldLabel hint={hint}>{label}</FieldLabel>
            <div className="flex items-center gap-3 rounded-lg border border-border p-3">
                {image
                    // eslint-disable-next-line @next/next/no-img-element -- admin-uploaded, already re-encoded server-side
                    ? <img src={image.url} alt={label} className="h-14 max-w-[180px] rounded object-cover" />
                    : <span className="text-xs text-muted-foreground">Not set (FitForce default)</span>}
                <div className="ms-auto flex gap-2">
                    <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground ${busy ? 'pointer-events-none opacity-50' : ''}`}>
                        <Upload size={13} /> {image ? 'Replace' : 'Upload'}
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={upload} />
                    </label>
                    {image && (
                        <Button size="sm" variant="ghost" isDisabled={busy} onClick={remove} aria-label={`Remove ${label}`}>
                            <Trash2 size={13} />
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
}
