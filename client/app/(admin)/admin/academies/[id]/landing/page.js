'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import api from '@/lib/axios';
import { buildPortalUrlFromParts } from '@/lib/coachSlug';
import { LANDING_SECTIONS_META, academyDefaultVisibility } from '@/lib/landingSections';
import {
    ARABIC_REQUIRED, missingArabic,
    withContact, withDemoVideo, withSection, withSeo, withTheme,
} from '@/lib/landingEditor';
import { allTextProblems, buildTextGroups } from '@/lib/landingTexts';
import en from '@/messages/en.json';
import ar from '@/messages/ar.json';
import { ArrowLeft, ExternalLink, RefreshCw } from 'lucide-react';
import { Skeleton } from '@heroui/react/skeleton';
import { Button } from '@heroui/react/button';
import { Chip } from '@heroui/react/chip';
import { TextField } from '@heroui/react/textfield';
import { Input } from '@heroui/react/input';
import { FieldLabel } from '@/app/components/Field';
import LogoSlot from '../../_components/LogoSlot';
import { ColorValue, ImageValue, Panel, TextValue, errorMessage } from './_components/LandingFields';
import TextsEditor from './_components/TextsEditor';
import ScreenshotsPanel from './_components/ScreenshotsPanel';

const ROOT_DOMAIN = process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'localhost';
const LOCALES = [{ code: 'en', label: 'English', rtl: false, lp: en.lp }, { code: 'ar', label: 'العربية', rtl: true, lp: ar.lp }];
const CONTACT_KINDS = [
    { kind: 'whatsapp', label: 'WhatsApp number', placeholder: '201001234567 (with country code)' },
    { kind: 'url', label: 'Web link', placeholder: 'https://…' },
    { kind: 'email', label: 'E-mail', placeholder: 'hello@academy.com' },
];
const DEFAULT_VISIBILITY = academyDefaultVisibility();
const TEXT_GROUPS_BY_LOCALE = { en: buildTextGroups(en.lp), ar: buildTextGroups(ar.lp) };
const MOBILE_PREVIEW_WIDTH = 390;

const readDefault = (lp, key) => key.split('.').reduce((node, part) => node?.[part], lp);

