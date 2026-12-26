import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  ClipboardPlus,
  Mail,
  Play,
  X,
} from 'lucide-react';
import type { BillingInterval, PlanId } from '../types';
import {
  BILLING_PLANS,
  PRICING_SUBTITLE,
  getPlanPricing,
} from '../data/billing';
import { formatAUD } from '../utils/schedule';
import heroSiteImg from '../assets/images/terratrack_unbranded_site_1798196939016.jpg';
import { HomeownerPortalModal } from './HomeownerPortalModal';

type LegalDocKey = 'terms' | 'privacy' | 'refunds' | null;

interface PublicLandingPageProps {
  onOpenAuth: (tab?: 'signin' | 'signup', selectedPlan?: PlanId) => void;
  onEnterDemo: () => void;
}

const CAPABILITIES = [
  {
    number: '01',
    title: 'Workforce & Heavy Plant Dispatch',
    description:
      'Schedule field crews, excavators, chipper trucks, and tippers on one shared calendar. Automatic conflict checks flag double-booked machinery or crew clashes before trucks leave the yard.',
    span: 'md:col-span-2',
  },
  {
    number: '02',
    title: 'Aerial Quoting & GST Proposals',
    description:
      'Measure tree canopies, driveways, and demolition footprints on satellite maps, build itemised quotes with automatic 10% GST calculations, and export clean PDF proposals.',
    span: 'md:col-span-1',
  },
  {
    number: '03',
    title: 'Field Crew App & Site Photos',
    description:
      'Give operators mobile job sheets, digital JSA checklists, and stage-tagged site progress photo galleries that sync directly back to office dispatchers.',
    span: 'md:col-span-1',
  },
  {
    number: '04',
    title: 'Asbestos, Waste & Docket Record-Keeping',
    description:
      'Log landfill dockets, SafeWork notification numbers, licence expiries, and WasteLocate consignment references in one place. Internal workflow checklists help crews record required references before closing jobs (not affiliated with government portals).',
    span: 'md:col-span-2',
  },
];

const TRADES = [
  {
    title: 'Civil & Earthworks',
    summary:
      'Coordinate multi-day excavation schedules, plant operators, quarry/tip dockets, and wet-weather reschedules across active residential and commercial sites.',
  },
  {
    title: 'Tree Service & Arboriculture',
    summary:
      'Quote canopy removals and pruning from aerial imagery, assign climbing crews and chippers cleanly, and keep council permit references attached to every job.',
  },
  {
    title: 'Demolition & Strip-Outs',
    summary:
      'Record licence details, internal asbestos checklist references, waste consignment IDs, and before/after progress photos in one organised company workspace.',
  },
];

const CONTACT_EMAIL = 'support@terratrackcivil.com';

