'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button } from '@heroui/react/button';
import { Chip } from '@heroui/react/chip';
import { TextField } from '@heroui/react/textfield';
import { Input } from '@heroui/react/input';
import { TextArea } from '@heroui/react/textarea';
import { withList, withText } from '@/lib/landingEditor';
import { buildTextGroups, languageCompleteness, mentionsFitForce, textProblem } from '@/lib/landingTexts';
import en from '@/messages/en.json';
import ar from '@/messages/ar.json';
import { Panel, TextValue } from './LandingFields';

const LOCALES = [{ code: 'en', label: 'English', rtl: false, lp: en.lp }, { code: 'ar', label: 'العربية', rtl: true, lp: ar.lp }];
const FALLBACK_NOTE = 'Uses the FitForce default, which mentions FitForce.';

/** Free-length list of strings (the WhatsApp quick questions). */
function StringList({ items, rtl, onChange }) {
    const move = (index, step) => {
        const next = [...items];
        [next[index], next[index + step]] = [next[index + step], next[index]];
        onChange(next);
    };
    return (
        <ul className="flex flex-col gap-2">
            {items.map((item, index) => (
                <li key={index} className="flex items-center gap-1">
                    <TextField variant="secondary" fullWidth aria-label={`Question ${index + 1}`} value={item} onChange={(value) => onChange(items.map((current, at) => (at === index ? value : current)))}>
                        <Input type="text" dir={rtl ? 'rtl' : 'ltr'} maxLength={160} />
                    </TextField>
                    <Button size="sm" variant="ghost" isDisabled={index === 0} aria-label="Move up" onClick={() => move(index, -1)}><ArrowUp size={13} /></Button>
                    <Button size="sm" variant="ghost" isDisabled={index === items.length - 1} aria-label="Move down" onClick={() => move(index, 1)}><ArrowDown size={13} /></Button>
                    <Button size="sm" variant="ghost" aria-label="Remove" onClick={() => onChange(items.filter((_, at) => at !== index))}><Trash2 size={13} /></Button>
                </li>
            ))}
        </ul>
    );
}

/** The FAQ: whole-list editing with add, remove and reorder. */
function FaqList({ items, rtl, onChange }) {
    const set = (index, patch) => onChange(items.map((item, at) => (at === index ? { ...item, ...patch } : item)));
    const move = (index, step) => {
        const next = [...items];
        [next[index], next[index + step]] = [next[index + step], next[index]];
        onChange(next);
    };
    return (
        <ol className="flex flex-col gap-3">
            {items.map((item, index) => (
                <li key={index} className="flex flex-col gap-2 rounded-lg border border-border p-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-muted-foreground">Question {index + 1}</span>
                        <div className="flex">
                            <Button size="sm" variant="ghost" isDisabled={index === 0} aria-label="Move up" onClick={() => move(index, -1)}><ArrowUp size={13} /></Button>
                            <Button size="sm" variant="ghost" isDisabled={index === items.length - 1} aria-label="Move down" onClick={() => move(index, 1)}><ArrowDown size={13} /></Button>
                            <Button size="sm" variant="ghost" aria-label="Remove question" onClick={() => onChange(items.filter((_, at) => at !== index))}><Trash2 size={13} /></Button>
                        </div>
                    </div>
                    <TextField variant="secondary" fullWidth aria-label={`Question ${index + 1} text`} value={item.q} onChange={(value) => set(index, { q: value })}>
                        <Input type="text" dir={rtl ? 'rtl' : 'ltr'} maxLength={200} placeholder="Question" />
                    </TextField>
                    <TextField variant="secondary" fullWidth aria-label={`Answer ${index + 1}`} value={item.a} onChange={(value) => set(index, { a: value })}>
                        <TextArea rows={3} dir={rtl ? 'rtl' : 'ltr'} maxLength={2000} placeholder="Answer" />
                    </TextField>
                </li>
            ))}
        </ol>
    );
}

const FAQ_MAX_ITEMS = 20;
const QUICK_QUESTIONS_MAX = 8;

