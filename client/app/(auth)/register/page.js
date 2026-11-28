'use client';

import { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import api from "@/lib/axios";
import { trackPixelEvent } from "@/lib/metaPixel";
import { getVisitorId } from "@/lib/visitorTracking";
import { redirectToDashboard, redirectToWorkspace } from "@/lib/coachSlug";
import { useTranslations, useLocale } from "next-intl";
import { pickLocalized } from "@/lib/utils";
import { TextField } from "@heroui/react/textfield";
import { Label } from "@heroui/react/label";
import { Input } from "@heroui/react/input";
import { Button } from "@heroui/react/button";
import { Autocomplete } from "@heroui/react/autocomplete";
import { EmptyState } from "@heroui/react/empty-state";
import { SearchField } from "@heroui/react/search-field";
import { ListBox } from "@heroui/react/list-box";
import { useFilter } from "@heroui/react/rac";
import { Skeleton } from "@heroui/react/skeleton";
import { ChevronsUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { usePageTitle } from "@/hooks/usePageTitle";
import { useAcademy } from "@/app/contexts/academy";
import Stepper from "@/app/components/Stepper";
import ManualPaymentPanel from "@/app/components/ManualPaymentPanel";
import PaymentMethodPicker, { isWalletPhoneValid } from "@/app/components/PaymentMethodPicker";
import GatewayPaymentPending from "@/app/components/GatewayPaymentPending";
import { useMediaQuery } from "@/hooks/useMediaQuery";

const COUNTRY_CODES = [
    { code: "+93", name: "Afghanistan" }, { code: "+355", name: "Albania" }, { code: "+213", name: "Algeria" },
    { code: "+376", name: "Andorra" }, { code: "+244", name: "Angola" }, { code: "+54", name: "Argentina" },
    { code: "+374", name: "Armenia" }, { code: "+61", name: "Australia" }, { code: "+43", name: "Austria" },
    { code: "+994", name: "Azerbaijan" }, { code: "+973", name: "Bahrain" }, { code: "+880", name: "Bangladesh" },
    { code: "+375", name: "Belarus" }, { code: "+32", name: "Belgium" }, { code: "+55", name: "Brazil" },
    { code: "+1", name: "Canada / USA" }, { code: "+86", name: "China" }, { code: "+57", name: "Colombia" },
    { code: "+385", name: "Croatia" }, { code: "+357", name: "Cyprus" }, { code: "+420", name: "Czech Republic" },
    { code: "+45", name: "Denmark" }, { code: "+20", name: "Egypt" }, { code: "+358", name: "Finland" },
    { code: "+33", name: "France" }, { code: "+995", name: "Georgia" }, { code: "+49", name: "Germany" },
    { code: "+233", name: "Ghana" }, { code: "+30", name: "Greece" }, { code: "+36", name: "Hungary" },
    { code: "+354", name: "Iceland" }, { code: "+91", name: "India" }, { code: "+62", name: "Indonesia" },
    { code: "+98", name: "Iran" }, { code: "+964", name: "Iraq" }, { code: "+353", name: "Ireland" },
    { code: "+972", name: "Israel" }, { code: "+39", name: "Italy" }, { code: "+81", name: "Japan" },
    { code: "+962", name: "Jordan" }, { code: "+7", name: "Kazakhstan / Russia" }, { code: "+254", name: "Kenya" },
    { code: "+965", name: "Kuwait" }, { code: "+961", name: "Lebanon" }, { code: "+218", name: "Libya" },
    { code: "+60", name: "Malaysia" }, { code: "+960", name: "Maldives" }, { code: "+52", name: "Mexico" },
    { code: "+212", name: "Morocco" }, { code: "+31", name: "Netherlands" }, { code: "+64", name: "New Zealand" },
    { code: "+234", name: "Nigeria" }, { code: "+47", name: "Norway" }, { code: "+968", name: "Oman" },
    { code: "+92", name: "Pakistan" }, { code: "+970", name: "Palestine" }, { code: "+507", name: "Panama" },
    { code: "+63", name: "Philippines" }, { code: "+48", name: "Poland" }, { code: "+351", name: "Portugal" },
    { code: "+974", name: "Qatar" }, { code: "+40", name: "Romania" }, { code: "+250", name: "Rwanda" },
    { code: "+966", name: "Saudi Arabia" }, { code: "+221", name: "Senegal" }, { code: "+381", name: "Serbia" },
    { code: "+65", name: "Singapore" }, { code: "+27", name: "South Africa" }, { code: "+82", name: "South Korea" },
    { code: "+34", name: "Spain" }, { code: "+94", name: "Sri Lanka" }, { code: "+249", name: "Sudan" },
    { code: "+46", name: "Sweden" }, { code: "+41", name: "Switzerland" }, { code: "+963", name: "Syria" },
    { code: "+886", name: "Taiwan" }, { code: "+255", name: "Tanzania" }, { code: "+66", name: "Thailand" },
    { code: "+216", name: "Tunisia" }, { code: "+90", name: "Turkey" }, { code: "+256", name: "Uganda" },
    { code: "+380", name: "Ukraine" }, { code: "+971", name: "United Arab Emirates" }, { code: "+44", name: "United Kingdom" },
    { code: "+998", name: "Uzbekistan" }, { code: "+58", name: "Venezuela" },
    { code: "+84", name: "Vietnam" }, { code: "+967", name: "Yemen" }, { code: "+260", name: "Zambia" },
    { code: "+263", name: "Zimbabwe" },
];

// Clock icon for the "verification pending" confirmation step — manual payments never reach
// an automatic "confirmed" state here (that only happens once an admin verifies it, see
// admin.controller.ts), so unlike settings/subscription's Paymob overlay this page only ever
// needs the pending variant.
function ClockBadge() {
    return (
        <div className="w-16 h-16 rounded-full bg-yellow-500/15 flex items-center justify-center">
            <svg className="w-8 h-8 text-yellow-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
        </div>
    );
}

export default function RegisterPage() {
    const t = useTranslations('auth');
    const tCheckout = useTranslations('checkout');
    const tCommon = useTranslations('common');
    const tAcademy = useTranslations('academy');
    const academy = useAcademy(); // null on the plain FitForce register page
    const [existingAccount, setExistingAccount] = useState(false);
    const locale = useLocale();
    const searchParams = useSearchParams();
    const router = useRouter();
    const planSlug = searchParams.get('plan');
    const periodKey = searchParams.get('period');
    const variationIdParam = searchParams.get('variation');
    const isNarrow = useMediaQuery("(max-width: 639px)");
    const isRTL = locale === 'ar';
    const BackChevron = isRTL ? ChevronRight : ChevronLeft;

    // Wizard step (only meaningful while planSlug is set — a plain/no-plan signup never
    // advances past the details form). 0 = details, 1 = payment, 2 = confirmation.
    const [step, setStep] = useState(0);
    usePageTitle(step === 0 ? t('createAccount') : step === 1 ? tCheckout('title') : t('stepConfirm'));

    const [formData, setFormData] = useState({
        fname: '', lname: '', email: '', password: '',
        countryCode: '+20', phoneNumber: '',
    });
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [checkingAuth, setCheckingAuth] = useState(true);
    const { contains } = useFilter({ sensitivity: "base" });

    const [registered, setRegistered] = useState(null); // { slug } — set once handleCheckout registers the account

    // Plan/variation resolved from the query string for the payment step's summary card —
    // same lookup LandingPricing.js/the old checkout page used against the public /api/plans.
    const [planLoading, setPlanLoading] = useState(!!planSlug);
    const [plan, setPlan] = useState(null);
    const [variation, setVariation] = useState(null);
    const [period, setPeriod] = useState(null);

    const [paying, setPaying] = useState(false);
    const [payError, setPayError] = useState('');
    const [method, setMethod] = useState('card');
    const [walletPhone, setWalletPhone] = useState('');
    const [manualPayment, setManualPayment] = useState(null); // create-invoice's manualPayment payload
    const [gatewayPending, setGatewayPending] = useState(null); // { paymentId, method, referenceCode, qrPayload } — Fawry / wallet

    useEffect(() => {
        const checkAuth = async () => {
            try {
                const me = await api.get('/api/auth/me');
                const slug = me.data?.currentWorkspace?.slug;
                if (slug) {
                    // Logged in → the coach app lives on the `my.` subdomain.
                    redirectToDashboard(slug);
                    return;
                }
                setCheckingAuth(false);
            } catch {
                // Not authenticated, allow registration
                setCheckingAuth(false);
            }
        };
        checkAuth();
    }, []);

    useEffect(() => {
        if (!planSlug) { setPlanLoading(false); return; }
        Promise.all([
            // On an academy page the plan comes from that academy's own set (which may hide plans the main site shows).
            api.get(academy ? `/api/academies/${academy.slug}/plans` : '/api/plans'),
            api.get('/api/plans/billing-discounts'),
        ]).then(([plansRes, discountsRes]) => {
            const foundPlan = plansRes.data.find((p) => p.name === planSlug);
            if (foundPlan) {
                const variations = Array.isArray(foundPlan.variations) ? foundPlan.variations : [];
                const foundVariation = variations.find((v) => v.id === variationIdParam)
                    ?? variations.find((v) => v.is_default) ?? variations[0] ?? null;
                setPlan(foundPlan);
                setVariation(foundVariation);
                if (periodKey) setPeriod(discountsRes.data.find((d) => d.period_key === periodKey) ?? null);
            }
        }).catch(() => { /* falls back to a plain signup below */ })
          .finally(() => setPlanLoading(false));
    }, [planSlug, variationIdParam, periodKey, academy]);

    // Whether the wizard actually has a real plan to sell — false if the query string was
    // missing/stale, in which case registration behaves exactly like a plain signup.
    const hasPlan = !!(planSlug && plan && variation);

    const set = (field) => (val) => setFormData(prev => ({ ...prev, [field]: val }));

    // On an academy page, "this email already has an account" gets a path forward (log in and add
    // the academy workspace) instead of a dead end. Everywhere else the message is shown as before.
    function describeSignupError(err) {
        const message = err.response?.data?.message;
        if (academy && err.response?.status === 409 && /email/i.test(message ?? '')) {
            setExistingAccount(true);
            return '';
        }
        return message || t('registrationFailed');
    }

    async function handleDetailsSubmit(e) {
        e.preventDefault();
        setError('');
        setExistingAccount(false);
        if (!formData.phoneNumber.trim()) {
            setError(t('phoneRequired'));
            return;
        }

        // With a plan selected, the account isn't created here — only once the coach clicks
        // "Checkout" on the payment step (see handleCheckout), so nothing exists until they've
        // actually gone through checkout. Still worth catching a bad/duplicate email or phone
        // now rather than at the very end of checkout, so validate-only (no account write) here.
        if (hasPlan) {
            setLoading(true);
            const phone = `${formData.countryCode}${formData.phoneNumber.trim()}`;
            try {
                await api.post('/api/auth/check-availability', { email: formData.email, phone });
                setStep(1);
            } catch (err) {
                setError(describeSignupError(err));
            } finally {
                setLoading(false);
            }
            return;
        }

        setLoading(true);
        const phone = `${formData.countryCode}${formData.phoneNumber.trim()}`;
        // Shared with the server so it can fire the same CompleteRegistration event
        // (Meta dedups the browser + server copies on a matching event_id).
        const metaEventId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : undefined;
        try {
            const res = await api.post('/api/auth/register', {
                fname: formData.fname,
                lname: formData.lname,
                email: formData.email,
                password: formData.password,
                phone,
                metaEventId,
                visitorId: getVisitorId(),
                academySlug: academy?.slug,
            });
            const slug = res.data?.workspace_slug;
            if (!slug) { router.push('/login'); return; }
            trackPixelEvent('CompleteRegistration', {}, metaEventId);
            redirectToWorkspace(slug, 'dashboard?welcome=1');
        } catch (err) {
            setError(describeSignupError(err));
        } finally {
            setLoading(false);
        }
    }

    // Creates the account and immediately requests the manual-payment instructions for it, as
    // one combined action — this is the first moment anything is actually written to the
    // database for this coach; abandoning the wizard before this point leaves no trace.
    async function handleCheckout() {
        if (method === 'wallet' && !isWalletPhoneValid(walletPhone)) {
            setPayError(tCheckout('walletPhoneInvalid'));
            return;
        }
        setPaying(true);
        setPayError('');
        try {
            // A gateway failure after registration must not re-register on retry (the email
            // now exists) — reuse the account that was already created.
            let slug = registered?.slug;
            if (!slug) {
                // Shared with the server so it can fire the same CompleteRegistration event
                // (Meta dedups the browser + server copies on a matching event_id).
                const metaEventId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : undefined;
                const phone = `${formData.countryCode}${formData.phoneNumber.trim()}`;
                const registerRes = await api.post('/api/auth/register', {
                    fname: formData.fname,
                    lname: formData.lname,
                    email: formData.email,
                    password: formData.password,
                    phone,
                    metaEventId,
                    visitorId: getVisitorId(),
                    academySlug: academy?.slug,
                });
                slug = registerRes.data?.workspace_slug;
                if (!slug) {
                    setPayError(t('registrationFailed'));
                    return;
                }
                setRegistered({ slug });
                trackPixelEvent('CompleteRegistration', {}, metaEventId);
            }

            const invoiceRes = await api.post('/api/billing/create-invoice', {
                planId: plan.id,
                variationId: variation.id,
                paymentMethod: method,
                walletPhoneNumber: method === 'wallet' ? walletPhone.trim() : undefined,
            });
            if (invoiceRes.data.manualPayment) {
                setManualPayment(invoiceRes.data.manualPayment);
            } else if (invoiceRes.data.paymentUrl) {
                // Hosted gateway page (card / wallet) — it returns the browser to the
                // workspace's billing/success page, which polls until the webhook lands.
                window.location.href = invoiceRes.data.paymentUrl;
                return;
            } else if (invoiceRes.data.referenceCode || invoiceRes.data.qrPayload) {
                setGatewayPending({ paymentId: invoiceRes.data.paymentId, method, referenceCode: invoiceRes.data.referenceCode, qrPayload: invoiceRes.data.qrPayload });
            }
        } catch (err) {
            setPayError(err.response?.data?.message || err.response?.data?.error || tCheckout('payFailed'));
        } finally {
            setPaying(false);
        }
    }

    function goToWorkspace() {
        redirectToWorkspace(registered.slug, 'dashboard?welcome=1');
    }

    if (checkingAuth) {
        return (
            <div className="auth-wrapper">
                <div className="auth-card flex flex-col items-center justify-center gap-4">
                    <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin"></div>
                    <p className="text-center text-muted-foreground">{tCommon('loading')}</p>
                </div>
            </div>
        );
    }

    const detailsForm = (
        <form className="auth-form" onSubmit={handleDetailsSubmit}>
            <div className="grid grid-cols-2 gap-3">
                <TextField variant="secondary" fullWidth isRequired value={formData.fname} onChange={set('fname')}>
                    <Label>{t('firstName')}</Label>
                    <Input type="text" placeholder="John" />
                </TextField>
                <TextField variant="secondary" fullWidth isRequired value={formData.lname} onChange={set('lname')}>
                    <Label>{t('lastName')}</Label>
                    <Input type="text" placeholder="Doe" />
                </TextField>
            </div>
            <TextField variant="secondary" fullWidth isRequired value={formData.email} onChange={set('email')}>
                <Label>{t('email')}</Label>
                <Input type="email" placeholder="you@example.com" />
            </TextField>
            <TextField variant="secondary" fullWidth isRequired value={formData.password} onChange={set('password')}>
                <Label>{t('password')}</Label>
                <Input type="password" placeholder="••••••••" />
            </TextField>

            <div className="flex flex-col gap-1.5">
                <Label>{t('phoneNumber')} <span className="text-destructive">*</span></Label>
                <div className="flex gap-2">
                    <Autocomplete
                        variant="secondary"
                        value={formData.countryCode}
                        onChange={(code) => { if (code) setFormData(prev => ({ ...prev, countryCode: code })); }}
                    >
                        <Autocomplete.Trigger className="w-28">
                            <Autocomplete.Value>
                                {({ isPlaceholder }) => isPlaceholder ? '+?' : formData.countryCode}
                            </Autocomplete.Value>
                            <Autocomplete.Indicator className="size-3">
                                <ChevronsUpDown />
                            </Autocomplete.Indicator>
                        </Autocomplete.Trigger>
                        <Autocomplete.Popover>
                            <Autocomplete.Filter filter={contains}>
                                <SearchField autoFocus name="search" variant="secondary">
                                    <SearchField.Group>
                                        <SearchField.SearchIcon />
                                        <SearchField.Input placeholder={t('searchCountry')} />
                                        <SearchField.ClearButton />
                                    </SearchField.Group>
                                </SearchField>
                                <ListBox renderEmptyState={() => <EmptyState>{t('noResults')}</EmptyState>}>
                                    {COUNTRY_CODES.map((c) => (
                                        <ListBox.Item key={c.code} id={c.code} textValue={`${c.name} ${c.code}`}>
                                            <span className="w-10 shrink-0 text-muted-foreground">{c.code}</span>
                                            <span className="flex-1">{c.name}</span>
                                            <ListBox.ItemIndicator />
                                        </ListBox.Item>
                                    ))}
                                </ListBox>
                            </Autocomplete.Filter>
                        </Autocomplete.Popover>
                    </Autocomplete>
                    <Input
                        type="tel"
                        variant="secondary"
                        value={formData.phoneNumber}
                        onChange={(e) => setFormData(prev => ({ ...prev, phoneNumber: e.target.value }))}
                        placeholder="1012345678"
                        fullWidth
                    />
                </div>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
            {existingAccount && academy && (
                <p className="text-sm text-muted-foreground">
                    {tAcademy('existingAccountHint', { name: academy.name })}{" "}
                    {/* Plain anchor on purpose: on an academy host /login only exists through the proxy rewrite. */}
                    {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                    <a href="/login?join=1" className="text-primary hover:underline">{tAcademy('existingAccountLogin')}</a>
                </p>
            )}
            <Button type="submit" color="primary" fullWidth isDisabled={loading} className="mt-2">
                {loading
                    ? (hasPlan ? t('checkingDetails') : t('creatingAccount'))
                    : (hasPlan ? t('continueToPayment') : t('register'))}
            </Button>
            {!planSlug && (
                <p className="auth-link">
                    {t('hasAccount')}{" "}
                    <a href="/login">{t('loginHere')}</a>
                </p>
            )}
        </form>
    );

    // Plain signup (no plan on the query string) — original single-card layout, unchanged.
    if (!planSlug) {
        return (
            <div className="auth-wrapper">
                <div className="auth-card">
                    <h1 className="auth-title">{t('createAccount')}</h1>
                    {detailsForm}
                </div>
            </div>
        );
    }

    const discount = period?.discount_percent ?? 0;
    const months = period?.months ?? 1;
    const base = variation?.price_monthly != null ? Number(variation.price_monthly) : null;
    const effective = base != null ? Math.round(base * (1 - discount / 100)) : null;
    const periodTotal = effective != null && months > 1 ? effective * months : null;

    const STEPS = [
        { key: 'details', title: t('stepDetails') },
        { key: 'payment', title: t('stepPayment') },
        { key: 'confirm', title: t('stepConfirm') },
    ];

    return (
        <div className="auth-wrapper py-10">
            <div className="w-full max-w-3xl px-4 flex flex-col sm:flex-row gap-6 sm:gap-8">
                <div className="w-full sm:w-48 sm:shrink-0 sm:pt-2">
                    <Stepper steps={STEPS} current={step} orientation={isNarrow ? "horizontal" : "vertical"} onStepClick={setStep} />
                </div>

                <div className="auth-card max-w-none flex-1 min-w-0">
                    {step === 0 && (
                        <>
                            <h1 className="auth-title">{t('createAccount')}</h1>
                            {planLoading ? (
                                <Skeleton className="h-5 w-40 rounded mx-auto mb-4" />
                            ) : (
                                <p className="mb-4 text-sm text-primary/70 text-center">
                                    {t('selectedPlan', { plan: (plan && pickLocalized(locale, plan.display_name, plan.display_name_ar)) ?? planSlug })}
                                </p>
                            )}
                            {detailsForm}
                        </>
                    )}

                    {step === 1 && (
                        <div className="flex flex-col gap-5">
                            <button
                                type="button"
                                onClick={() => setStep(0)}
                                className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors self-start"
                            >
                                <BackChevron className="h-4 w-4" />
                                {t('back')}
                            </button>
                            <h1 className="auth-title mb-0!">{tCheckout('title')}</h1>

                            <div className="rounded-lg border border-border bg-secondary/20 px-4 py-3 flex flex-col gap-1">
                                <div className="flex items-center justify-between">
                                    <span className="text-sm font-medium text-foreground">
                                        {pickLocalized(locale, plan.display_name, plan.display_name_ar)}
                                        {(() => {
                                            const variationLabel = pickLocalized(locale, variation.label_en, variation.label_ar);
                                            return variationLabel ? ` · ${variationLabel}` : '';
                                        })()}
                                    </span>
                                    <span className="text-lg font-bold text-foreground">
                                        {effective != null ? (
                                            <>{effective.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">{variation.currency} / {tCheckout('perMonth')}</span></>
                                        ) : tCheckout('customPricing')}
                                    </span>
                                </div>
                                {periodTotal != null && (
                                    <p className="text-xs text-muted-foreground">{tCheckout('billedEvery', { amount: periodTotal.toLocaleString(), currency: variation.currency, months })}</p>
                                )}
                            </div>

                            {!manualPayment && !gatewayPending && (
                                <div className="flex flex-col gap-2">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tCheckout('paymentMethod')}</p>
                                    <PaymentMethodPicker
                                        method={method} onMethodChange={setMethod}
                                        walletPhone={walletPhone} onWalletPhoneChange={setWalletPhone}
                                        t={tCheckout}
                                    />

                                    {payError && <p className="text-sm text-destructive">{payError}</p>}

                                    <Button color="primary" fullWidth isDisabled={paying} onClick={handleCheckout} className="mt-1">
                                        {paying ? tCheckout('processing') : tCheckout('checkoutButton')}
                                    </Button>
                                </div>
                            )}

                            {gatewayPending && (
                                <>
                                    <GatewayPaymentPending {...gatewayPending} t={tCheckout} />
                                    <Button color="primary" fullWidth onClick={goToWorkspace} className="mt-1">
                                        {t('enterWorkspace')}
                                    </Button>
                                </>
                            )}

                            {manualPayment && (
                                <>
                                    <ManualPaymentPanel info={manualPayment} t={tCheckout} />
                                    <Button color="primary" fullWidth onClick={() => setStep(2)} className="mt-1">
                                        {tCheckout('continueButton')}
                                    </Button>
                                </>
                            )}
                        </div>
                    )}

                    {step === 2 && (
                        <div className="flex flex-col gap-4">
                            <button
                                type="button"
                                onClick={() => setStep(1)}
                                className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors self-start"
                            >
                                <BackChevron className="h-4 w-4" />
                                {t('back')}
                            </button>

                            <div className="flex flex-col items-center gap-4 text-center py-2">
                                <ClockBadge />
                                <div>
                                    <p className="text-xl font-bold text-foreground">{tCheckout('manualPendingTitle')}</p>
                                    <p className="text-sm text-muted-foreground mt-1">{tCheckout('manualPendingHint')}</p>
                                </div>
                                {manualPayment && (
                                    <div className="rounded-lg border border-border bg-secondary/20 px-4 py-3 w-full flex items-center justify-between gap-2">
                                        <div className="text-start">
                                            <p className="text-xs text-muted-foreground">{tCheckout('referenceCodeLabel')}</p>
                                            <p className="text-base font-bold tracking-widest text-foreground">{manualPayment.referenceCode}</p>
                                        </div>
                                        <a href={manualPayment.whatsappUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-primary hover:underline whitespace-nowrap">
                                            {tCheckout('sendProofWhatsApp')}
                                        </a>
                                    </div>
                                )}
                                <Button color="primary" fullWidth onClick={goToWorkspace}>
                                    {t('enterWorkspace')}
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
