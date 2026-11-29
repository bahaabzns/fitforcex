'use client';

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Mail, MessageCircle, X } from "lucide-react";
import { useLandingContent } from "@/app/contexts/landing";
import LpBrandLogo from "./LpBrandLogo";

// Icon, colour and label of a contact button follow the kind of contact channel (WhatsApp keeps its own look).
function ContactIcon({ kind, size }) {
    if (kind === "email") return <Mail width={size} height={size} aria-hidden="true" />;
    if (kind === "url") return <MessageCircle width={size} height={size} aria-hidden="true" />;
    return <WhatsAppIcon width={size} height={size} />;
}

const contactButtonClass = (kind) => (kind === "whatsapp" ? "lp-btn--wa" : "lp-btn--glass");

function WhatsAppIcon(props) {
    return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
            <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2m0 1.8a8.08 8.08 0 0 1 5.75 2.38 8.08 8.08 0 0 1 2.38 5.73c0 4.48-3.65 8.12-8.14 8.12a8.1 8.1 0 0 1-4.13-1.13l-.3-.17-3.12.82.83-3.04-.19-.31a8.06 8.06 0 0 1-1.24-4.32c0-4.48 3.65-8.08 8.15-8.08m-4.5 4.66c-.15 0-.4.06-.6.29-.21.23-.8.78-.8 1.9s.82 2.2.94 2.36c.11.15 1.6 2.5 3.95 3.4 1.94.76 2.34.6 2.76.57.42-.04 1.36-.55 1.55-1.09.19-.53.19-.99.13-1.09-.06-.09-.21-.15-.44-.27-.23-.11-1.36-.67-1.57-.75-.21-.08-.36-.11-.51.11-.15.23-.59.75-.72.9-.13.15-.27.17-.5.06-.23-.11-.96-.35-1.83-1.13-.68-.6-1.13-1.34-1.27-1.57-.13-.23-.01-.35.1-.47.11-.11.23-.27.35-.4.11-.14.15-.23.23-.38.08-.15.04-.29-.02-.4-.06-.11-.51-1.25-.71-1.71-.19-.45-.38-.39-.51-.39z" />
        </svg>
    );
}