export default function AcademyLandingEditorPage() {
    const { id } = useParams();
    const [academy, setAcademy] = useState(null);
    const [server, setServer] = useState(null);
    const [config, setConfig] = useState({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [problems, setProblems] = useState([]);
    const [contactKind, setContactKind] = useState('whatsapp');
    const [preview, setPreview] = useState({ token: null, version: 0, lang: 'ar', mobile: false });

    const adopt = useCallback((state) => {
        setServer(state);
        setConfig(state.draftRaw);
        if (state.draftRaw.links?.contact) setContactKind(state.draftRaw.links.contact.kind);
    }, []);
    const dirty = server ? JSON.stringify(config) !== JSON.stringify(server.draftRaw) : false;

    const textProblems = allTextProblems(TEXT_GROUPS_BY_LOCALE, config);

    const refreshPreview = useCallback(async (patch = {}) => {
        try {
            const { data } = await api.post(`/api/admin/academies/${id}/landing/preview`);
            setPreview((current) => ({ ...current, ...patch, token: data.token, version: current.version + 1 }));
        } catch (err) {
            setError(errorMessage(err, 'Could not open the preview'));
        }
    }, [id]);

    useEffect(() => {
        Promise.all([api.get(`/api/admin/academies/${id}`), api.get(`/api/admin/academies/${id}/landing`)])
            .then(([academyRes, landingRes]) => { setAcademy(academyRes.data); adopt(landingRes.data); return refreshPreview(); })
            .catch((err) => setError(errorMessage(err, 'Could not load the landing page')));
    }, [id, adopt, refreshPreview]);

    /** Saves pending edits; true when there is nothing left unsaved. */
    const save = useCallback(async () => {
        if (!dirty) return true;
        if (textProblems.length > 0) { setError('Fix the highlighted texts before saving'); return false; }
        setBusy(true);
        setError('');
        try {
            const { data } = await api.put(`/api/admin/academies/${id}/landing`, { baseVersion: server.version, config });
            adopt(data);
            await refreshPreview();
            return true;
        } catch (err) {
            setError(errorMessage(err, 'Could not save the draft'));
            return false;
        } finally {
            setBusy(false);
        }
    }, [dirty, textProblems, id, server, config, adopt, refreshPreview]);

    async function publish() {
        if (!(await save())) return;
        setBusy(true);
        setError('');
        setProblems([]);
        try {
            adopt((await api.post(`/api/admin/academies/${id}/landing/publish`)).data);
        } catch (err) {
            if (err.response?.status === 422) setProblems(err.response.data.problems ?? []);
            else setError(errorMessage(err, 'Could not publish'));
        } finally {
            setBusy(false);
        }
    }

    async function reset() {
        if (!window.confirm('Unpublish this page and clear the draft? The academy page goes back to the FitForce defaults.')) return;
        setBusy(true);
        setError('');
        try {
            adopt((await api.post(`/api/admin/academies/${id}/landing/reset`)).data);
            await refreshPreview();
        } catch (err) {
            setError(errorMessage(err, 'Could not reset the page'));
        } finally {
            setBusy(false);
        }
    }

    const reloadAcademy = useCallback(() => api.get(`/api/admin/academies/${id}`).then((res) => { setAcademy(res.data); refreshPreview(); }), [id, refreshPreview]);
    const refreshFromServer = useCallback(async () => {
        try {
            adopt((await api.get(`/api/admin/academies/${id}/landing`)).data);
            await refreshPreview();
        } catch (err) {
            setError(errorMessage(err, 'Could not reload the landing page'));
        }
    }, [id, adopt, refreshPreview]);

    const afterImageChange = useCallback((state) => { adopt(state); refreshPreview(); }, [adopt, refreshPreview]);
    const edit = (change) => setConfig((current) => change(current));

    const arabicMissing = useMemo(() => missingArabic(config), [config]);
    const contact = config.links?.contact;
    const publishBlockers = [
        ...(contact ? [] : ['A contact link']),
        ...arabicMissing,
    ];
    const previewSrc = academy && preview.token
        ? `${buildPortalUrlFromParts(academy.slug, ROOT_DOMAIN, window.location.protocol, window.location.port)}/?preview=${encodeURIComponent(preview.token)}&lang=${preview.lang}`
        : null;

    if (!academy || !server) {
        return (
            <div className="p-8 flex flex-col gap-4">
                {error ? <p className="text-sm text-red-500">{error}</p> : <Skeleton className="h-64 w-full rounded-xl" />}
                <Link href="/academies" className="text-sm text-primary hover:underline">Back to academies</Link>
            </div>
        );
    }

    return (
        <div className="p-8 flex flex-col gap-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <Link href="/academies" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft size={13} /> Academies</Link>
                    <h1 className="mt-1 text-2xl font-bold text-foreground">{academy.name} — landing page</h1>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Chip size="sm" color={server.isPublished ? 'success' : 'default'}>{server.isPublished ? `Published (v${server.publishedVersion})` : 'Not published: visitors see the FitForce defaults'}</Chip>
                        {(dirty || server.hasUnpublishedChanges) && <Chip size="sm" color="warning">{dirty ? 'Unsaved changes' : 'Draft differs from the published page'}</Chip>}
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" isDisabled={busy} onClick={reset}>Reset to defaults</Button>
                    <Button variant="secondary" isDisabled={busy || !dirty || textProblems.length > 0} onClick={save}>Save draft</Button>
                    <Button color="primary" isDisabled={busy || textProblems.length > 0 || publishBlockers.length > 0} onClick={publish}>Publish</Button>
                </div>
            </div>

            {error && <p className="text-sm text-red-500">{error}</p>}
            {publishBlockers.length > 0 && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground">
                    <p className="font-medium">Publishing is blocked until these are filled in:</p>
                    <ul className="mt-1 list-disc ps-5 text-muted-foreground">{publishBlockers.map((item) => <li key={item}>{item}</li>)}</ul>
                    <p className="mt-1 text-xs text-muted-foreground">{arabicMissing.length} of {ARABIC_REQUIRED.length} required Arabic texts missing.</p>
                </div>
            )}
            {textProblems.length > 0 && <p className="text-sm text-red-500">{textProblems.length} text{textProblems.length === 1 ? "" : "s"} break the plain-text rules (see the red messages in All texts). Saving is blocked until they are fixed.</p>}
            {problems.length > 0 && <ul className="list-disc ps-5 text-sm text-red-500">{problems.map((problem) => <li key={problem.code}>{problem.message}</li>)}</ul>}

            <div className="grid gap-6 xl:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
                <div className="flex flex-col gap-5">
                    <Panel title="Look" hint="The page is dark. Pick an accent that is easy to read on it.">
                        <ColorValue label="Accent colour" value={config.theme?.accent} fallback="#2fa9ff" hint="Empty keeps the FitForce blue" onChange={(value) => edit((c) => withTheme(c, 'accent', value))} />
                        <ColorValue label="Background" value={config.theme?.background} fallback="#080d1a" hint="Empty keeps the FitForce dark navy" onChange={(value) => edit((c) => withTheme(c, 'background', value))} />
                        <LogoSlot label="Logo (light backgrounds)" variant="light" url={academy.logoUrl} academyId={academy.id} onChanged={reloadAcademy} onError={setError} />
                        <LogoSlot label="Logo (dark backgrounds, optional)" variant="dark" url={academy.logoDarkUrl} academyId={academy.id} onChanged={reloadAcademy} onError={setError} />
                        <p className="-mt-2 text-xs text-muted-foreground">This landing page is dark, so it uses the dark-background logo when there is one, otherwise the main logo. The same logos brand the academy&apos;s sign-up and coach pages.</p>
                        <ImageValue label="Hero image" hint="Replaces the dashboard screenshot and the phone. At least 1200×400, PNG/JPG/WebP, up to 3 MB." slot="hero" academyId={id} image={server.draft.images?.hero} beforeUpload={save} onUploaded={afterImageChange} onError={setError} />
                        <ImageValue label="Share image" hint="Shown when the link is shared. Cropped to 1200×630." slot="share" academyId={id} image={server.draft.images?.share} beforeUpload={save} onUploaded={afterImageChange} onError={setError} />
                        <ImageValue label="Favicon (browser tab icon)" hint="Square, at least 64×64, PNG/JPG/WebP. Shown on every page of the academy's address. Empty keeps the FitForce icon." slot="favicon" academyId={id} image={server.draft.images?.favicon} beforeUpload={save} onUploaded={afterImageChange} onError={setError} />
                    </Panel>

                    <ScreenshotsPanel academyId={id} draftShots={server.draft.shots} beforeChange={save} onChanged={refreshFromServer} onError={setError} />

                    <Panel title="Contact" hint="Every contact button on the page uses this link. With no link the buttons are hidden.">
                        <div className="flex flex-col gap-1.5">
                            <FieldLabel>Kind</FieldLabel>
                            <div className="flex gap-2">
                                {CONTACT_KINDS.map(({ kind, label }) => (
                                    <Button key={kind} size="sm" variant={contactKind === kind ? 'primary' : 'secondary'} onClick={() => { setContactKind(kind); edit((c) => withContact(c, kind, c.links?.contact?.value ?? '')); }}>{label}</Button>
                                ))}
                            </div>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <FieldLabel>Value</FieldLabel>
                            <TextField variant="secondary" fullWidth aria-label="Contact value" value={contact?.value ?? ''} onChange={(value) => edit((c) => withContact(c, contactKind, value))}>
                                <Input type="text" placeholder={CONTACT_KINDS.find(({ kind }) => kind === contactKind).placeholder} />
                            </TextField>
                        </div>
                        {!contact && <p className="text-xs text-amber-600">No contact link: the WhatsApp buttons are hidden on the page and publishing is blocked.</p>}
                        <TextValue label="Demo video (YouTube id, optional)" value={config.links?.demoVideoId} placeholder="No demo button" onChange={(value) => edit((c) => withDemoVideo(c, value))} />
                    </Panel>

                    <TextsEditor config={config} onChange={edit} />

                    {LOCALES.map(({ code, label, rtl, lp }) => (
                        <Panel key={code} title={`${label}: search and share`} hint="Shown in search results and when the link is shared. Empty uses the FitForce default.">
                            <TextValue label="Title" rtl={rtl} max={70} value={config.seo?.[code]?.title} placeholder={lp.meta.title} onChange={(value) => edit((c) => withSeo(c, code, 'title', value))} />
                            <TextValue label="Description" rtl={rtl} multiline max={200} value={config.seo?.[code]?.description} placeholder={lp.meta.description} onChange={(value) => edit((c) => withSeo(c, code, 'description', value))} />
                        </Panel>
                    ))}

                    <Panel title="Sections" hint="The navigation, hero and footer are always shown.">
                        <ul className="flex flex-col gap-2">
                            {LANDING_SECTIONS_META.map((section) => {
                                const visible = config.sections?.[section.id] ?? DEFAULT_VISIBILITY[section.id];
                                return (
                                    <li key={section.id} className="flex items-start gap-3">
                                        <input
                                            id={`section-${section.id}`} type="checkbox" className="mt-1.5 h-4 w-4"
                                            checked={section.required ? true : visible} disabled={section.required}
                                            onChange={(event) => edit((c) => withSection(c, section.id, event.target.checked, DEFAULT_VISIBILITY[section.id]))}
                                        />
                                        <label htmlFor={`section-${section.id}`} className="text-sm text-foreground">
                                            {section.label}
                                            {section.note && <span className="block text-xs text-muted-foreground">{section.note}</span>}
                                        </label>
                                    </li>
                                );
                            })}
                        </ul>
                    </Panel>
                </div>

                <aside className="flex flex-col gap-3 xl:sticky xl:top-4 xl:self-start">
                    <div className="flex flex-wrap items-center gap-2">
                        {LOCALES.map(({ code, label }) => (
                            <Button key={code} size="sm" variant={preview.lang === code ? 'primary' : 'secondary'} onClick={() => refreshPreview({ lang: code })}>{label}</Button>
                        ))}
                        <Button size="sm" variant={preview.mobile ? 'primary' : 'secondary'} onClick={() => setPreview((current) => ({ ...current, mobile: !current.mobile }))}>Mobile width</Button>
                        <Button size="sm" variant="ghost" onClick={() => refreshPreview()}><RefreshCw size={13} /> Refresh</Button>
                        {previewSrc && <a href={previewSrc} target="_blank" rel="noopener noreferrer" className="ms-auto inline-flex items-center gap-1 text-xs text-primary hover:underline">Open <ExternalLink size={12} /></a>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                        {dirty ? 'The preview shows the saved draft. Save to see your latest edits.' : 'The preview shows the saved draft, not the published page.'}
                    </p>
                    <div className="overflow-hidden rounded-xl border border-border bg-black/5">
                        {previewSrc
                            ? <iframe key={preview.version} title="Landing page preview" src={previewSrc} className="mx-auto block h-[78vh] border-0" style={{ width: preview.mobile ? MOBILE_PREVIEW_WIDTH : '100%' }} />
                            : <Skeleton className="h-[78vh] w-full" />}
                    </div>
                </aside>
            </div>
        </div>
    );
}
