'use client';

import { useSyncExternalStore } from 'react';
import { RouterProvider } from '@heroui/react';
import { Toast } from '@heroui/react/toast';
import { I18nProvider } from 'react-aria-components';
import { ThemeProvider } from 'next-themes';
import { NextIntlClientProvider } from 'next-intl';
import OverlayInertFix from './components/OverlayInertFix';
import MetaPixelTracker from './components/MetaPixelTracker';
import VisitorTracker from './components/VisitorTracker';
import ClarityTracker from './components/ClarityTracker';
import { isDemoFrame } from '@/lib/axios';

const subscribeNoop = () => () => {};

export function Providers({ children, defaultTheme = 'system', locale = 'en', messages = {}, thirdPartyTrackers = true }) {
    // Inside the landing page's demo iframe: always dark, and no analytics of any kind.
    const inDemo = useSyncExternalStore(subscribeNoop, isDemoFrame, () => false);
    return (
        <NextIntlClientProvider locale={locale} messages={messages}>
            {/* React Aria manages its own locale/direction context, defaulting to
                the browser's navigator.language — independent of this app's own
                dir attribute. Without this, RTL-only components (Popover, etc.)
                render LTR whenever the visitor's browser language isn't Arabic,
                even though the app itself is displaying Arabic content. */}
            <I18nProvider locale={locale}>
                <ThemeProvider
                    attribute="class"
                    defaultTheme={defaultTheme}
                    enableSystem
                    forcedTheme={inDemo ? 'dark' : undefined}
                >
                    <RouterProvider>
                        {inDemo && <style>{`html, body { scrollbar-width: none; -ms-overflow-style: none; } html::-webkit-scrollbar, body::-webkit-scrollbar, *::-webkit-scrollbar { display: none; } main > div { padding-inline: max(16px, env(safe-area-inset-left)) max(16px, env(safe-area-inset-right)); }`}</style>}
                        <OverlayInertFix />
                        {!inDemo && thirdPartyTrackers && <MetaPixelTracker />}
                        {!inDemo && <VisitorTracker />}
                        {!inDemo && thirdPartyTrackers && <ClarityTracker />}
                        {children}
                        {/* Success/failure confirmations (e.g. the auto-assign rules table). */}
                        <Toast.Provider placement="bottom end" />
                    </RouterProvider>
                </ThemeProvider>
            </I18nProvider>
        </NextIntlClientProvider>
    );
}
