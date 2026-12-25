import { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Landmark,
  Loader2,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  BillingInterval,
  OrganizationProfile,
  PayIdPayment,
  PayIdPaymentStatus,
  PaymentMethod,
  PlanId,
} from '../types';
import { PAYID_CONFIG, getPlanById } from '../data/billing';

interface SuperAdminPanelProps {
  payments: PayIdPayment[];
  organizations: OrganizationProfile[];
  loading: boolean;
  error: string | null;
  reviewerEmail: string;
  onApprovePayment: (payment: PayIdPayment) => Promise<void>;
  onRejectPayment: (payment: PayIdPayment, note: string) => Promise<void>;
  onActivateOrgPlan: (params: {
    org: OrganizationProfile;
    planId: PlanId;
    interval: BillingInterval;
    paymentMethod: PaymentMethod;
  }) => Promise<void>;
  onResetOrgToTrial: (org: OrganizationProfile) => Promise<void>;
}

type FilterStatus = 'all' | PayIdPaymentStatus;

function formatAudExact(amount: number): string {
  return `$${amount.toLocaleString('en-AU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} AUD`;
}

export function SuperAdminPanel({
  payments,
  organizations,
  loading,
  error,
  reviewerEmail,
  onApprovePayment,
  onRejectPayment,
  onActivateOrgPlan,
  onResetOrgToTrial,
}: SuperAdminPanelProps) {
  const [filter, setFilter] = useState<FilterStatus>('pending_verification');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyOrgId, setBusyOrgId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [orgDrafts, setOrgDrafts] = useState<
    Record<string, { planId: PlanId; interval: BillingInterval; paymentMethod: PaymentMethod }>
  >({});

  const getOrgDraft = (org: OrganizationProfile) =>
    orgDrafts[org.orgId] ?? {
      planId: org.activePlanId ?? org.pendingPlanId ?? 'growth',
      interval: org.activeInterval ?? org.pendingInterval ?? 'monthly',
      paymentMethod: org.paymentMethod ?? 'stripe',
    };

  const updateOrgDraft = (
    org: OrganizationProfile,
    patch: Partial<{ planId: PlanId; interval: BillingInterval; paymentMethod: PaymentMethod }>
  ) => {
    setOrgDrafts((prev) => ({
      ...prev,
      [org.orgId]: {
        ...getOrgDraft(org),
        ...patch,
      },
    }));
  };

  const handleActivateOrg = async (org: OrganizationProfile) => {
    const draft = getOrgDraft(org);
    setBusyOrgId(org.orgId);
    try {
      await onActivateOrgPlan({
        org,
        planId: draft.planId,
        interval: draft.interval,
        paymentMethod: draft.paymentMethod,
      });
    } finally {
      setBusyOrgId(null);
    }
  };

  const handleResetOrg = async (org: OrganizationProfile) => {
    setBusyOrgId(org.orgId);
    try {
      await onResetOrgToTrial(org);
    } finally {
      setBusyOrgId(null);
    }
  };

  const metrics = useMemo(() => {
    const pendingList = payments.filter((p) => p.status === 'pending_verification');
    const approvedList = payments.filter((p) => p.status === 'approved');
    const activeOrgs = organizations.filter((o) => o.planStatus === 'active').length;
    const pendingAud = pendingList.reduce((acc, p) => acc + p.amountAud, 0);
    const verifiedAud = approvedList.reduce((acc, p) => acc + p.amountAud, 0);
    return {
      pendingCount: pendingList.length,
      activeOrgs,
      pendingAud,
      verifiedAud,
    };
  }, [payments, organizations]);

  const filteredPayments = useMemo(() => {
    if (filter === 'all') return payments;
    return payments.filter((p) => p.status === filter);
  }, [payments, filter]);

  const handleApprove = async (payment: PayIdPayment) => {
    setBusyId(payment.id);
    try {
      await onApprovePayment(payment);
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectConfirm = async (payment: PayIdPayment) => {
    setBusyId(payment.id);
    try {
      await onRejectPayment(
        payment,
        rejectNote.trim() ||
          'Transfer not yet matched in bank statement — please verify reference and resubmit.'
      );
      setRejectingId(null);
      setRejectNote('');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* Header Banner */}
      <section className="rounded-2xl bg-[#0f1722] border border-amber-500/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5 text-amber-400" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-base font-bold text-slate-100">
              Super Admin Payment Verification
            </h2>
            <p className="text-xs text-slate-400">
              Signed in as <span className="font-mono text-amber-300">{reviewerEmail}</span> ·
              Receiving PayID:{' '}
              <span className="font-mono text-green-300">{PAYID_CONFIG.payId}</span> (
              {PAYID_CONFIG.accountName})
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl bg-red-950/60 border border-red-800/70 px-4 py-3 text-xs text-red-200 leading-relaxed">
          {error}
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#0f1722] border border-[#233043] p-4 space-y-1">
          <p className="text-xs text-slate-400">Pending Verifications</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-400">
            {metrics.pendingCount}
          </p>
        </div>
        <div className="rounded-xl bg-[#0f1722] border border-[#233043] p-4 space-y-1">
          <p className="text-xs text-slate-400">Pending AUD Value</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-100">
            ${metrics.pendingAud.toLocaleString('en-AU', { minimumFractionDigits: 2 })}
          </p>
        </div>
        <div className="rounded-xl bg-[#0f1722] border border-[#233043] p-4 space-y-1">
          <p className="text-xs text-slate-400">Active Paid Workspaces</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-green-400">
            {metrics.activeOrgs}
          </p>
        </div>
        <div className="rounded-xl bg-[#0f1722] border border-[#233043] p-4 space-y-1">
          <p className="text-xs text-slate-400">Verified PayID AUD</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-green-400">
            ${metrics.verifiedAud.toLocaleString('en-AU', { minimumFractionDigits: 2 })}
          </p>
        </div>
      </div>

      {/* PayID Transfers Review Queue */}
      <section className="rounded-2xl bg-[#0f1722] border border-[#233043] overflow-hidden min-w-0">
        <div className="px-5 py-4 border-b border-[#233043] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-green-400" />
            <h3 className="text-sm font-bold text-slate-100">PayID Transfer Queue</h3>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'pending_verification', label: 'Pending' },
                { id: 'approved', label: 'Approved' },
                { id: 'rejected', label: 'Rejected' },
                { id: 'all', label: 'All' },
              ] as { id: FilterStatus; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-[#182334] text-amber-400 border border-[#32445e]'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent hover:bg-[#131c29]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
            Loading PayID submissions...
          </div>
        ) : filteredPayments.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No PayID transfers found in this filter.
          </div>
        ) : (
          <div className="divide-y divide-[#233043]">
            {filteredPayments.map((payment) => {
              const isBusy = busyId === payment.id;
              const isRejectOpen = rejectingId === payment.id;
              return (
                <div
                  key={payment.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#131c29]/40"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-100">
                        {payment.companyName}
                      </span>
                      <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#0b1117] border border-[#2d3f56] text-amber-300">
                        {payment.reference}
                      </span>
                      {payment.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-green-500/15 border border-green-500/40 text-[11px] font-semibold text-green-300">
                          <CheckCircle2 className="w-3 h-3" />
                          Approved
                        </span>
                      ) : payment.status === 'rejected' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-[11px] font-semibold text-red-300">
                          <XCircle className="w-3 h-3" />
                          Rejected
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-[11px] font-semibold text-amber-200">
                          <Clock className="w-3 h-3" />
                          Pending Verification
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                      <span>{payment.companyEmail}</span>
                      {payment.abn && <span>ABN {payment.abn}</span>}
                      <span className="text-slate-200 font-medium">
                        {payment.planName} ({payment.interval})
                      </span>
                      <span className="font-mono font-bold text-green-400">
                        {formatAudExact(payment.amountAud)}
                      </span>
                      <span>Submitted {payment.submittedAtLabel}</span>
                    </div>

                    {payment.reviewNote && (
                      <p className="text-[11px] text-slate-400">
                        Note: {payment.reviewNote}
                        {payment.reviewedAtLabel ? ` (${payment.reviewedAtLabel})` : ''}
                      </p>
                    )}

                    {isRejectOpen && (
                      <div className="pt-2 flex flex-col sm:flex-row gap-2 max-w-xl">
                        <input
                          type="text"
                          maxLength={240}
                          value={rejectNote}
                          onChange={(e) => setRejectNote(e.target.value)}
                          placeholder="Reason for rejection (e.g. reference not found yet)"
                          className="flex-1 px-3 py-1.5 rounded-lg bg-[#0b1117] border border-[#2d3f56] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRejectConfirm(payment)}
                          className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap"
                        >
                          Confirm Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingId(null);
                            setRejectNote('');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#182334] border border-[#2d3f56] text-slate-300 text-xs font-medium whitespace-nowrap"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>

                  {payment.status === 'pending_verification' && !isRejectOpen && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApprove(payment)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        Approve &amp; Activate
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectingId(payment.id);
                          setRejectNote('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#131c29] hover:bg-red-950/60 border border-red-800/60 disabled:opacity-60 text-red-300 text-xs font-semibold transition-colors whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Registered Workspaces Directory */}
      <section className="rounded-2xl bg-[#0f1722] border border-[#233043] overflow-hidden min-w-0">
        <div className="px-5 py-3.5 border-b border-[#233043] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-slate-100">
              Contractor Workspaces ({organizations.length})
            </h3>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[920px]">
            <thead className="bg-[#131c29] text-slate-400 border-b border-[#233043]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Company</th>
                <th className="px-4 py-2.5 font-medium">Email</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Plan / Trial End</th>
                <th className="px-4 py-2.5 font-medium text-right">
                  Manual Activation (Stripe / PayID)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#233043]/70">
              {organizations.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                    No contractor workspaces loaded yet.
                  </td>
                </tr>
              ) : (
                organizations.map((org) => {
                  const activePlan = getPlanById(org.activePlanId);
                  const pendingPlan = getPlanById(org.pendingPlanId);
                  const draft = getOrgDraft(org);
                  const isOrgBusy = busyOrgId === org.orgId;
                  return (
                    <tr key={org.orgId} className="hover:bg-[#131c29]/50">
                      <td className="px-4 py-3 font-semibold text-slate-100">
                        {org.companyName}
                        <span className="block font-mono font-normal text-[10px] text-slate-500 capitalize">
                          {org.primaryTrade.replace('_', ' ')}
                          {org.abn ? ` · ABN ${org.abn}` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-300">{org.email}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {org.planStatus === 'active' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-green-500/15 border border-green-500/40 text-green-300 font-semibold">
                            Active{org.paymentMethod ? ` · ${org.paymentMethod === 'stripe' ? 'Stripe' : 'PayID'}` : ''}
                          </span>
                        ) : org.planStatus === 'pending_verification' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-200 font-semibold">
                            Pending Verification
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#182334] border border-[#32445e] text-slate-300 font-medium">
                            7-Day Trial
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                        {org.planStatus === 'active'
                          ? `${activePlan?.name ?? 'Paid'} (${org.activeInterval ?? 'monthly'})`
                          : org.planStatus === 'pending_verification'
                          ? `${pendingPlan?.name ?? 'Pending'} · ${org.payidReference ?? ''}`
                          : `Ends ${org.trialEndsAt}`}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <select
                            aria-label={`Plan for ${org.companyName}`}
                            value={draft.planId}
                            disabled={isOrgBusy}
                            onChange={(e) =>
                              updateOrgDraft(org, { planId: e.target.value as PlanId })
                            }
                            className="px-2 py-1.5 rounded-lg bg-[#0b1117] border border-[#2d3f56] text-[11px] text-slate-100 focus:outline-none focus:border-amber-500"
                          >
                            <option value="starter">Starter</option>
                            <option value="growth">Growth</option>
                            <option value="pro_fleet">Pro Fleet</option>
                          </select>
                          <select
                            aria-label={`Interval for ${org.companyName}`}
                            value={draft.interval}
                            disabled={isOrgBusy}
                            onChange={(e) =>
                              updateOrgDraft(org, {
                                interval: e.target.value as BillingInterval,
                              })
                            }
                            className="px-2 py-1.5 rounded-lg bg-[#0b1117] border border-[#2d3f56] text-[11px] text-slate-100 focus:outline-none focus:border-amber-500"
                          >
                            <option value="monthly">Monthly</option>
                            <option value="annual">Annual</option>
                          </select>
                          <select
                            aria-label={`Payment method for ${org.companyName}`}
                            value={draft.paymentMethod}
                            disabled={isOrgBusy}
                            onChange={(e) =>
                              updateOrgDraft(org, {
                                paymentMethod: e.target.value as PaymentMethod,
                              })
                            }
                            className="px-2 py-1.5 rounded-lg bg-[#0b1117] border border-[#2d3f56] text-[11px] text-slate-100 focus:outline-none focus:border-amber-500"
                          >
                            <option value="stripe">Stripe</option>
                            <option value="payid">PayID</option>
                          </select>
                          <button
                            type="button"
                            disabled={isOrgBusy}
                            onClick={() => void handleActivateOrg(org)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-60 text-white text-[11px] font-semibold transition-colors"
                          >
                            {isOrgBusy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            Activate
                          </button>
                          {org.planStatus === 'active' && (
                            <button
                              type="button"
                              disabled={isOrgBusy}
                              onClick={() => void handleResetOrg(org)}
                              className="px-2 py-1.5 rounded-lg bg-[#182334] hover:bg-red-950/60 border border-[#2d3f56] hover:border-red-800/60 disabled:opacity-60 text-slate-300 hover:text-red-300 text-[11px] font-medium transition-colors"
                            >
                              Trial
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
