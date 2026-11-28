"use client";

import PortalLogo from "@/app/components/portal/PortalLogo";

/**
 * The academy's logo (theme-swapped when a dark variant exists) or, without one, its name as text —
 * never the FitForce mark, so an academy page doesn't look like a FitForce page.
 */
export default function AcademyLogo({ academy, width = 140, height = 40, className = "" }) {
    if (!academy?.logoUrl) {
        return <span className={`text-lg font-semibold text-foreground ${className}`}>{academy?.name}</span>;
    }
    return <PortalLogo branding={academy} width={width} height={height} className={className} />;
}
