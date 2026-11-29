import { NextResponse } from "next/server";
import { fetchAcademyLanding } from "@/lib/academyLandingServer";

const ICON_CACHE_SECONDS = 300;

// On an academy host /favicon.ico (the address browsers ask for by default, and the one the app root links to) serves the
// academy's own icon, so no FitForce icon can be picked by mistake. Without one it falls back to FitForce's icon on the root domain.
export async function GET(request, { params }) {
    const { academySlug } = await params;
    const data = await fetchAcademyLanding(academySlug);
    const iconUrl = data?.landing.images?.favicon?.url;

    if (iconUrl) {
        try {
            const response = await fetch(iconUrl, { next: { revalidate: ICON_CACHE_SECONDS } });
            if (response.ok) {
                return new Response(await response.arrayBuffer(), {
                    headers: { "Content-Type": "image/png", "Cache-Control": `public, max-age=${ICON_CACHE_SECONDS}` },
                });
            }
        } catch {
            // fall through to FitForce's icon: a missing tab icon is not worth an error
        }
    }

    const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
    const [hostName, port] = (request.headers.get("host") ?? "").split(":");
    const protocol = request.headers.get("x-forwarded-proto") ?? (hostName.endsWith("lvh.me") || hostName.endsWith("localhost") ? "http" : "https");
    return NextResponse.redirect(`${protocol}://${root}${port ? `:${port}` : ""}/favicon.ico`);
}
