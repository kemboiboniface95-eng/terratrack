import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Landmark,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BillingInterval,
  OrganizationProfile,
  PayIdPayment,
  PlanId,
} from '../types';
import {
  BILLING_PLANS,
  PAYID_CONFIG,
  PRICING_SUBTITLE,
  TRIAL_DAYS,
  generatePayIdReference,
  getPlanById,
  getPlanPricing,
  type BillingPlanDef,
} from '../data/billing';
import { formatAUD } from '../utils/schedule';

interface BillingConfigResponse {
  publishableKeyConfigured: boolean;
  publishableKey: string | null;
  secretKeyConfigured: boolean;
  webhookSecretConfigured?: boolean;
  mode?: 'live' | 'test' | null;
  keyModeMismatch?: boolean;
  keyVerified?: boolean | null;
  verificationError?: string | null;
  checkoutReady: boolean;
}

interface CheckoutSummary {
  planId: PlanId;
  planName: string;
  interval: BillingInterval;
  currency: 'AUD';
  subtotalAud: number;
  totalAud: number;
  annualSavingsAud: number;
}

interface CheckoutModalState {
  plan: BillingPlanDef;
  interval: BillingInterval;
  summary: CheckoutSummary;
  checkoutUrl: string | null;
  sessionId: string | null;
  errorMessage: string | null;
}

interface PayIdModalState {
  plan: BillingPlanDef;
  interval: BillingInterval;
  amountAud: number;
  reference: string;
}

interface BillingPlansProps {
  orgProfile: OrganizationProfile;
  myPayments: PayIdPayment[];
  onSubmitPayIdTransfer: (payload: {
    planId: PlanId;
    planName: string;
    interval: BillingInterval;
    amountAud: number;
    reference: string;
  }) => Promise<void>;
  onToast: (text: string, tone?: 'success' | 'warning' | 'error') => void;
}

function computeDaysLeft(trialEndsAt: string): number {
  const end = new Date(`${trialEndsAt}T23:59:59`);
  const now = new Date();
  const diffMs = end.getTime() - now.getTime();
  return Math.max(0, Math.min(TRIAL_DAYS, Math.ceil(diffMs / (1000 * 60 * 60 * 24))));
}

function formatAudExact(amount: number): string {
  return `$${amount.toLocaleString('en-AU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} AUD`;
}

