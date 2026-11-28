'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import api from '@/lib/axios';
import { buildPortalUrlFromParts } from '@/lib/coachSlug';
import { useDateFormatter } from '@/utils/useDateFormatter';
import { Plus, Upload, Trash2, ExternalLink } from 'lucide-react';
import { Skeleton } from '@heroui/react/skeleton';
import { Button } from '@heroui/react/button';
import { Chip } from '@heroui/react/chip';
import { TextField } from '@heroui/react/textfield';
import { Input } from '@heroui/react/input';
import AppModal, { ModalFooter } from '@/app/components/Modal';
import { FieldLabel, FieldErrorText } from '@/app/components/Field';

const ROOT_DOMAIN = process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'localhost';
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/** Public address of an academy's page, built like the workspace portal links (protocol/port follow this page). */
function academyUrl(slug) {
    if (typeof window === 'undefined') return '';
    return buildPortalUrlFromParts(slug, ROOT_DOMAIN, window.location.protocol, window.location.port);
}

function errorMessage(err, fallback) {
    return err.response?.data?.message || err.response?.data?.error || fallback;
}

function LogoSlot({ label, url, variant, academyId, onChanged, onError }) {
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

function AcademyModal({ academy, onClose, onSaved }) {
    const isNew = !academy;
    const [current, setCurrent] = useState(academy);
    const [slug, setSlug] = useState('');
    const [name, setName] = useState(academy?.name ?? '');
    const [nameAr, setNameAr] = useState(academy?.name_ar ?? '');
    const [accent, setAccent] = useState(academy?.accent_color ?? '');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    // After a logo change: reload this academy for the modal and the list behind it.
    async function refresh() {
        const res = await api.get(`/api/admin/academies/${current.id}`);
        setCurrent(res.data);
        onSaved();
    }

    async function save() {
        if (!name.trim()) { setError('A name is required'); return; }
        if (accent && !HEX_COLOR.test(accent)) { setError('The accent colour must be a #RRGGBB value'); return; }
        setSaving(true);
        setError('');
        try {
            const body = { name: name.trim(), name_ar: nameAr.trim() || null, accent_color: accent || null };
            if (isNew) await api.post('/api/admin/academies', { ...body, slug: slug.trim() });
            else await api.put(`/api/admin/academies/${current.id}`, body);
            onSaved();
            onClose();
        } catch (err) {
            setError(errorMessage(err, 'Could not save the academy'));
        } finally {
            setSaving(false);
        }
    }

    async function setArchived(archived) {
        setSaving(true);
        setError('');
        try {
            await api.post(`/api/admin/academies/${current.id}/${archived ? 'archive' : 'restore'}`);
            onSaved();
            onClose();
        } catch (err) {
            setError(errorMessage(err, 'Could not update the academy'));
        } finally {
            setSaving(false);
        }
    }

    return (
        <AppModal
            open
            onClose={onClose}
            title={isNew ? 'New academy' : `Edit ${current.name}`}
        >
            <div className="flex flex-col gap-4">
                {isNew ? (
                    <div className="flex flex-col gap-1.5">
                        <FieldLabel required>Slug</FieldLabel>
                        <TextField variant="secondary" fullWidth aria-label="Slug" value={slug} onChange={setSlug}>
                            <Input type="text" placeholder="epf" autoFocus />
                        </TextField>
                        <p className="text-xs text-muted-foreground">
                            Public address: <span className="font-medium">{slug.trim() || 'slug'}.{ROOT_DOMAIN}</span>. 3–40 letters, digits or hyphens. It can never be changed.
                        </p>
                    </div>
                ) : (
                    <p className="text-sm text-muted-foreground">
                        Address: <a href={academyUrl(current.slug)} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">{current.slug}.{ROOT_DOMAIN}</a>
                    </p>
                )}
                <div className="flex flex-col gap-1.5">
                    <FieldLabel required>Name</FieldLabel>
                    <TextField variant="secondary" fullWidth aria-label="Name" value={name} onChange={setName}>
                        <Input type="text" />
                    </TextField>
                </div>
                <div className="flex flex-col gap-1.5">
                    <FieldLabel>Arabic name</FieldLabel>
                    <TextField variant="secondary" fullWidth aria-label="Arabic name" value={nameAr} onChange={setNameAr}>
                        <Input type="text" dir="rtl" />
                    </TextField>
                </div>
                <div className="flex flex-col gap-1.5">
                    <FieldLabel>Accent colour</FieldLabel>
                    <div className="flex items-center gap-2">
                        <input
                            type="color"
                            aria-label="Pick accent colour"
                            value={HEX_COLOR.test(accent) ? accent : '#159bff'}
                            onChange={(e) => setAccent(e.target.value)}
                            className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent"
                        />
                        <TextField variant="secondary" aria-label="Accent colour" value={accent} onChange={setAccent} className="flex-1">
                            <Input type="text" placeholder="#159bff — empty keeps the FitForce blue" />
                        </TextField>
                    </div>
                </div>
                {!isNew && (
                    <>
                        <LogoSlot label="Logo (light backgrounds)" variant="light" url={current.logoUrl} academyId={current.id} onChanged={refresh} onError={setError} />
                        <LogoSlot label="Logo (dark backgrounds, optional)" variant="dark" url={current.logoDarkUrl} academyId={current.id} onChanged={refresh} onError={setError} />
                    </>
                )}
                <FieldErrorText msg={error} />
                <ModalFooter>
                    {!isNew && (
                        <Button variant="ghost" isDisabled={saving} onClick={() => setArchived(!current.archived_at)}>
                            {current.archived_at ? 'Restore' : 'Archive'}
                        </Button>
                    )}
                    <Button variant="ghost" onClick={onClose}>Cancel</Button>
                    <Button color="primary" isDisabled={saving} onClick={save}>{isNew ? 'Create' : 'Save'}</Button>
                </ModalFooter>
            </div>
        </AppModal>
    );
}

export default function AdminAcademiesPage() {
    const { formatDate } = useDateFormatter();
    const [academies, setAcademies] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [editing, setEditing] = useState(undefined); // undefined = closed, null = new, object = edit

    const load = useCallback(() => {
        api.get('/api/admin/academies')
            .then(res => { setAcademies(res.data.academies); setError(''); })
            .catch(() => setError('Failed to load academies'))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => { load(); }, [load]);

    return (
        <div className="p-8 flex flex-col gap-6">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-foreground">Academies</h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        Coaches who sign up on an academy&apos;s page are linked to it permanently.
                    </p>
                </div>
                <Button color="primary" onClick={() => setEditing(null)}><Plus size={15} /> New academy</Button>
            </div>

            {error && <p className="text-sm text-red-500">{error}</p>}

            <div className="rounded-xl border border-border overflow-hidden">
                <div className="grid grid-cols-[1.4fr_1.4fr_auto_auto_auto_auto] gap-4 px-4 py-2.5 bg-secondary/50 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    <span>Academy</span>
                    <span>Address</span>
                    <span>Accent</span>
                    <span className="text-center">Workspaces</span>
                    <span>Created</span>
                    <span />
                </div>

                {loading ? (
                    Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 border-t border-border rounded-none" />)
                ) : academies.length === 0 ? (
                    <div className="py-14 text-center text-sm text-muted-foreground border-t border-border">
                        No academies yet.
                    </div>
                ) : (
                    academies.map((a, idx) => (
                        <div
                            key={a.id}
                            className={`grid grid-cols-[1.4fr_1.4fr_auto_auto_auto_auto] gap-4 items-center px-4 py-3 ${idx > 0 ? 'border-t border-border' : ''}`}
                        >
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="text-sm font-medium text-foreground truncate">{a.name}</span>
                                {a.archived_at && <Chip size="sm" className="bg-orange-500/15 text-orange-700 shrink-0">archived</Chip>}
                            </div>
                            <a href={academyUrl(a.slug)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sm text-primary hover:underline min-w-0">
                                <span className="truncate">{a.slug}.{ROOT_DOMAIN}</span>
                                <ExternalLink size={12} className="shrink-0" />
                            </a>
                            <span
                                className="size-5 rounded-full border border-border"
                                style={a.accent_color ? { backgroundColor: a.accent_color } : undefined}
                                title={a.accent_color ?? 'FitForce default'}
                            />
                            <Link
                                href={`/workspaces?academyId=${a.id}`}
                                className="text-sm text-primary hover:underline text-center w-24"
                            >
                                {a.workspaceCount}
                            </Link>
                            <span className="text-xs text-muted-foreground">{formatDate(a.created_at)}</span>
                            <Button size="sm" variant="secondary" onClick={() => setEditing(a)}>Edit</Button>
                        </div>
                    ))
                )}
            </div>

            {editing !== undefined && (
                <AcademyModal academy={editing} onClose={() => setEditing(undefined)} onSaved={load} />
            )}
        </div>
    );
}
