'use client';

import { useTranslations } from "next-intl";
import { buttonVariants } from "@heroui/react/button";
import { useAcademy } from "@/app/contexts/academy";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function AcademyLandingPage() {
    const t = useTranslations("academy");
    const academy = useAcademy();
    usePageTitle(t("landingTitle"));

    return (
        <div className="auth-wrapper">
            <div className="auth-card text-center">
                <h1 className="auth-title">{t("welcome", { name: academy?.name ?? "" })}</h1>
                <p className="text-sm text-muted-foreground mb-8">{t("tagline")}</p>
                <div className="flex flex-col gap-3">
                    {/* Plain links on purpose: these paths only exist through the academy host's proxy rewrite. */}
                    {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                    <a href="/register" className={buttonVariants({ fullWidth: true })}>{t("createAccount")}</a>
                    {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                    <a href="/login" className={buttonVariants({ fullWidth: true, variant: "secondary" })}>{t("login")}</a>
                </div>
            </div>
        </div>
    );
}
