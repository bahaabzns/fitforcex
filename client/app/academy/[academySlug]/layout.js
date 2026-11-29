import { fetchAcademyLanding } from "@/lib/academyLandingServer";

// Every page served on an academy host (the landing, login, register…) shares the academy's browser-tab icon when it
// has one. Without it the FitForce icon from the app root stays. The fetch is the same cached one the landing page uses.
export async function generateMetadata({ params }) {
    const { academySlug } = await params;
    const data = await fetchAcademyLanding(academySlug);
    const favicon = data?.landing.images?.favicon?.url;
    if (!favicon) return {};
    return { icons: { icon: [{ url: favicon, type: "image/png", sizes: "512x512" }], apple: [{ url: favicon, sizes: "512x512" }] } };
}

export default function AcademyHostLayout({ children }) {
    return children;
}
