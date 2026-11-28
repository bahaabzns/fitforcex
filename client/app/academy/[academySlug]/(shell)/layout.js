'use client';

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useLocale } from "next-intl";
import api from "@/lib/axios";
import { buildMarketingUrl } from "@/lib/coachSlug";
import { AcademyProvider } from "@/app/contexts/academy";
import PortalBrandStyle from "@/app/components/portal/PortalBrandStyle";
import AcademyLogo from "@/app/components/academy/AcademyLogo";
import PoweredByFooter from "@/app/components/academy/PoweredByFooter";

// Branded shell for the pre-login pages served on <academy>.<root> (the proxy rewrites that host's
// /, /login, /register, … to /academy/<slug>/…). The shared auth pages render inside it unchanged.
export default function AcademyLayout({ children }) {
    const { academySlug } = useParams();
    const locale = useLocale();
    const [academy, setAcademy] = useState(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let cancelled = false;
        api.get(`/api/academies/${academySlug}`)
            .then((res) => { if (!cancelled) setAcademy(res.data); })
            .catch(() => { if (!cancelled) setFailed(true); });
        return () => { cancelled = true; };
    }, [academySlug]);

    // An archived or unknown academy has no page: send the visitor to the marketing site.
    useEffect(() => {
        if (failed) window.location.replace(buildMarketingUrl() || "/");
    }, [failed]);

    const displayName = locale === "ar" && academy?.nameAr ? academy.nameAr : academy?.name;
    const branded = useMemo(
        () => (academy ? { ...academy, name: displayName, brandColor: academy.accentColor } : null),
        [academy, displayName],
    );

    if (!branded) {
        return <div className="min-h-screen bg-background" aria-busy="true" />;
    }

    return (
        <AcademyProvider value={branded}>
            <PortalBrandStyle branding={branded} />
            <div className="min-h-screen flex flex-col bg-background">
                <header className="flex items-center justify-center px-4 pt-6">
                    <AcademyLogo academy={branded} />
                </header>
                {/* The shared auth pages size themselves to the full viewport; let them share it with the header/footer. */}
                <main className="flex-1 flex flex-col [&_.auth-wrapper]:flex-1 [&_.auth-wrapper]:min-h-0 [&_.auth-wrapper]:px-4 [&_.auth-wrapper]:py-8">
                    {children}
                </main>
                <footer className="flex items-center justify-center px-4 pb-6">
                    <PoweredByFooter />
                </footer>
            </div>
        </AcademyProvider>
    );
}
