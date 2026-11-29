import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale, getMessages } from "next-intl/server";
import "@/app/landing.css";
import { academyApiUrls, fetchAcademyLanding, fetchAcademyPricing } from "@/lib/academyLandingServer";
import { faqJsonLd, landingIndexing, landingSeo, landingThemeCss, mergeLandingMessages } from "@/lib/academyLanding";
import AcademyLandingClient from "./AcademyLandingClient";

const LOCAL_HOSTS = /^(localhost|[^:]*\.localhost|lvh\.me|[^:]*\.lvh\.me)(:\d+)?$/;

/** Where the page is being served from, per the request: right in dev (http + port) and in production alike. */
async function currentRequest() {
    const requestHeaders = await headers();
    const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "";
    const protocol = requestHeaders.get("x-forwarded-proto") ?? (LOCAL_HOSTS.test(host) ? "http" : "https");
    return { origin: `${protocol}://${host}`, host, protocol };
}

/** FitForce's own site (the root domain, same protocol and port): where the footer's legal pages live. */
function marketingOrigin({ host, protocol }) {
    const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
    if (!root) return "";
    const port = host.includes(":") ? `:${host.split(":")[1]}` : "";
    return `${protocol}://${root.split(":")[0]}${port}`;
}

const displayName = (academy, locale) => (locale === "ar" && academy.nameAr ? academy.nameAr : academy.name);

export async function generateMetadata({ params, searchParams }) {
    const [{ academySlug }, { preview, lang }] = await Promise.all([params, searchParams]);
    const data = await fetchAcademyLanding(academySlug, preview);
    if (!data) return {};

    const locale = await getLocale();
    const messages = await getMessages();
    const share = data.landing.images?.share;
    const seo = landingSeo(data.landing, locale, messages.lp.meta, share?.url ?? data.academy.logoUrl);
    const { origin } = await currentRequest();
    const images = seo.image ? [{ url: seo.image, ...(share ? { width: share.width, height: share.height } : {}), alt: seo.title }] : [];
    return {
        metadataBase: new URL(origin),
        title: seo.title,
        description: seo.description,
        // Previews (unpublished draft) and ?lang variants are never indexed and point at the base URL.
        ...landingIndexing({ isPreview: data.preview, lang }),
        openGraph: { title: seo.title, description: seo.description, type: "website", siteName: displayName(data.academy, locale), locale: locale === "ar" ? "ar_EG" : "en_US", images },
        twitter: { card: images.length ? "summary_large_image" : "summary", title: seo.title, description: seo.description, images: images.map(({ url }) => url) },
    };
}

export default async function AcademyLandingPage({ params, searchParams }) {
    const [{ academySlug }, { preview }] = await Promise.all([params, searchParams]);
    const data = await fetchAcademyLanding(academySlug, preview);
    if (!data) notFound();

    const [locale, messages, initial, request] = await Promise.all([getLocale(), getMessages(), fetchAcademyPricing(academySlug), currentRequest()]);
    const lpMessages = mergeLandingMessages(messages.lp, data.landing, locale);
    // The page is dark: the dark-background logo variant when the academy has one.
    const academy = { name: displayName(data.academy, locale), logoUrl: data.academy.logoDarkUrl ?? data.academy.logoUrl };
    const themeCss = landingThemeCss(data.landing.theme);

    return (
        <>
            {themeCss && <style dangerouslySetInnerHTML={{ __html: themeCss }} />}
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(lpMessages.faq.items)).replace(/</g, "\\u003c") }} />
            <AcademyLandingClient
                locale={locale}
                lpMessages={lpMessages}
                academy={academy}
                config={data.landing}
                pricing={{ ...academyApiUrls(academySlug), initial }}
                marketingBase={marketingOrigin(request)}
            />
        </>
    );
}
