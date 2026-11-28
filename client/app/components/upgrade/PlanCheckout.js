'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import api from '@/lib/axios';
import ManualPaymentPanel from '@/app/components/ManualPaymentPanel';
import PaymentMethodPicker, { isWalletPhoneValid } from '@/app/components/PaymentMethodPicker';
import GatewayPaymentPending from '@/app/components/GatewayPaymentPending';

// Pay-for-a-plan dialog for pages outside the coach app (the academy plans page), where the
// Subscription settings page and the upgrade popup cannot be reused as they are tied to the
// /<workspace>/settings route. Same steps and the same create-invoice call as the Subscription page:
// choose a method → card/wallet/Fawry go to the gateway, manual transfer shows the transfer details.
// `choice` is { plan, variation } while open, null when closed.
export default function PlanCheckout({ choice, onClose, onPaid }) {
    const t = useTranslations('billing');
    const tAcademy = useTranslations('academy');
    const [method, setMethod] = useState('card');
    const [walletPhone, setWalletPhone] = useState('');
    const [paying, setPaying] = useState(false);
    const [error, setError] = useState('');
    const [manualPayment, setManualPayment] = useState(null);
    const [gatewayPending, setGatewayPending] = useState(null);

    if (!choice) return null;

    function close() {
        setError('');
        setManualPayment(null);
        setGatewayPending(null);
        onClose();
    }

    async function pay() {
        if (method === 'wallet' && !isWalletPhoneValid(walletPhone)) {
            setError(t('walletPhoneInvalid'));
            return;
        }
        setPaying(true);
        setError('');
        try {
            const res = await api.post('/api/billing/create-invoice', {
                planId: choice.plan.id, variationId: choice.variation.id, paymentMethod: method,
                walletPhoneNumber: method === 'wallet' ? walletPhone.trim() : undefined,
            });
            if (res.data.manualPayment) {
                setManualPayment(res.data.manualPayment);
            } else if (res.data.paymentUrl) {
                // Hosted gateway page: it returns the browser to the workspace's billing page.
                window.location.href = res.data.paymentUrl;
            } else if (res.data.referenceCode || res.data.qrPayload) {
                setGatewayPending({ paymentId: res.data.paymentId, method, referenceCode: res.data.referenceCode, qrPayload: res.data.qrPayload });
            }
        } catch (err) {
            const message = err.response?.data?.error || '';
            const limitMatch = message.match(/^(client|seat)_limit_exceeded:(\d+)$/);
            if (message === 'plan_not_available') setError(tAcademy('planNotAvailable'));
            else if (limitMatch) setError(tAcademy('overLimit', { limit: limitMatch[2] }));
            else setError(message || t('paymentFailed'));
        } finally {
            setPaying(false);
        }
    }

    const primaryButton = 'px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-40 disabled:pointer-events-none';

    return (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="bg-background rounded-xl shadow-xl flex flex-col w-full max-w-sm p-6 gap-4 max-h-[85vh] overflow-y-auto">
                {gatewayPending ? (
                    <>
                        <GatewayPaymentPending {...gatewayPending} onPaid={onPaid} t={t} />
                        <button onClick={() => { close(); onPaid?.(); }} className={primaryButton}>{t('done')}</button>
                    </>
                ) : manualPayment ? (
                    <>
                        <p className="text-base font-semibold text-foreground">{t('payManually')}</p>
                        <ManualPaymentPanel info={manualPayment} t={t} />
                        <button onClick={() => { close(); onPaid?.(); }} className={primaryButton}>{t('done')}</button>
                    </>
                ) : (
                    <>
                        <p className="text-base font-semibold text-foreground">{t('chooseMethodTitle')}</p>
                        <PaymentMethodPicker
                            method={method} onMethodChange={setMethod}
                            walletPhone={walletPhone} onWalletPhoneChange={setWalletPhone}
                            t={t}
                        />
                        {error && <p className="text-sm text-destructive">{error}</p>}
                        <div className="flex items-center justify-end gap-2 mt-1">
                            <button
                                onClick={close}
                                className="px-4 py-2 rounded-lg text-sm font-medium text-muted-foreground hover:bg-secondary transition-colors"
                            >
                                {t('cancelButton')}
                            </button>
                            <button onClick={pay} disabled={paying} className={primaryButton}>
                                {paying ? t('processing') : t('checkoutButton')}
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