export function LpFinalCta({ dashboardUrl }) {
    const t = useTranslations("lp.cta");
    const tNav = useTranslations("lp.nav");
    const { contact } = useLandingContent();

    return (
        <section className="lp-section" style={{ paddingTop: 0 }}>
            <div className="lp-container lp-above">
                <div className="lp-glass lp-glass--blue lp-cta">
                    <h2>{t("title")}</h2>
                    <p className="lp-lead" style={{ maxWidth: "34rem" }}>{t("subtitle")}</p>
                    <div className="lp-cta__actions">
                        <Link href={dashboardUrl || "/register"} className="lp-btn lp-btn--primary lp-btn--lg">
                            {dashboardUrl ? tNav("dashboard") : t("start")}
                        </Link>
                        {contact.enabled && (
                            <a href={contact.url} target="_blank" rel="noopener noreferrer" className={`lp-btn ${contactButtonClass(contact.kind)} lp-btn--lg`}>
                                <ContactIcon kind={contact.kind} size={20} />
                                {contact.kind === "whatsapp" ? t("whatsapp") : t("contactUs")}
                            </a>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}

export function LpFooter() {
    const t = useTranslations("lp.footer");
    const { brand, legalBase } = useLandingContent();
    // FitForce's own legal pages. On a partner's page `legalBase` is the root domain, because those paths
    // do not exist on the partner's host.
    const links = [
        { href: `${legalBase}/about`, label: t("about") },
        { href: `${legalBase}/contact`, label: t("contact") },
        { href: `${legalBase}/privacy`, label: t("privacy") },
        { href: `${legalBase}/refund-policy`, label: t("refund") },
        { href: `${legalBase}/delivery-policy`, label: t("delivery") },
    ];

    return (
        <footer className="lp-footer">
            <div className="lp-container">
                <div className="lp-footer__row">
                    <LpBrandLogo logo={brand.logo} name={brand.name} height={28} />
                    <nav className="lp-footer__links" aria-label="Footer">
                        {links.map(({ href, label }) => <Link key={href} href={href}>{label}</Link>)}
                    </nav>
                    <p>{t("rights", { year: new Date().getFullYear() })}</p>
                </div>
                {brand.poweredBy && <p className="lp-footer__credit">{t("poweredBy")}</p>}
            </div>
        </footer>
    );
}

// Chat-style popover: the visitor picks a ready-made question and lands in WhatsApp with it prefilled.
function WhatsAppChat({ open, onClose }) {
    const t = useTranslations("lp.wa");
    const { contact } = useLandingContent();
    const locale = useLocale();
    const closeRef = useRef(null);
    const questions = t.raw("questions");
    const Chevron = locale === "ar" ? ChevronLeft : ChevronRight;

    useEffect(() => {
        if (!open) return undefined;
        closeRef.current?.focus();
        const onKey = (event) => { if (event.key === "Escape") onClose(); };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [open, onClose]);

    if (!open) return null;
    return (
        <div className="lp-wachat" role="dialog" aria-modal="false" aria-labelledby="lp-wachat-title">
            <div className="lp-wachat__head">
                <span className="lp-wachat__logo"><WhatsAppIcon width={26} height={26} /></span>
                <div>
                    <strong id="lp-wachat-title">{t("title")}</strong>
                    <span>{t("status")}</span>
                </div>
                <button type="button" ref={closeRef} className="lp-wachat__close" onClick={onClose} aria-label={t("close")}>
                    <X size={20} aria-hidden="true" />
                </button>
            </div>
            <div className="lp-wachat__body">
                <p className="lp-wachat__bubble">{t("greeting")}</p>
                <p className="lp-wachat__label">{t("quick")}</p>
                <ul>
                    {questions.map((question) => (
                        <li key={question}>
                            <a href={contact.hrefForText(question)} target="_blank" rel="noopener noreferrer">
                                {question}
                                <Chevron size={18} aria-hidden="true" />
                            </a>
                        </li>
                    ))}
                </ul>
            </div>
            <a href={contact.hrefForText(t("startText"))} target="_blank" rel="noopener noreferrer" className="lp-btn lp-btn--wa lp-btn--full lp-wachat__start">
                <WhatsAppIcon width={20} height={20} />
                {t("start")}
            </a>
        </div>
    );
}

// Desktop: floating button. Phones: sticky bar with the primary action next to WhatsApp.
export function LpFloating({ dashboardUrl }) {
    const t = useTranslations("lp.bar");
    const tNav = useTranslations("lp.nav");
    const { contact } = useLandingContent();
    // Starts visible so the bar still works if the hero button is missing (e.g. logged-in view).
    const [showBar, setShowBar] = useState(true);
    const [chatOpen, setChatOpen] = useState(false);
    const toggleChat = () => setChatOpen((isOpen) => !isOpen);
    const closeChat = () => setChatOpen(false);

    // The phone bar only appears once the hero button has scrolled out of view.
    useEffect(() => {
        const heroButton = document.getElementById("lp-hero-cta");
        if (!heroButton) return undefined;
        const observer = new IntersectionObserver(([entry]) => setShowBar(!entry.isIntersecting));
        observer.observe(heroButton);
        return () => observer.disconnect();
    }, []);

    // Without a contact channel there is nothing to open: only the primary action remains in the bar.
    if (!contact.enabled) {
        return (
            <div className={`lp-bar ${showBar ? "is-visible" : ""}`}>
                <Link href={dashboardUrl || "/register"} className="lp-btn lp-btn--primary">
                    {dashboardUrl ? tNav("dashboard") : t("start")}
                </Link>
            </div>
        );
    }

    // A channel without the quick-questions chat (a plain link or e-mail) opens directly instead of a popover.
    if (!contact.chat) {
        return (
            <>
                <a href={contact.url} target="_blank" rel="noopener noreferrer" className={`lp-wa-float ${contact.kind === "whatsapp" ? "" : "lp-wa-float--neutral"}`} aria-label={contact.kind === "whatsapp" ? t("whatsapp") : t("contactUs")}>
                    <ContactIcon kind={contact.kind} size={26} />
                </a>
                <div className={`lp-bar ${showBar ? "is-visible" : ""}`}>
                    <Link href={dashboardUrl || "/register"} className="lp-btn lp-btn--primary">
                        {dashboardUrl ? tNav("dashboard") : t("start")}
                    </Link>
                    <a href={contact.url} target="_blank" rel="noopener noreferrer" className={`lp-btn ${contactButtonClass(contact.kind)}`}>
                        <ContactIcon kind={contact.kind} size={20} />
                        {contact.kind === "whatsapp" ? t("whatsapp") : t("contactUs")}
                    </a>
                </div>
            </>
        );
    }

    return (
        <>
            <WhatsAppChat open={chatOpen} onClose={closeChat} />
            <button type="button" className="lp-wa-float" aria-label={t("whatsapp")} aria-expanded={chatOpen} onClick={toggleChat}>
                {chatOpen ? <X size={26} aria-hidden="true" /> : <WhatsAppIcon width={26} height={26} />}
            </button>
            <div className={`lp-bar ${showBar ? "is-visible" : ""}`}>
                <Link href={dashboardUrl || "/register"} className="lp-btn lp-btn--primary">
                    {dashboardUrl ? tNav("dashboard") : t("start")}
                </Link>
                <button type="button" className="lp-btn lp-btn--wa" aria-expanded={chatOpen} onClick={toggleChat}>
                    <WhatsAppIcon width={20} height={20} />
                    {t("whatsapp")}
                </button>
            </div>
        </>
    );
}
