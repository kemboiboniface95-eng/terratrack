import type { BillingInterval, PlanId } from '../types';

export const TRIAL_DAYS = 7;

export const SUPER_ADMIN_EMAIL = 'kemboiboniface95@gmail.com';

export const PAYID_CONFIG = {
  payId: 'kemboiboniface95@gmail.com',
  accountName: 'Boniface Kemboi',
} as const;

export const PRICING_SUBTITLE = 'All prices in AUD • Cancel anytime';

export interface BillingPlanDef {
  id: PlanId;
  name: string;
  shortCode: string;
  tagline: string;
  monthlyPriceAud: number;
  stripePaymentLink: string;
  popular?: boolean;
  features: string[];
}

export const BILLING_PLANS: BillingPlanDef[] = [
  {
    id: 'starter',
    name: 'Starter',
    shortCode: 'STR',
    tagline: 'For owner-operators & single field crews getting off spreadsheets.',
    monthlyPriceAud: 149,
    stripePaymentLink: 'https://buy.stripe.com/eVqcMY7sJcxp80C1CY00003',
    features: [
      '1 Crew',
      'Unlimited Aerial Quotes',
      'Basic Dispatch & Digital JSA Checklists',
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    shortCode: 'GRW',
    tagline: 'For growing contractors coordinating multiple crews and heavy plant.',
    monthlyPriceAud: 279,
    stripePaymentLink: 'https://buy.stripe.com/4gMfZa8wN40TbcOdlG00001',
    popular: true,
    features: [
      'Up to 5 Crews',
      'Heavy Equipment Conflict Alerts',
      'AI Dump Ticket Scanner & Fleet Tracking',
    ],
  },
  {
    id: 'pro_fleet',
    name: 'Pro Fleet',
    shortCode: 'PRO',
    tagline: 'For civil, demo & multi-trade fleets needing full compliance gates.',
    monthlyPriceAud: 449,
    stripePaymentLink: 'https://buy.stripe.com/bJe28k4gxdBt80C0yU00002',
    features: [
      'Unlimited Crews & Machinery',
      'Asbestos & Waste Reference Tracking Log (Manual Records)',
      'Priority Support',
    ],
  },
];

export function getPlanById(planId: PlanId | undefined): BillingPlanDef | undefined {
  if (!planId) return undefined;
  return BILLING_PLANS.find((p) => p.id === planId);
}

export function getPlanPricing(monthlyPriceAud: number, interval: BillingInterval) {
  const monthlyDisplay =
    interval === 'annual' ? Number((monthlyPriceAud * 0.8).toFixed(2)) : monthlyPriceAud;
  const billedTotal =
    interval === 'annual' ? Number((monthlyPriceAud * 12 * 0.8).toFixed(2)) : monthlyPriceAud;
  const annualSavings = Number((monthlyPriceAud * 12 - monthlyPriceAud * 12 * 0.8).toFixed(2));
  return {
    monthlyDisplay,
    billedTotal,
    annualSavings,
  };
}

export function generatePayIdReference(
  companyName: string,
  orgId: string,
  planId: PlanId
): string {
  const planCode = getPlanById(planId)?.shortCode ?? 'PLN';
  const companyTag =
    companyName
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6) || 'CORP';
  const idTag =
    orgId
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(-4) || '1000';
  return `TT-${companyTag}-${planCode}-${idTag}`;
}