export function BillingPlans({
  orgProfile,
  myPayments,
  onSubmitPayIdTransfer,
  onToast,
}: BillingPlansProps) {
  const [interval, setInterval] = useState<BillingInterval>('monthly');
  const [config, setConfig] = useState<BillingConfigResponse | null>(null);
  const [loadingPlan, setLoadingPlan] = useState<PlanId | null>(null);
  const [modalState, setModalState] = useState<CheckoutModalState | null>(null);
  const [payIdModal, setPayIdModal] = useState<PayIdModalState | null>(null);
  const [submittingPayId, setSubmittingPayId] = useState(false);

  const daysLeft = useMemo(
    () => computeDaysLeft(orgProfile.trialEndsAt),
    [orgProfile.trialEndsAt]
  );

  const activePlan = getPlanById(orgProfile.activePlanId);
  const pendingPlan = getPlanById(orgProfile.pendingPlanId);

  useEffect(() => {
    let active = true;
    fetch('/api/billing/config?verify=1')
      .then((res) => (res.ok ? (res.json() as Promise<BillingConfigResponse>) : null))
      .then((data) => {
        if (active && data) setConfig(data);
      })
      .catch(() => {
        // Keep config null if endpoint unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!modalState && !payIdModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalState(null);
        if (!submittingPayId) setPayIdModal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalState, payIdModal, submittingPayId]);

  const handleCheckoutClick = async (plan: BillingPlanDef) => {
    setLoadingPlan(plan.id);
    const localPricing = getPlanPricing(plan.monthlyPriceAud, interval);
    const fallbackSummary: CheckoutSummary = {
      planId: plan.id,
      planName: `TerraTrack ${plan.name}`,
      interval,
      currency: 'AUD',
      subtotalAud: localPricing.billedTotal,
      totalAud: localPricing.billedTotal,
      annualSavingsAud: interval === 'annual' ? localPricing.annualSavings : 0,
    };

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15_000);

    try {
      const res = await fetch('/api/billing/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          planId: plan.id,
          interval,
          orgId: orgProfile.orgId,
          workspaceId: orgProfile.orgId,
          uid: orgProfile.ownerUid,
          customerEmail: orgProfile.isDemo ? '' : orgProfile.email,
        }),
      });
      const rawText = await res.text();
      let data: {
        success?: boolean;
        checkoutUrl?: string;
        sessionId?: string | null;
        error?: string;
        summary?: CheckoutSummary;
      } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText) as typeof data;
        } catch {
          data = {
            error: `Billing server returned HTTP ${res.status} (unexpected non-JSON response). Please check that the server is running and try again.`,
          };
        }
      }

      const summary = data.summary ?? fallbackSummary;

      if (res.ok && data.checkoutUrl && data.checkoutUrl.startsWith('https://checkout.stripe.com/')) {
        setModalState({
          plan,
          interval,
          summary,
          checkoutUrl: data.checkoutUrl,
          sessionId: data.sessionId ?? null,
          errorMessage: null,
        });
      } else {
        setModalState({
          plan,
          interval,
          summary,
          checkoutUrl: null,
          sessionId: null,
          errorMessage:
            data.error ||
            `Could not start Stripe Checkout (HTTP ${res.status}). Verify STRIPE_PUBLISHABLE_KEY and STRIPE_SECRET_KEY in Settings > Secrets.`,
        });
      }
    } catch (err) {
      const isTimeout =
        err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
      setModalState({
        plan,
        interval,
        summary: fallbackSummary,
        checkoutUrl: null,
        sessionId: null,
        errorMessage: isTimeout
          ? 'The payment server timed out after 15 seconds. Please try again or use PayID below.'
          : 'Unable to reach the billing server. Please try again shortly.',
      });
    } finally {
      window.clearTimeout(timer);
      setLoadingPlan(null);
    }
  };

  const handleOpenPayId = (plan: BillingPlanDef) => {
    const pricing = getPlanPricing(plan.monthlyPriceAud, interval);
    const reference = generatePayIdReference(
      orgProfile.companyName,
      orgProfile.orgId,
      plan.id
    );
    setPayIdModal({
      plan,
      interval,
      amountAud: pricing.billedTotal,
      reference,
    });
  };

  const handleConfirmPayIdSent = async () => {
    if (!payIdModal || submittingPayId) return;
    setSubmittingPayId(true);
    try {
      await onSubmitPayIdTransfer({
        planId: payIdModal.plan.id,
        planName: `TerraTrack ${payIdModal.plan.name}`,
        interval: payIdModal.interval,
        amountAud: payIdModal.amountAud,
        reference: payIdModal.reference,
      });
      setPayIdModal(null);
    } finally {
      setSubmittingPayId(false);
    }
  };

  const handleCopyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      onToast(`${label} copied.`);
    } catch {
      onToast(`Could not copy ${label.toLowerCase()} automatically.`, 'warning');
    }
  };

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* Active Organization Status Banner */}
      <section className="rounded-2xl bg-[#0f1722] border border-[#233043] p-4 sm:p-5 xl:p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4 sm:gap-5 min-w-0">
        <div className="flex items-start gap-4 min-w-0">
          <div
            className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
              orgProfile.planStatus === 'active'
                ? 'bg-[#0c2618] border-green-600/70'
                : orgProfile.planStatus === 'pending_verification'
                ? 'bg-amber-500/15 border-amber-500/50'
                : 'bg-[#0c2618] border-green-700/60'
            }`}
          >
            {orgProfile.planStatus === 'pending_verification' ? (
              <Landmark className="w-5 h-5 text-amber-400" />
            ) : (
              <Building2 className="w-5 h-5 text-green-400" />
            )}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base sm:text-lg font-bold text-slate-100 truncate">
                {orgProfile.companyName}
              </h2>
              {orgProfile.planStatus === 'active' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-green-500/15 border border-green-500/40 text-[11px] font-semibold text-green-300 whitespace-nowrap">
                  <CheckCircle2 className="w-3 h-3" />
                  Active Subscription{activePlan ? ` · ${activePlan.name}` : ''}
                </span>
              ) : orgProfile.planStatus === 'pending_verification' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-[11px] font-semibold text-amber-200 whitespace-nowrap">
                  <Clock className="w-3 h-3" />
                  Pending Verification
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[11px] font-semibold text-amber-300 whitespace-nowrap">
                  <Clock className="w-3 h-3" />
                  7-Day Free Trial · {daysLeft} day{daysLeft === 1 ? '' : 's'} left
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              {orgProfile.planStatus === 'active' ? (
                <>
                  Current Plan:{' '}
                  <span className="text-slate-200 font-semibold">
                    {activePlan ? `TerraTrack ${activePlan.name}` : 'Paid Workspace'}
                    {orgProfile.activeInterval ? ` (${orgProfile.activeInterval})` : ''}
                  </span>
                  {orgProfile.paymentMethod === 'payid'
                    ? ' · Verified via PayID'
                    : orgProfile.paymentMethod === 'stripe'
                    ? ' · Verified via Stripe'
                    : ''}
                  {orgProfile.abn ? ` · ABN ${orgProfile.abn}` : ''}
                </>
              ) : orgProfile.planStatus === 'pending_verification' ? (
                <>
                  PayID transfer awaiting verification for{' '}
                  <span className="text-slate-200 font-semibold">
                    {pendingPlan ? `TerraTrack ${pendingPlan.name}` : 'Selected Plan'}
                  </span>
                  {orgProfile.pendingAmountAud
                    ? ` · ${formatAudExact(orgProfile.pendingAmountAud)}`
                    : ''}
                  {orgProfile.payidReference ? (
                    <>
                      {' '}
                      · Ref:{' '}
                      <span className="font-mono text-amber-300">
                        {orgProfile.payidReference}
                      </span>
                    </>
                  ) : null}
                </>
              ) : (
                <>
                  Current Plan:{' '}
                  <span className="text-slate-200 font-semibold">
                    Full-Access 7-Day Trial (All Modules Unlocked)
                  </span>
                  {orgProfile.abn ? ` · ABN ${orgProfile.abn}` : ''} · Trial ends{' '}
                  {orgProfile.trialEndsAt}
                </>
              )}
            </p>
          </div>
        </div>

        {/* Monthly / Annual Toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <div
            role="group"
            aria-label="Billing interval"
            className="inline-flex p-1 rounded-xl bg-[#0b1117] border border-[#233043]"
          >
            <button
              type="button"
              onClick={() => setInterval('monthly')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                interval === 'monthly'
                  ? 'bg-[#182334] text-amber-400 border border-[#32445e]'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setInterval('annual')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                interval === 'annual'
                  ? 'bg-[#0c2618] text-green-300 border border-green-700/70'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <span>Annual</span>
              <span className="px-1.5 py-0.5 rounded bg-green-600/30 text-green-300 text-[10px] font-bold">
                Save 20%
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Pending Verification Notice */}
      {orgProfile.planStatus === 'pending_verification' && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 px-4 py-3.5 flex items-start gap-3 text-xs text-amber-100">
          <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold text-amber-200">
              Your PayID transfer is marked Pending Verification
            </p>
            <p className="text-amber-100/80 leading-relaxed">
              Your workspace remains fully accessible while we confirm the incoming bank
              transfer to <span className="font-mono">{PAYID_CONFIG.payId}</span>
              {orgProfile.payidReference ? (
                <>
                  {' '}
                  with reference{' '}
                  <span className="font-mono font-semibold text-amber-200">
                    {orgProfile.payidReference}
                  </span>
                </>
              ) : null}
              . Your account will switch to Active automatically once verified.
            </p>
          </div>
        </div>
      )}

      {/* Subscription Tier Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5 xl:gap-6 items-stretch min-w-0">
        {BILLING_PLANS.map((plan) => {
          const pricing = getPlanPricing(plan.monthlyPriceAud, interval);
          const isLoading = loadingPlan === plan.id;
          const isActiveTier =
            orgProfile.planStatus === 'active' && orgProfile.activePlanId === plan.id;
          const isPendingTier =
            orgProfile.planStatus === 'pending_verification' &&
            orgProfile.pendingPlanId === plan.id;

          return (
            <div
              key={plan.id}
              className={`relative min-w-0 rounded-2xl p-5 xl:p-6 flex flex-col justify-between gap-6 transition-colors ${
                plan.popular
                  ? 'bg-[#131f2e] border-2 border-amber-500/80 shadow-xl shadow-black/30'
                  : 'bg-[#0f1722] border border-[#233043]'
              }`}
            >
              <div className="space-y-5">
                {/* Plan Header */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className="text-lg font-bold text-slate-100"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {plan.name}
                    </h3>
                    {isActiveTier ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-green-600 text-white text-[11px] font-bold whitespace-nowrap">
                        <CheckCircle2 className="w-3 h-3" />
                        Current Plan
                      </span>
                    ) : isPendingTier ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-200 text-[11px] font-bold whitespace-nowrap">
                        <Clock className="w-3 h-3" />
                        Pending
                      </span>
                    ) : plan.popular ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[11px] font-bold whitespace-nowrap">
                        <Sparkles className="w-3 h-3" />
                        Most Popular
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed min-h-[34px]">
                    {plan.tagline}
                  </p>
                </div>

                {/* Flat AUD Pricing Display */}
                <div className="pb-5 border-b border-[#233043] space-y-1.5">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-bold font-mono tabular-nums text-slate-100">
                      ${pricing.monthlyDisplay.toLocaleString('en-AU', {
                        minimumFractionDigits: interval === 'annual' ? 2 : 0,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                    <span className="text-xs text-slate-400 font-medium">
                      AUD / mo
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">{PRICING_SUBTITLE}</p>
                  {interval === 'annual' ? (
                    <p className="text-[11px] text-green-400 font-medium">
                      Billed {formatAUD(pricing.billedTotal)} AUD/yr · Saves{' '}
                      {formatAUD(pricing.annualSavings)}/yr
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Switch to Annual billing to save 20%
                    </p>
                  )}
                </div>

                {/* Included Features */}
                <ul className="space-y-3 text-sm text-slate-200">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5">
                      <Check
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          plan.popular ? 'text-amber-400' : 'text-green-500'
                        }`}
                      />
                      <span className="leading-snug">{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Stripe & PayID Payment Actions */}
              <div className="space-y-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => void handleCheckoutClick(plan)}
                  disabled={loadingPlan !== null}
                  className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors disabled:opacity-60 ${
                    plan.popular
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-green-600 hover:bg-green-500 text-white'
                  }`}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Preparing Stripe Checkout...
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-4 h-4" />
                      Select {plan.name} with Stripe
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenPayId(plan)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0c2618] hover:bg-[#123823] border border-green-700/80 text-green-300 text-xs sm:text-[13px] font-semibold transition-colors"
                >
                  <Landmark className="w-4 h-4 shrink-0" />
                  <span>Pay Instantly via PayID (0% Fee)</span>
                </button>

                <p className="text-[11px] text-slate-500 text-center">
                  Cancel anytime · Australian bank transfer or card
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Organization PayID Transfer History */}
      {myPayments.length > 0 && (
        <section className="rounded-2xl bg-[#0f1722] border border-[#233043] overflow-hidden min-w-0">
          <div className="px-5 py-3.5 border-b border-[#233043] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-green-400" />
              <h3 className="text-sm font-bold text-slate-100">
                PayID Transfer Submissions
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              {myPayments.length} record{myPayments.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[640px]">
              <thead className="bg-[#131c29] text-slate-400 border-b border-[#233043]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Reference</th>
                  <th className="px-4 py-2.5 font-medium">Plan</th>
                  <th className="px-4 py-2.5 font-medium">Amount</th>
                  <th className="px-4 py-2.5 font-medium">Submitted</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#233043]/70">
                {myPayments.map((p) => (
                  <tr key={p.id} className="hover:bg-[#131c29]/60">
                    <td className="px-4 py-3 font-mono text-slate-200 whitespace-nowrap">
                      {p.reference}
                    </td>
                    <td className="px-4 py-3 text-slate-200 whitespace-nowrap">
                      {p.planName}{' '}
                      <span className="text-slate-400 capitalize">({p.interval})</span>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-100 whitespace-nowrap">
                      {formatAudExact(p.amountAud)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                      {p.submittedAtLabel}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {p.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-green-500/15 border border-green-500/40 text-green-300 font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          Approved
                        </span>
                      ) : p.status === 'rejected' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-red-300 font-semibold">
                          <XCircle className="w-3 h-3" />
                          Rejected
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 font-semibold">
                          <Clock className="w-3 h-3" />
                          Pending Verification
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-400 max-w-[260px] truncate">
                      {p.reviewNote || 'Awaiting bank confirmation'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Security Footer Note */}
      <section className="rounded-xl bg-[#0f1722] border border-[#233043] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
        <div className="flex items-start gap-3 text-slate-300">
          <ShieldCheck className="w-4 h-4 text-green-500 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold text-slate-100">
              Secure AUD Billing via PayID or Stripe Checkout
            </p>
            <p className="text-slate-400">
              {PRICING_SUBTITLE}. PayID transfers carry 0% fee and are verified directly;
              card payments are processed by Stripe — TerraTrack never stores card numbers.
            </p>
          </div>
        </div>
        <div className="text-[11px] text-slate-400 sm:text-right shrink-0">
          {config?.keyModeMismatch ? (
            <span className="text-red-300 font-medium">
              Stripe key mismatch: use matching live or test keys
            </span>
          ) : config?.keyVerified === false ? (
            <span className="text-red-300 font-medium">
              {config.verificationError || 'STRIPE_SECRET_KEY verification failed'}
            </span>
          ) : config?.checkoutReady ? (
            <span className="inline-flex items-center gap-1.5 text-green-400 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {config.webhookSecretConfigured
                ? `Stripe ${config.mode === 'live' ? 'Live' : 'Test'} Checkout & Webhook connected`
                : 'Stripe Checkout connected (add STRIPE_WEBHOOK_SECRET)'}
            </span>
          ) : config?.publishableKeyConfigured ? (
            <span className="text-amber-300 font-medium">
              Add a valid STRIPE_SECRET_KEY in Settings &gt; Secrets to go live
            </span>
          ) : (
            <span className="text-slate-400">
              PayID ready · Set Stripe keys in Settings &gt; Secrets for card checkout
            </span>
          )}
        </div>
      </section>

      {/* Australian PayID Modal */}
      {payIdModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="payid-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingPayId) setPayIdModal(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0f1722] border border-[#2d3f56] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#233043] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-green-400" />
                <h3 id="payid-modal-title" className="text-sm font-bold text-slate-100">
                  Pay Instantly via PayID (0% Fee)
                </h3>
              </div>
              <button
                type="button"
                disabled={submittingPayId}
                onClick={() => setPayIdModal(null)}
                aria-label="Close PayID dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#182334] disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                Send an instant Australian bank transfer using your banking app with the
                exact details below. Include your unique reference so we can verify and
                activate your workspace quickly.
              </p>

              <div className="rounded-xl bg-[#131c29] border border-[#233043] divide-y divide-[#233043] text-sm">
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-400 uppercase tracking-wider">
                      PayID Email
                    </p>
                    <p className="font-mono text-xs sm:text-sm text-green-300 font-semibold truncate">
                      {PAYID_CONFIG.payId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(PAYID_CONFIG.payId, 'PayID Email')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0b1117] hover:bg-[#182334] border border-[#2d3f56] text-[11px] font-medium text-slate-200 shrink-0 whitespace-nowrap"
                  >
                    <Copy className="w-3 h-3" />
                    Copy PayID Email
                  </button>
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] text-slate-400 uppercase tracking-wider">
                      Account Name
                    </p>
                    <p className="text-sm font-semibold text-slate-100">
                      {PAYID_CONFIG.accountName}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-green-500/15 border border-green-500/35 text-[10px] font-semibold text-green-300">
                    0% Fee
                  </span>
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] text-slate-400 uppercase tracking-wider">
                      Exact Amount ({payIdModal.plan.name} ·{' '}
                      <span className="capitalize">{payIdModal.interval}</span>)
                    </p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-100">
                      {formatAudExact(payIdModal.amountAud)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(payIdModal.amountAud.toFixed(2), 'Amount')
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0b1117] hover:bg-[#182334] border border-[#2d3f56] text-[11px] font-medium text-slate-200 shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    Copy
                  </button>
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3 bg-amber-500/5">
                  <div className="min-w-0">
                    <p className="text-[11px] text-amber-300 uppercase tracking-wider font-medium">
                      Unique Payment Reference
                    </p>
                    <p className="font-mono text-sm font-bold text-amber-200 tracking-wide truncate">
                      {payIdModal.reference}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(payIdModal.reference, 'Payment reference')
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0b1117] hover:bg-[#182334] border border-amber-500/40 text-[11px] font-medium text-amber-200 shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    Copy
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={submittingPayId}
                  onClick={() => void handleConfirmPayIdSent()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-green-600 hover:bg-green-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {submittingPayId ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Recording submission...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      I Have Sent the PayID Transfer
                    </>
                  )}
                </button>
                <p className="text-[11px] text-slate-400 text-center">
                  Marks your subscription as <span className="text-amber-300 font-medium">Pending Verification</span> until approved. {PRICING_SUBTITLE}.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Stripe Checkout Summary / Launch Modal */}
      {modalState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalState(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0f1722] border border-[#2d3f56] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#233043] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-amber-400" />
                <h3
                  id="checkout-modal-title"
                  className="text-sm font-bold text-slate-100"
                >
                  Stripe Checkout Summary
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalState(null)}
                aria-label="Close checkout dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#182334]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-[#131c29] border border-[#233043] p-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-100">
                    {modalState.summary.planName}
                  </span>
                  <span className="text-xs font-medium text-amber-300 capitalize">
                    {modalState.summary.interval} Billing
                  </span>
                </div>
                <div className="h-px bg-[#233043]" />
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Plan total</span>
                  <span className="font-mono tabular-nums">
                    {formatAUD(modalState.summary.subtotalAud)}
                  </span>
                </div>
                {modalState.summary.annualSavingsAud > 0 && (
                  <div className="flex justify-between text-xs text-green-400">
                    <span>Annual savings included (20%)</span>
                    <span className="font-mono tabular-nums">
                      -{formatAUD(modalState.summary.annualSavingsAud)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-baseline pt-2 border-t border-[#2d3f56]">
                  <span className="text-sm font-bold text-slate-100">
                    Total Due (AUD)
                  </span>
                  <span className="text-lg font-bold font-mono tabular-nums text-green-400">
                    {formatAUD(modalState.summary.totalAud)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 pt-1">{PRICING_SUBTITLE}</p>
              </div>

              {modalState.checkoutUrl ? (
                <div className="space-y-2.5">
                  <a
                    href={modalState.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors"
                  >
                    Proceed to Stripe Checkout
                    <ExternalLink className="w-4 h-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(modalState.checkoutUrl!, 'Stripe Checkout link')
                    }
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#131c29] hover:bg-[#1a2738] border border-[#2d3f56] text-xs font-medium text-slate-200 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy Checkout Link
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-4 py-3 text-xs text-amber-200 leading-relaxed">
                    {modalState.errorMessage}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const plan = modalState.plan;
                      setModalState(null);
                      handleOpenPayId(plan);
                    }}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0c2618] hover:bg-[#123823] border border-green-700/80 text-green-300 text-xs font-semibold transition-colors"
                  >
                    <Landmark className="w-4 h-4" />
                    Pay Instantly via PayID (0% Fee) Instead
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalState(null)}
                    className="w-full px-4 py-2.5 rounded-xl bg-[#182334] hover:bg-[#213046] border border-[#2d3f56] text-sm font-semibold text-slate-100 transition-colors"
                  >
                    Close Preview
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
