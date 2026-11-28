"use client";

import { useTranslations } from "next-intl";
import { buildMarketingUrl } from "@/lib/coachSlug";

/** Small "Powered by FitForce" credit shown on academy-branded surfaces; links to the marketing site. */
export default function PoweredByFooter({ className = "" }) {
    const t = useTranslations("academy");
    return (
        <a
            href={buildMarketingUrl() || "/"}
            target="_blank"
            rel="noopener noreferrer"
            className={`text-xs text-muted-foreground hover:text-foreground transition-colors ${className}`}
        >
            {t("poweredBy")}
        </a>
    );
}