/** One list (FAQ or quick questions): the FitForce default until the academy customises it. */
function ListEditor({ list, locale, config, rtl, onChange }) {
    const custom = config.lists?.[locale]?.[list.key];
    const isFaq = list.kind === 'strings' ? false : true;
    const items = custom ?? list.defaults;
    const max = isFaq ? FAQ_MAX_ITEMS : QUICK_QUESTIONS_MAX;
    const flagged = !custom && list.defaults.some((item) => mentionsFitForce(typeof item === 'string' ? item : `${item.q} ${item.a}`));
    const title = isFaq ? 'Questions and answers' : 'Quick questions';

    return (
        <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">{title}{custom ? '' : ' (FitForce defaults)'}</span>
                <div className="flex gap-2">
                    {!custom && <Button size="sm" variant="secondary" onClick={() => onChange(list.defaults.map((item) => (typeof item === 'string' ? item : { ...item })))}>Customise this list</Button>}
                    {custom && <Button size="sm" variant="ghost" onClick={() => onChange(undefined)}>Back to the FitForce list</Button>}
                </div>
            </div>
            {flagged && <p className="text-xs text-amber-600">{FALLBACK_NOTE}</p>}
            {custom && (isFaq ? <FaqList items={custom} rtl={rtl} onChange={onChange} /> : <StringList items={custom} rtl={rtl} onChange={onChange} />)}
            {!custom && (
                <ul className="list-disc ps-5 text-xs text-muted-foreground" dir={rtl ? 'rtl' : 'ltr'}>
                    {items.slice(0, 4).map((item, index) => <li key={index}>{typeof item === 'string' ? item : item.q}</li>)}
                    {items.length > 4 && <li>… {items.length - 4} more</li>}
                </ul>
            )}
            {custom && custom.length < max && (
                <Button size="sm" variant="secondary" className="self-start" onClick={() => onChange([...custom, isFaq ? { q: '', a: '' } : ''])}><Plus size={13} /> Add</Button>
            )}
            {custom && custom.length === 0 && isFaq && <p className="text-xs text-muted-foreground">An empty list hides the questions; the FAQ section still shows its title.</p>}
        </div>
    );
}

/**
 * Every text on the landing page, generated from the real messages: one accordion per section, fields prefilled
 * with the FitForce default as a placeholder, plain-text and placeholder rules shown inline, and a per-language
 * completeness count with the "still says FitForce" flags.
 */
export default function TextsEditor({ config, onChange }) {
    const [locale, setLocale] = useState('ar');
    const groupsByLocale = useMemo(() => Object.fromEntries(LOCALES.map(({ code, lp }) => [code, buildTextGroups(lp)])), []);
    const active = LOCALES.find(({ code }) => code === locale);
    const groups = groupsByLocale[locale];
    const completeness = languageCompleteness(groups, config, locale);

    return (
        <Panel title="All texts" hint="Every text on the page, in each language. Leave a field empty to use the FitForce default shown in grey.">
            <div className="flex flex-wrap items-center gap-2">
                {LOCALES.map(({ code, label }) => {
                    const summary = languageCompleteness(groupsByLocale[code], config, code);
                    return (
                        <Button key={code} size="sm" variant={locale === code ? 'primary' : 'secondary'} onClick={() => setLocale(code)}>
                            {label} · {summary.filled}/{summary.total}
                        </Button>
                    );
                })}
            </div>
            <p className="text-xs text-muted-foreground">
                {active.label}: {completeness.filled} of {completeness.total} texts customised.{' '}
                {completeness.flagged > 0
                    ? <span className="text-amber-600">{completeness.flagged} still use a FitForce default that mentions FitForce.</span>
                    : <span>No fallback text mentions FitForce.</span>}
            </p>

            <div className="flex flex-col gap-2">
                {groups.map((group) => {
                    const summary = completeness.byGroup[group.id];
                    return (
                        <details key={`${locale}-${group.id}`} className="rounded-lg border border-border">
                            <summary className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm font-medium text-foreground">
                                <span>{group.label}</span>
                                <span className="flex items-center gap-1.5">
                                    {summary.flagged > 0 && <Chip size="sm" color="warning">{summary.flagged} mention FitForce</Chip>}
                                    <Chip size="sm" color={summary.filled === summary.total ? 'success' : 'default'}>{summary.filled}/{summary.total}</Chip>
                                </span>
                            </summary>
                            <div className="flex flex-col gap-4 border-t border-border p-3">
                                {group.fields.map((field) => {
                                    const value = config.text?.[locale]?.[field.key];
                                    return (
                                        <TextValue
                                            key={field.key} label={field.label} rtl={active.rtl} multiline={field.multiline} max={2000}
                                            value={value} placeholder={field.defaultText}
                                            error={value ? textProblem(value, field) : null}
                                            flag={!value && mentionsFitForce(field.defaultText) ? FALLBACK_NOTE : undefined}
                                            onChange={(next) => onChange((current) => withText(current, locale, field.key, next))}
                                        />
                                    );
                                })}
                                {group.lists.map((list) => (
                                    <ListEditor
                                        key={list.key} list={list} locale={locale} config={config} rtl={active.rtl}
                                        onChange={(next) => onChange((current) => withList(current, locale, list.key, next))}
                                    />
                                ))}
                            </div>
                        </details>
                    );
                })}
            </div>
        </Panel>
    );
}
