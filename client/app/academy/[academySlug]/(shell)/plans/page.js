'use client';

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import api from "@/lib/axios";
import { redirectToDashboard } from "@/lib/coachSlug";
import { pickLocalized } from "@/lib/utils";
import { useDateFormatter } from "@/utils/useDateFormatter";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useAcademy } from "@/app/contexts/academy";
import PlanPicker from "@/app/components/upgrade/PlanPicker";
import PlanCheckout from "@/app/components/upgrade/PlanCheckout";

// Plans and renewal for the academy's own students, on the academy's host. The session cookie is shared
// across the root domain, so a student signed in on the academy page is signed in here too.
//   not signed in            → the academy login, then back here (?next=/plans)
//   signed in, no workspace  → offer to add their academy workspace (a new one, never merged)
//   signed in, has one       → switch to it (if needed) and show the plans it is offered
export default function AcademyPlansPage() {
    const t = useTranslations("academy");
    const tBilling = useTranslations("billing");
    const locale = useLocale();
    const academy = useAcademy();
    const { formatDate } = useDateFormatter();
    usePageTitle(t("plansTitle"));

    const [phase, setPhase] = useState("loading"); // loading | needsJoin | ready | error
    const [workspace, setWorkspace] = useState(null);
    const [subscription, setSubscription] = useState(null);
    const [joining, setJoining] = useState(false);
    const [choice, setChoice] = useState(null);

    const loadSubscription = useCallback(async () => {
        const res = await api.get("/api/billing/subscription");
        setSubscription(res.data.subscription);
    }, []);

    // Makes the linked workspace the active one (a coach can own several), then loads its plan.
    const activate = useCallback(async (linked, currentWorkspaceId) => {
        if (linked.id !== currentWorkspaceId) await api.post("/api/auth/switch-workspace", { workspaceId: linked.id });
        setWorkspace(linked);
        await loadSubscription();
        setPhase("ready");
    }, [loadSubscription]);

    useEffect(() => {
        if (!academy) return undefined;
        let cancelled = false;
        (async () => {
            try {
                const me = await api.get("/api/auth/me");
                const { data } = await api.get(`/api/academies/${academy.slug}/workspace`);
                if (cancelled) return;
                if (!data.workspace) { setPhase("needsJoin"); return; }
                await activate(data.workspace, me.data.currentWorkspace.id);
            } catch (err) {
                if (cancelled) return;
                if (err.response?.status === 401) {
                    // Not signed in: log in on this host, then come back. Only this fixed relative path is passed.
                    window.location.replace("/login?next=%2Fplans");
                    return;
                }
                setPhase("error");
            }
        })();
        return () => { cancelled = true; };
    }, [academy, activate]);

    async function joinAcademy() {
        setJoining(true);
        try {
            const me = await api.get("/api/auth/me");
            const { data: linked } = await api.post(`/api/academies/${academy.slug}/join`, {});
            await activate(linked, me.data.currentWorkspace.id);
        } catch {
            setPhase("error");
        } finally {
            setJoining(false);
        }
    }

    const planName = subscription ? pickLocalized(locale, subscription.planDisplay, subscription.planDisplayAr) : "";

    return (
        <div className="auth-wrapper !items-start">
            <div className="w-full max-w-5xl flex flex-col gap-6">
                <div className="flex flex-col gap-1 text-center">
                    <h1 className="text-2xl font-semibold text-foreground">{t("plansHeading")}</h1>
                    <p className="text-sm text-muted-foreground">{t("plansSubtitle", { name: academy?.name ?? "" })}</p>
                </div>

                {phase === "loading" && <div className="lp-plans" aria-busy="true">{[1, 2, 3].map(n => <div key={n} className="lp-skeleton" />)}</div>}

                {phase === "error" && <p className="text-center text-sm text-destructive">{t("plansLoadFailed")}</p>}

                {phase === "needsJoin" && (
                    <div className="auth-card mx-auto text-center flex flex-col gap-4">
                        <p className="text-sm text-muted-foreground">{t("joinPrompt", { name: academy?.name ?? "" })}</p>
                        <button
                            onClick={joinAcademy}
                            disabled={joining}
                            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-40"
                        >
                            {t("joinButton")}
                        </button>
                    </div>
                )}

                {phase === "ready" && subscription && (
                    <>
                        <div className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-col gap-0.5">
                                <span className="text-sm font-medium text-foreground">{t("currentPlan", { plan: planName })}</span>
                                <span className="text-xs text-muted-foreground">
                                    {subscription.expiresAt ? t("expiresOn", { date: formatDate(subscription.expiresAt) }) : t("noExpiry")}
                                    {" · "}{workspace?.name}
                                </span>
                            </div>
                            <button
                                onClick={() => redirectToDashboard(workspace.slug)}
                                className="text-sm text-primary hover:underline"
                            >
                                {t("openWorkspace")}
                            </button>
                        </div>

                        <div className="lp lp-embed lp-embed--bare">
                            <PlanPicker
                                subscription={subscription}
                                renewLabel={tBilling("renewNow")}
                                onChoose={(plan, variation) => setChoice({ plan, variation })}
                            />
                        </div>
                    </>
                )}
            </div>

            <PlanCheckout
                choice={choice}
                onClose={() => setChoice(null)}
                onPaid={() => { loadSubscription().catch(() => {}); }}
            />
        </div>
    );
}
