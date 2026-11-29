import { NextResponse } from "next/server";
import { fetchAcademyFavicon } from "../../../../lib/academyLandingServer";

const ICON_CACHE_SECONDS = 300;

// On an academy host /favicon.ico (the address browsers ask for by default, and the one the app root links to) serves the
// academy's own icon, so no FitForce icon can be picked by mistake. Without one it falls back to FitForce's icon on the root domain.
export async function GET(request, { params }) {
    const { academySlug } = await params;
    const icon = await fetchAcademyFavicon(academySlug);
    if (icon) {
        return new Response(icon, { headers: { "Content-Type": "image/png", "Cache-Control": `public, max-age=${ICON_CACHE_SECONDS}` } });
    }

    const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
    const [hostName, port] = (request.headers.get("host") ?? "").split(":");
    const protocol = request.headers.get("x-forwarded-proto") ?? (hostName.endsWith("lvh.me") || hostName.endsWith("localhost") ? "http" : "https");
    return NextResponse.redirect(`${protocol}://${root}${port ? `:${port}` : ""}/favicon.ico`);
}
