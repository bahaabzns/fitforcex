import { cookies, headers } from "next/headers";
import { getLocale, getMessages } from "next-intl/server";
import { Providers } from "./providers";
import "./fonts.css";
import "./globals.css";

export const metadata = {
    title: "FitForce",
    description: "Fitness coaching platform",
};

export default async function RootLayout({ children }) {
    const cookieStore = await cookies();
    const theme = cookieStore.get("theme")?.value ?? "system";
    // Set by proxy.js on academy hosts only: a partner's page does not load FitForce's ad / session-replay tools.
    const isAcademyHost = Boolean((await headers()).get("x-academy-slug"));
    const locale = await getLocale();
    const messages = await getMessages();
    const dir = locale === "ar" ? "rtl" : "ltr";

    return (
        <html lang={locale} dir={dir} suppressHydrationWarning>
            <body suppressHydrationWarning>
                <Providers defaultTheme={theme} locale={locale} messages={messages} thirdPartyTrackers={!isAcademyHost}>
                    {children}
                </Providers>
            </body>
        </html>
    );
}
