'use client';

import { useState, useEffect, Suspense } from "react";
import api from "@/lib/axios";
import { redirectToDashboard } from "@/lib/coachSlug";
import { normalizeEmail } from "@/lib/normalizeEmail";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { TextField } from "@heroui/react/textfield";
import { Label } from "@heroui/react/label";
import { Input } from "@heroui/react/input";
import { Button } from "@heroui/react/button";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useAcademy } from "@/app/contexts/academy";

// Pages on an academy host that sign-in may return to. Add paths here deliberately; never accept free text.
const ACADEMY_NEXT_PATHS = ['/plans'];

function LoginContent() {
    const t = useTranslations('auth');
    const tCommon = useTranslations('common');
    usePageTitle(t('coachLogin'));
    const router = useRouter();
    const searchParams = useSearchParams();
    const [formData, setFormData] = useState({ email: '', password: '' });
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(searchParams.get('reset') === 'success' ? t('resetSuccess') : '');
    const [loading, setLoading] = useState(false);
    const [checking, setChecking] = useState(true);
    const academy = useAcademy(); // null on the plain FitForce login page
    const tAcademy = useTranslations('academy');
    // "Log in to join": an existing coach arriving from the academy register page (?join=1).
    const wantsJoin = !!academy && searchParams.get('join') === '1';
    // Where to go after signing in on an academy host (?next=/plans). Matched against a fixed list of exact
    // paths — never parsed or followed as a URL — so it cannot send anyone to another site.
    const nextPath = academy && ACADEMY_NEXT_PATHS.includes(searchParams.get('next')) ? searchParams.get('next') : null;

    // Gives the signed-in coach their academy workspace (the server reuses one they already have),
    // switches the session to it and opens it. The redirect target comes from the server's response —
    // never from the URL — so there is no open-redirect surface here.
    async function joinAcademyAndOpen() {
        try {
            const joined = await api.post(`/api/academies/${academy.slug}/join`, {});
            await api.post('/api/auth/switch-workspace', { workspaceId: joined.data.id });
            redirectToDashboard(joined.data.slug);
        } catch {
            setError(tAcademy('joinFailed', { name: academy.name }));
            setChecking(false);
            setLoading(false);
        }
    }

    useEffect(() => {
        api.get('/api/auth/me')
            .then(res => {
                // Email-verification gate disabled for now.
                const slug = res.data?.currentWorkspace?.slug;
                if (slug) {
                    if (wantsJoin) { joinAcademyAndOpen(); return; }
                    if (nextPath) { window.location.assign(nextPath); return; }
                    redirectToDashboard(slug);
                    return;
                }
                setChecking(false);
            })
            .catch(() => setChecking(false));
        // Runs once on arrival; wantsJoin/joinAcademyAndOpen only depend on the (stable) academy and URL.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [router]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError('');
        setSuccess('');
        try {
            await api.post('/api/auth/login', { ...formData, email: normalizeEmail(formData.email) });
            if (wantsJoin) { await joinAcademyAndOpen(); return; }
            if (nextPath) { window.location.assign(nextPath); return; }
            const me = await api.get('/api/auth/me');
            // Email-verification gate disabled for now.
            const slug = me.data?.currentWorkspace?.slug;
            if (!slug) { router.push('/login'); return; }
            redirectToDashboard(slug);
        } catch (err) {
            setError(err.response?.data?.message || err.response?.data?.error || 'Invalid email or password.');
        } finally {
            setLoading(false);
        }
    };

    if (checking) {
        return (
            <div className="auth-wrapper">
                <div className="auth-card flex flex-col items-center justify-center gap-4">
                    <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin"></div>
                    <p className="text-center text-muted-foreground">{tCommon('loading')}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="auth-wrapper">
            <div className="auth-card">
                <h1 className="auth-title">{t('coachLogin')}</h1>
                <form className="auth-form" onSubmit={handleSubmit}>
                    <TextField
                        fullWidth
                        isRequired
                        variant="secondary"
                        value={formData.email}
                        onChange={(val) => setFormData(prev => ({ ...prev, email: val }))}
                    >
                        <Label>{t('email')}</Label>
                        <Input type="email" placeholder="you@example.com" />
                    </TextField>
                    <TextField
                        fullWidth
                        isRequired
                        variant="secondary"
                        value={formData.password}
                        onChange={(val) => setFormData(prev => ({ ...prev, password: val }))}
                    >
                        <Label>{t('password')}</Label>
                        <Input type="password" placeholder="••••••••" />
                    </TextField>
                    {error && <p className="text-sm text-destructive">{error}</p>}
                    {success && <p className="text-sm text-green-600">{success}</p>}
                    <Button type="submit" color="primary" fullWidth isDisabled={loading} className="mt-2">
                        {loading ? t('loggingIn') : t('login')}
                    </Button>
                    <p className="auth-link">
                        <a href="/forgot-password">{t('forgotPassword')}</a>
                    </p>
                    <p className="auth-link">
                        {t('noAccount')}{" "}
                        <a href="/register">{t('registerHere')}</a>
                    </p>
                </form>
            </div>
        </div>
    );
}

export default function LoginPage() {
    return (
        <Suspense>
            <LoginContent />
        </Suspense>
    );
}