function BrandMark() {
  return (
    <svg width="30" height="30" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="shrink-0">
      <rect width="28" height="28" rx="6" fill="#14532D" />
      <rect
        x="0.5"
        y="0.5"
        width="27"
        height="27"
        rx="5.5"
        stroke="#22C55E"
        strokeOpacity="0.4"
      />
      <path
        d="M6.5 19.5L11.5 9.5L16.5 19.5H6.5Z"
        stroke="#F59E0B"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M15.5 19.5L18.8 12.8L22 19.5H15.5Z"
        fill="#22C55E"
        fillOpacity="0.85"
      />
      <line
        x1="5.5"
        y1="21.5"
        x2="22.5"
        y2="21.5"
        stroke="#F1F5F9"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function PublicLandingPage({
  onOpenAuth,
  onEnterDemo,
}: PublicLandingPageProps) {
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const [portalOpen, setPortalOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocKey>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    if (!legalDoc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLegalDoc(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [legalDoc]);

  return (
    <div className="min-h-screen bg-[#0b1117] text-slate-100 flex flex-col">
      {/* Top Navigation Bar — strict 3-zone contract */}
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-8 bg-[#0f1722]/95 backdrop-blur border-b border-[#233043]">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark */}
          <a
            href="#top"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <BrandMark />
            <span>TerraTrack</span>
          </a>

          {/* Zone 2: Clean single-line text navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
          >
            <a
              href="#platform"
              className="hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Platform
            </a>
            <a
              href="#trades"
              className="hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Trades
            </a>
            <a
              href="#pricing"
              className="hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Pricing
            </a>
            <a
              href="#contact"
              className="hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Contact
            </a>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('signin')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">Sign In / Start 7-Day Free Trial</span>
              <span className="sm:hidden">Sign In / Trial</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="px-4 sm:px-8 pt-12 pb-16 sm:pt-16 sm:pb-20 border-b border-[#1c2838]">
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="space-y-4">
                <p className="text-sm font-medium text-amber-400">
                  Built for Australian contractors
                </p>
                <h1
                  className="text-slate-100 font-bold tracking-tight"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 'clamp(2.125rem, 3.6vw, 3.125rem)',
                    lineHeight: 1.12,
                  }}
                >
                  Workforce dispatch, quoting, and compliance software in one place.
                </h1>
                <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                  <strong className="text-slate-100 font-semibold">TerraTrack</strong> is
                  subscription SaaS software for Australian civil, tree service, and
                  demolition contractors. Schedule crews and heavy plant, generate
                  aerial quotes, capture site progress photos, and organise waste and
                  safety record references from one private company workspace.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <span>Sign In / Start 7-Day Free Trial</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-[#131c29] hover:bg-[#1b2739] border border-[#2d3f56] text-slate-200 text-sm font-medium transition-colors whitespace-nowrap"
                >
                  <Play className="w-4 h-4 text-green-400 shrink-0" />
                  <span>Explore Live Demo</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 pt-1">
                <span>All plans in AUD</span>
                <span aria-hidden="true">·</span>
                <span>Starter $149/mo</span>
                <span aria-hidden="true">·</span>
                <span>Growth $279/mo</span>
                <span aria-hidden="true">·</span>
                <span>Pro Fleet $449/mo</span>
                <span aria-hidden="true">·</span>
                <span>Cancel anytime</span>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full min-h-[280px] sm:min-h-[360px] lg:min-h-full rounded-xl overflow-hidden border border-[#233043] bg-[#0f1722]">
                {!heroImgFailed ? (
                  <img
                    src={heroSiteImg}
                    alt="Two contractors in unbranded high-visibility gear reviewing site dispatch notes beside timber logs and earthmoving equipment"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <div className="w-full h-full aerial-fallback-grid flex flex-col items-center justify-center p-8 text-center">
                    <BrandMark />
                    <p className="mt-4 text-sm font-medium text-slate-200">
                      TerraTrack Field Operations
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Australian civil, tree service, and demolition contractor platform
                    </p>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0b1117]/90 via-[#0b1117]/40 to-transparent px-5 py-4">
                  <p className="text-xs text-slate-200 font-medium">
                    One isolated cloud workspace per contracting company · Office dispatch &amp; mobile field crew view
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities — Asymmetric Editorial Grid */}
        <section
          id="platform"
          className="px-4 sm:px-8 py-16 sm:py-20 border-b border-[#1c2838] scroll-mt-16"
        >
          <div className="max-w-6xl mx-auto space-y-10">
            <div className="max-w-2xl space-y-2.5">
              <h2
                className="text-2xl sm:text-3xl font-bold text-slate-100 tracking-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                What TerraTrack includes
              </h2>
              <p className="text-base text-slate-400 leading-relaxed">
                Designed around how Australian crews actually quote, schedule, execute,
                and close out outdoor contracting work—without juggling spreadsheets,
                SMS threads, and paper dockets.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {CAPABILITIES.map((item) => (
                <article
                  key={item.number}
                  className={`${item.span} rounded-xl bg-[#0f1722] border border-[#233043] p-6 sm:p-7 flex flex-col justify-between gap-4`}
                >
                  <div className="space-y-3">
                    <span className="block font-mono text-xs font-medium text-amber-400 tabular-nums">
                      {item.number}
                    </span>
                    <h3 className="text-lg font-semibold text-slate-100">
                      {item.title}
                    </h3>
                    <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
                      {item.description}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Trades & Client Portal */}
        <section
          id="trades"
          className="px-4 sm:px-8 py-16 sm:py-20 border-b border-[#1c2838] scroll-mt-16"
        >
          <div className="max-w-6xl mx-auto space-y-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-2xl space-y-2.5">
                <h2
                  className="text-2xl sm:text-3xl font-bold text-slate-100 tracking-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Purpose-built for three Australian trades
                </h2>
                <p className="text-base text-slate-400 leading-relaxed">
                  Each company receives its own private workspace isolated by verified
                  email login and database-level access controls.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPortalOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#131c29] hover:bg-[#1b2739] border border-[#2d3f56] text-slate-200 text-sm font-medium transition-colors whitespace-nowrap self-start md:self-auto"
              >
                <ClipboardPlus className="w-4 h-4 text-green-400 shrink-0" />
                <span>Post a Job (Free Quotes)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-[#233043] pt-8">
              {TRADES.map((trade) => (
                <div key={trade.title} className="space-y-2.5">
                  <h3 className="text-base font-semibold text-slate-100">
                    {trade.title}
                  </h3>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    {trade.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Transparent AUD Subscription Pricing */}
        <section
          id="pricing"
          className="px-4 sm:px-8 py-16 sm:py-20 border-b border-[#1c2838] scroll-mt-16"
        >
          <div className="max-w-6xl mx-auto space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
              <div className="space-y-2">
                <h2
                  className="text-2xl sm:text-3xl font-bold text-slate-100 tracking-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Transparent AUD subscription pricing
                </h2>
                <p className="text-base text-slate-400">
                  {PRICING_SUBTITLE} · Every new contracting company starts with a 7-day
                  free trial.
                </p>
              </div>

              <div
                role="group"
                aria-label="Subscription billing interval"
                className="inline-flex p-1 rounded-lg bg-[#0f1722] border border-[#233043] self-start sm:self-auto"
              >
                <button
                  type="button"
                  onClick={() => setBillingInterval('monthly')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    billingInterval === 'monthly'
                      ? 'bg-[#182334] text-amber-400'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingInterval('annual')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    billingInterval === 'annual'
                      ? 'bg-[#0c2618] text-green-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Annual (Save 20%)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
              {BILLING_PLANS.map((plan) => {
                const pricing = getPlanPricing(plan.monthlyPriceAud, billingInterval);
                return (
                  <div
                    key={plan.id}
                    className={`min-w-0 rounded-xl p-6 flex flex-col justify-between gap-7 ${
                      plan.popular
                        ? 'bg-[#131f2e] border border-amber-500/80'
                        : 'bg-[#0f1722] border border-[#233043]'
                    }`}
                  >
                    <div className="space-y-5">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3
                            className="text-lg font-bold text-slate-100"
                            style={{ fontFamily: 'var(--font-display)' }}
                          >
                            {plan.name}
                          </h3>
                          {plan.popular && (
                            <span className="text-xs font-semibold text-amber-400 whitespace-nowrap">
                              Most popular
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-400 leading-relaxed min-h-[42px]">
                          {plan.tagline}
                        </p>
                      </div>

                      <div className="pb-5 border-b border-[#233043] space-y-1">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-3xl font-bold font-mono tabular-nums text-slate-100">
                            ${pricing.monthlyDisplay.toLocaleString('en-AU', {
                              minimumFractionDigits: billingInterval === 'annual' ? 2 : 0,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                          <span className="text-sm text-slate-400 font-medium">
                            AUD / mo
                          </span>
                        </div>
                        <p className="text-xs text-slate-400">
                          {billingInterval === 'annual'
                            ? `Billed ${formatAUD(pricing.billedTotal)} AUD annually · Saves ${formatAUD(pricing.annualSavings)}/yr`
                            : 'Billed monthly in AUD · Cancel anytime'}
                        </p>
                      </div>

                      <ul className="space-y-2.5 text-sm text-slate-200">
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

                    <div className="space-y-2">
                      {plan.id === 'starter' ? (
                        <a
                          href="https://buy.stripe.com/eVqcMY7sJcxp80C1CY00003"
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`block text-center w-full px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                            plan.popular
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              : 'bg-green-600 hover:bg-green-500 text-white'
                          }`}
                        >
                          Start 7-Day Free Trial
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenAuth('signup', plan.id)}
                          className={`w-full px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                            plan.popular
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              : 'bg-green-600 hover:bg-green-500 text-white'
                          }`}
                        >
                          Start 7-Day Free Trial
                        </button>
                      )}
                      <p className="text-xs text-slate-500 text-center">
                        Stripe Checkout or 0% fee Australian PayID
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl bg-[#0f1722] border border-[#233043] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-100">
                  Clear subscription billing &amp; trial policy
                </p>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Payments are processed securely via Stripe Checkout (or optional
                  Australian PayID bank transfer). You can cancel your subscription at any
                  time before the next billing cycle.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLegalDoc('refunds')}
                className="text-sm font-medium text-amber-400 hover:text-amber-300 underline underline-offset-4 whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                Refund &amp; Cancellation Policy
              </button>
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="px-4 sm:px-8 py-14 sm:py-16">
          <div className="max-w-4xl mx-auto rounded-xl bg-[#0f1722] border border-[#233043] p-7 sm:p-10 text-center space-y-5">
            <h2
              className="text-2xl font-bold text-slate-100 tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Ready to run your crews from one private workspace?
            </h2>
            <p className="text-base text-slate-400 max-w-xl mx-auto leading-relaxed">
              Sign in to an existing TerraTrack account or create a verified company
              workspace with a 7-day free trial.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <span>Sign In / Start 7-Day Free Trial</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('signin')}
                className="inline-flex items-center justify-center px-4 py-3 rounded-lg bg-[#131c29] hover:bg-[#1b2739] border border-[#2d3f56] text-slate-200 text-sm font-medium transition-colors whitespace-nowrap"
              >
                Contractor Sign In
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Merchant-Verification Footer */}
      <footer
        id="contact"
        className="border-t border-[#233043] bg-[#0f1722] px-4 sm:px-8 py-10 scroll-mt-16"
      >
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="md:col-span-5 space-y-3">
              <div className="flex items-center gap-2.5">
                <BrandMark />
                <span
                  className="text-base font-bold text-slate-100"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  TerraTrack
                </span>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed max-w-sm">
                Subscription workforce dispatch, aerial quoting, and compliance software
                for Australian civil, tree service, demolition, and landscaping
                contractors. Prices listed in Australian Dollars (AUD).
              </p>
            </div>

            <div className="md:col-span-3 space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-200">Product</h3>
              <ul className="space-y-2 text-sm text-slate-400">
                <li>
                  <a href="#platform" className="hover:text-slate-100 transition-colors">
                    Platform Features
                  </a>
                </li>
                <li>
                  <a href="#pricing" className="hover:text-slate-100 transition-colors">
                    AUD Pricing ($149–$449/mo)
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('signin')}
                    className="hover:text-slate-100 transition-colors"
                  >
                    Sign In / Start 7-Day Free Trial
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setPortalOpen(true)}
                    className="hover:text-slate-100 transition-colors"
                  >
                    Post a Job (Client Portal)
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-2 space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-200">Legal</h3>
              <ul className="space-y-2 text-sm text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalDoc('terms')}
                    className="hover:text-slate-100 transition-colors text-left"
                  >
                    Terms of Service
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalDoc('privacy')}
                    className="hover:text-slate-100 transition-colors text-left"
                  >
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalDoc('refunds')}
                    className="hover:text-slate-100 transition-colors text-left"
                  >
                    Refunds &amp; Cancellation
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-2 space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-200">Contact</h3>
              <ul className="space-y-2 text-sm text-slate-400">
                <li>
                  <a
                    href={`mailto:${CONTACT_EMAIL}?subject=TerraTrack%20Support%20Inquiry`}
                    className="inline-flex items-center gap-1.5 text-amber-400 hover:text-amber-300 transition-colors break-all"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span>{CONTACT_EMAIL}</span>
                  </a>
                </li>
                <li className="text-xs text-slate-500">Australia · AEST / AEDT</li>
              </ul>
            </div>
          </div>

          <div className="border-t border-[#233043] pt-6 flex flex-col gap-2 text-xs text-slate-500">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p>© {new Date().getFullYear()} TerraTrack. All rights reserved.</p>
              <p>Payments securely processed by Stripe · All subscriptions listed in AUD.</p>
            </div>
            <p className="text-slate-500 leading-relaxed">
              Independent record-keeping software — TerraTrack is not affiliated with,
              endorsed by, or officially connected to SafeWork NSW, NSW EPA, WasteLocate,
              or any government agency. Contractors remain responsible for all statutory
              filings, licensing, and site safety compliance.
            </p>
          </div>
        </div>
      </footer>

      {/* Legal Policy Modal */}
      {legalDoc && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
          onClick={() => setLegalDoc(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl bg-[#0f1722] border border-[#2d3f56] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#233043] flex items-center justify-between gap-4 shrink-0">
              <h2
                id="legal-modal-title"
                className="text-lg font-bold text-slate-100"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {legalDoc === 'terms'
                  ? 'Terms of Service'
                  : legalDoc === 'privacy'
                  ? 'Privacy Policy'
                  : 'Refund & Cancellation Policy'}
              </h2>
              <button
                type="button"
                onClick={() => setLegalDoc(null)}
                aria-label="Close legal dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#182334] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-5 overflow-y-auto space-y-4 text-sm text-slate-300 leading-relaxed">
              {legalDoc === 'terms' && (
                <>
                  <p className="text-xs text-slate-400">
                    Effective date: December 2026 · TerraTrack Software (Australia)
                  </p>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      1. Service Description
                    </h3>
                    <p>
                      TerraTrack provides cloud-based subscription software for
                      Australian civil, tree service, demolition, and landscaping
                      contractors, including workforce and machinery dispatch, aerial
                      quoting, field crew job sheets, site photo galleries, and
                      compliance record tracking.
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      2. Accounts &amp; Email Verification
                    </h3>
                    <p>
                      Contractors must register with an accurate work email address,
                      verify that email address before accessing workspace data, and
                      maintain a strong password. You are responsible for all activity
                      under your organisation&apos;s workspace.
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      3. Subscription Pricing, Taxes &amp; Free Trial
                    </h3>
                    <p>
                      New workspaces receive a 7-day free trial. Paid plans are listed
                      in Australian Dollars (AUD) at Starter ($149/mo), Growth ($279/mo),
                      or Pro Fleet ($449/mo), or at a 20% discount when billed annually.
                      GST is applied only where applicable and shown on the checkout or
                      invoice. Payments are processed via Stripe Checkout or Australian
                      PayID bank transfer.
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      4. Data Ownership, No Government Affiliation &amp; Liability
                    </h3>
                    <p>
                      You retain ownership of the job records, client quotes, photos, and
                      dockets uploaded by your team. TerraTrack is an independent
                      record-keeping and scheduling tool and is not affiliated with,
                      endorsed by, or officially linked to SafeWork NSW, the EPA,
                      WasteLocate, or any government authority. Contractors remain solely
                      responsible for workplace health and safety, asbestos handling,
                      licensing, council permits, and statutory filings.
                    </p>
                    <p>
                      Nothing in these terms excludes, restricts, or modifies any rights
                      or guarantees that cannot be excluded under the Australian Consumer
                      Law (ACL).
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-100">5. Contact</h3>
                    <p>
                      For billing, support, or legal questions, email{' '}
                      <a
                        href={`mailto:${CONTACT_EMAIL}`}
                        className="text-amber-400 underline underline-offset-4"
                      >
                        {CONTACT_EMAIL}
                      </a>
                      .
                    </p>
                  </section>
                </>
              )}

              {legalDoc === 'privacy' && (
                <>
                  <p className="text-xs text-slate-400">
                    Effective date: December 2026 · Aligned with the Australian Privacy
                    Principles (APPs)
                  </p>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      1. Information We Collect
                    </h3>
                    <p>
                      We collect company and account details (company name, optional ABN,
                      primary trade, verified email address) and operational records you
                      choose to enter (jobs, quotes, crew schedules, compliance logs, and
                      site progress photos).
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      2. Strict Workspace Isolation
                    </h3>
                    <p>
                      Each contractor&apos;s data is scoped strictly to their verified
                      company workspace using Firebase Authentication and database
                      security rules. Other contractors cannot view your leads, quotes,
                      crew schedules, or site records. Logging out clears local session
                      caches immediately.
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      3. Cloud Hosting &amp; Payment Security
                    </h3>
                    <p>
                      Account authentication, operational data, and uploaded photos are
                      hosted on Google Cloud / Firebase infrastructure. Credit and debit
                      card payments are processed directly by Stripe. TerraTrack does not
                      receive, process, or store your full card number or CVV on its
                      servers.
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      4. Data Requests &amp; Contact
                    </h3>
                    <p>
                      To request access to, correction of, or deletion of your workspace
                      account data, contact{' '}
                      <a
                        href={`mailto:${CONTACT_EMAIL}`}
                        className="text-amber-400 underline underline-offset-4"
                      >
                        {CONTACT_EMAIL}
                      </a>
                      .
                    </p>
                  </section>
                </>
              )}

              {legalDoc === 'refunds' && (
                <>
                  <p className="text-xs text-slate-400">
                    Effective date: December 2026 · TerraTrack Billing &amp; Cancellation
                  </p>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      1. 7-Day Free Trial
                    </h3>
                    <p>
                      Every new TerraTrack company workspace begins with a 7-day free
                      trial. You are not automatically charged if you choose not to
                      subscribe after your trial period.
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      2. Cancel Anytime
                    </h3>
                    <p>
                      You may cancel your monthly or annual subscription at any time
                      before the next renewal date by emailing{' '}
                      <a
                        href={`mailto:${CONTACT_EMAIL}`}
                        className="text-amber-400 underline underline-offset-4"
                      >
                        {CONTACT_EMAIL}
                      </a>{' '}
                      or via your billing settings. Access continues through the end of
                      your current paid billing period.
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      3. Refund Policy
                    </h3>
                    <p>
                      All charges are listed and billed in Australian Dollars (AUD).
                      Duplicate or erroneous charges are refunded in full upon
                      verification. For any billing dispute or refund request, please
                      contact us at{' '}
                      <a
                        href={`mailto:${CONTACT_EMAIL}`}
                        className="text-amber-400 underline underline-offset-4"
                      >
                        {CONTACT_EMAIL}
                      </a>{' '}
                      within 14 days of the charge. Nothing in this policy limits your
                      statutory rights under the Australian Consumer Law (ACL) if the
                      software fails to meet a consumer guarantee.
                    </p>
                  </section>
                </>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-[#233043] flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setLegalDoc(null)}
                className="px-4 py-2 rounded-lg bg-[#182334] hover:bg-[#223249] text-slate-100 text-sm font-medium transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <HomeownerPortalModal
        open={portalOpen}
        onClose={() => setPortalOpen(false)}
      />
    </div>
  );
}
