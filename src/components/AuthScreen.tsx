import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  ClipboardPlus,
  Eye,
  EyeOff,
  Hammer,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MailCheck,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sprout,
  Trees,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { BillingInterval, PrimaryTrade } from '../types';
import {
  BILLING_PLANS,
  PRICING_SUBTITLE,
  getPlanPricing,
} from '../data/billing';
import { formatAUD } from '../utils/schedule';
import {
  MIN_PASSWORD_LENGTH,
  validateStrongPassword,
} from '../utils/password';
import { HomeownerPortalModal } from './HomeownerPortalModal';

export interface SignUpPayload {
  companyName: string;
  abn: string;
  email: string;
  password: string;
  primaryTrade: PrimaryTrade;
}

export interface OnboardingPayload {
  companyName: string;
  abn: string;
  primaryTrade: PrimaryTrade;
}

interface AuthScreenProps {
  mode: 'login' | 'verify_email' | 'reset_password' | 'onboarding';
  initialTab?: 'signin' | 'signup' | 'forgot';
  onBackToHome?: () => void;
  user?: User | null;
  loading: boolean;
  error: string | null;
  notice?: string | null;
  lockoutSeconds?: number;
  resendCooldown?: number;
  onClearError: () => void;
  onEmailSignIn: (email: string, password: string) => void;
  onEmailSignUp: (payload: SignUpPayload) => void;
  onGoogleSignIn: () => void;
  onEnterDemo: () => void;
  onRequestPasswordReset: (email: string) => Promise<void>;
  onConfirmPasswordReset: (newPassword: string) => Promise<void>;
  onExitResetMode: () => void;
  onResendVerification: () => Promise<void>;
  onCheckVerification: () => Promise<void>;
  onCreateOrganization: (payload: OnboardingPayload) => void;
  onSignOut: () => void;
}

const TRADE_OPTIONS: {
  value: PrimaryTrade;
  label: string;
  icon: typeof Trees;
}[] = [
  { value: 'tree_service', label: 'Tree Service', icon: Trees },
  { value: 'demolition', label: 'Demolition', icon: Hammer },
  { value: 'landscaping', label: 'Landscaping', icon: Sprout },
  { value: 'multi_trade', label: 'Multi-Trade', icon: Layers },
];

function BrandMark() {
  return (
    <svg width="38" height="38" viewBox="0 0 28 28" fill="none" aria-hidden="true">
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

function PasswordStrengthMeter({ password }: { password: string }) {
  const result = validateStrongPassword(password);
  if (!password) {
    return (
      <p className="text-xs text-slate-400">
        Min {MIN_PASSWORD_LENGTH} characters with uppercase, lowercase, a number, and a special character.
      </p>
    );
  }

  const filledSegments =
    result.strength === 'strong'
      ? 4
      : result.strength === 'good'
      ? 3
      : result.strength === 'fair'
      ? 2
      : 1;

  const barColor =
    result.strength === 'strong'
      ? 'bg-green-500'
      : result.strength === 'good'
      ? 'bg-amber-400'
      : result.strength === 'fair'
      ? 'bg-orange-500'
      : 'bg-red-500';

  const labelColor =
    result.strength === 'strong'
      ? 'text-green-400'
      : result.strength === 'good'
      ? 'text-amber-300'
      : result.strength === 'fair'
      ? 'text-orange-400'
      : 'text-red-400';

  return (
    <div className="rounded-xl bg-[#0b1117] border border-[#233043] p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-slate-400 font-medium">Password strength</span>
        <span className={`font-semibold ${labelColor}`}>
          {result.label} ({result.passedCount}/{result.checks.length})
        </span>
      </div>
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className={`h-1.5 rounded-full transition-colors ${
              idx <= filledSegments ? barColor : 'bg-[#1e293b]'
            }`}
          />
        ))}
      </div>
      <ul className="space-y-1">
        {result.checks.map((check) => (
          <li
            key={check.id}
            className={`flex items-center gap-2 text-xs ${
              check.met ? 'text-green-300' : 'text-slate-400'
            }`}
          >
            {check.met ? (
              <Check className="w-3.5 h-3.5 text-green-400 shrink-0" />
            ) : (
              <X className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            )}
            <span>{check.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AuthScreen({
  mode,
  initialTab = 'signin',
  onBackToHome,
  user,
  loading,
  error,
  notice,
  lockoutSeconds = 0,
  resendCooldown = 0,
  onClearError,
  onEmailSignIn,
  onEmailSignUp,
  onGoogleSignIn,
  onEnterDemo,
  onRequestPasswordReset,
  onConfirmPasswordReset,
  onExitResetMode,
  onResendVerification,
  onCheckVerification,
  onCreateOrganization,
  onSignOut,
}: AuthScreenProps) {
  const [authTab, setAuthTab] = useState<'signin' | 'signup' | 'forgot'>(initialTab);
  const [companyName, setCompanyName] = useState(
    user?.displayName ? `${user.displayName} Contracting` : ''
  );
  const [abn, setAbn] = useState('');
  const [primaryTrade, setPrimaryTrade] = useState<PrimaryTrade>('multi_trade');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [portalOpen, setPortalOpen] = useState(false);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');

  useEffect(() => {
    setAuthTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setLocalError(null);
  }, [mode]);

  const activeError = localError || error;
  const isLockedOut = lockoutSeconds > 0;

  const handleTabSwitch = (nextTab: 'signin' | 'signup' | 'forgot') => {
    setAuthTab(nextTab);
    setLocalError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    onClearError();
  };

  const handleStartTrialFromPricing = () => {
    handleTabSwitch('signup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSignInSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isLockedOut || !email.trim() || !password) return;
    setLocalError(null);
    onEmailSignIn(email.trim(), password);
  };

  const handleSignUpSubmit = (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!companyName.trim()) {
      setLocalError('Please enter your company name.');
      return;
    }
    if (!email.trim()) {
      setLocalError('Please enter a valid work email address.');
      return;
    }
    const check = validateStrongPassword(password);
    if (!check.isValid) {
      setLocalError(check.errorMessage || 'Please choose a stronger password.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match. Please re-enter both fields.');
      return;
    }
    onEmailSignUp({
      companyName: companyName.trim(),
      abn: abn.trim(),
      email: email.trim(),
      password,
      primaryTrade,
    });
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!email.trim()) {
      setLocalError('Please enter your work email address.');
      return;
    }
    await onRequestPasswordReset(email.trim());
  };

  const handleResetConfirmSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const check = validateStrongPassword(password);
    if (!check.isValid) {
      setLocalError(check.errorMessage || 'Please choose a stronger password.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match. Please re-enter both fields.');
      return;
    }
    await onConfirmPasswordReset(password);
  };

  const handleOnboardingSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) return;
    onCreateOrganization({
      companyName: companyName.trim(),
      abn: abn.trim(),
      primaryTrade,
    });
  };

  return (
    <div className="min-h-screen bg-[#0b1117] text-slate-100 flex flex-col">
      {/* Public Landing Page Navigation Bar */}
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-8 bg-[#0f1722]/95 backdrop-blur border-b border-[#233043] flex items-center justify-between gap-4 shrink-0">
        {onBackToHome ? (
          <button
            type="button"
            onClick={onBackToHome}
            className="flex items-center gap-3 min-w-0 text-left group"
          >
            <BrandMark />
            <div className="min-w-0">
              <span
                className="block text-lg font-bold tracking-tight text-slate-100 group-hover:text-amber-300 transition-colors leading-none whitespace-nowrap"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                TerraTrack
              </span>
              <span className="hidden sm:block text-xs text-slate-400 whitespace-nowrap mt-0.5">
                Tree Service · Demolition · Landscaping
              </span>
            </div>
          </button>
        ) : (
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark />
            <div className="min-w-0">
              <span
                className="block text-lg font-bold tracking-tight text-slate-100 leading-none whitespace-nowrap"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                TerraTrack
              </span>
              <span className="hidden sm:block text-xs text-slate-400 whitespace-nowrap mt-0.5">
                Tree Service · Demolition · Landscaping
              </span>
            </div>
          </div>
        )}

        <nav
          aria-label="Public navigation"
          className="flex items-center gap-2 sm:gap-3 shrink-0"
        >
          {onBackToHome && mode === 'login' && (
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-300 hover:text-slate-100 hover:bg-[#182334] transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Back to Home</span>
            </button>
          )}
          {mode === 'login' && (
            <a
              href="#pricing"
              className="hidden md:inline-flex items-center px-3 py-2 rounded-lg text-sm font-medium text-slate-300 hover:text-slate-100 hover:bg-[#182334] transition-colors whitespace-nowrap"
            >
              Pricing
            </a>
          )}
          <button
            type="button"
            onClick={() => setPortalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg bg-green-600 hover:bg-green-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shadow-sm"
          >
            <ClipboardPlus className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Post a Job (Free Quotes)</span>
            <span className="sm:hidden">Post a Job</span>
          </button>
        </nav>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-8 sm:py-12 gap-12 sm:gap-16">
        <div className="w-full max-w-[480px] rounded-2xl bg-[#0f1722] border border-[#233043] p-6 sm:p-8 space-y-5 shadow-2xl">
          {/* Brand Header */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BrandMark />
              <div>
                <h1
                  className="text-xl font-bold tracking-tight text-slate-100 leading-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  TerraTrack
                </h1>
                <p className="text-xs text-slate-400">
                  Contractor Dispatch, Quoting &amp; Compliance
                </p>
              </div>
            </div>
          </div>

          {mode === 'verify_email' ? (
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
                <MailCheck className="w-6 h-6 text-amber-400" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-100">
                  Verify your email address
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  We sent a verification link to{' '}
                  <span className="font-semibold text-amber-300 break-all">
                    {user?.email || 'your email address'}
                  </span>
                  . Please verify your email before accessing workspace data or starting your 7-day free trial.
                </p>
              </div>

              {notice && (
                <div className="rounded-lg bg-green-950/60 border border-green-700/70 px-3.5 py-2.5 text-sm text-green-200 leading-relaxed">
                  {notice}
                </div>
              )}

              {activeError && (
                <div className="rounded-lg bg-red-950/60 border border-red-800/70 px-3.5 py-2.5 text-sm text-red-200 leading-relaxed">
                  {activeError}
                </div>
              )}

              <div
                role="alert"
                className="rounded-xl bg-amber-500/15 border-2 border-amber-400/85 p-4 space-y-3"
              >
                <div className="flex items-start gap-3">
                  <Mail className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                  <p className="text-sm font-medium text-amber-50 leading-relaxed">
                    Can&apos;t find the email? Check your{' '}
                    <span className="font-bold text-amber-200">Spam</span> or{' '}
                    <span className="font-bold text-amber-200">Junk</span> folder for an
                    email from{' '}
                    <span className="font-mono font-bold text-white bg-amber-500/25 px-1.5 py-0.5 rounded break-all">
                      noreply@firebaseapp.com
                    </span>{' '}
                    and click <span className="font-bold text-amber-200">Not Spam</span>.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={loading || resendCooldown > 0}
                  onClick={() => void onResendVerification()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  {resendCooldown > 0
                    ? `Resend Verification Email (${resendCooldown}s)`
                    : 'Resend Verification Email'}
                </button>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void onCheckVerification()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-60 text-white font-semibold text-sm transition-colors"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  I&apos;ve Verified My Email
                </button>

                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#131c29] text-sm font-medium transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  Log Out
                </button>
              </div>
            </div>
          ) : mode === 'reset_password' ? (
            <form onSubmit={(e) => void handleResetConfirmSubmit(e)} className="space-y-4">
              <div className="space-y-1">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center mb-2">
                  <KeyRound className="w-5 h-5 text-amber-400" />
                </div>
                <h2 className="text-lg font-semibold text-slate-100">
                  Set a new strong password
                </h2>
                <p className="text-sm text-slate-400">
                  Your new password must meet all TerraTrack security requirements.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reset-new-password"
                  className="block text-sm font-medium text-slate-300"
                >
                  New password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="reset-new-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 12 characters"
                    className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <PasswordStrengthMeter password={password} />

              <div className="space-y-1.5">
                <label
                  htmlFor="reset-confirm-password"
                  className="block text-sm font-medium text-slate-300"
                >
                  Confirm new password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="reset-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {activeError && (
                <div className="rounded-lg bg-red-950/60 border border-red-800/70 px-3.5 py-2.5 text-sm text-red-200 leading-relaxed">
                  {activeError}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Update Password
              </button>

              <button
                type="button"
                onClick={onExitResetMode}
                className="w-full inline-flex items-center justify-center gap-1.5 text-sm text-slate-400 hover:text-slate-100 py-1"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Log In
              </button>
            </form>
          ) : mode === 'login' ? (
            <>
              {/* Segmented Login / Sign Up Switch */}
              {authTab !== 'forgot' && (
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0b1117] border border-[#233043]">
                  <button
                    type="button"
                    onClick={() => handleTabSwitch('signin')}
                    className={`py-2 rounded-lg text-sm font-semibold transition-colors ${
                      authTab === 'signin'
                        ? 'bg-[#182334] text-amber-400 border border-[#32445e]'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Log In
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTabSwitch('signup')}
                    className={`py-2 rounded-lg text-sm font-semibold transition-colors ${
                      authTab === 'signup'
                        ? 'bg-[#182334] text-amber-400 border border-[#32445e]'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Sign Up
                  </button>
                </div>
              )}

              {authTab === 'signin' ? (
                <form onSubmit={handleSignInSubmit} className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold text-slate-100">
                      Welcome back
                    </h2>
                    <p className="text-sm text-slate-400">
                      Access your company&apos;s private dispatch, quotes, and compliance logs.
                    </p>
                  </div>

                  {notice && (
                    <div className="rounded-lg bg-green-950/60 border border-green-700/70 px-3.5 py-2.5 text-sm text-green-200 leading-relaxed">
                      {notice}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-email"
                      className="block text-sm font-medium text-slate-300"
                    >
                      Work email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="login-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="ops@ridgewaycivil.com.au"
                        className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="login-password"
                        className="block text-sm font-medium text-slate-300"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => handleTabSwitch('forgot')}
                        className="text-xs font-medium text-amber-400 hover:text-amber-300"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isLockedOut && (
                    <div className="rounded-lg bg-amber-950/60 border border-amber-700/70 px-3.5 py-2.5 text-sm text-amber-200 leading-relaxed">
                      Too many failed attempts. Please wait{' '}
                      <span className="font-mono font-semibold">{lockoutSeconds}s</span>{' '}
                      before trying again.
                    </div>
                  )}

                  {activeError && !isLockedOut && (
                    <div className="rounded-lg bg-red-950/60 border border-red-800/70 px-3.5 py-2.5 text-sm text-red-200 leading-relaxed">
                      {activeError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading || isLockedOut}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Signing in...
                      </>
                    ) : isLockedOut ? (
                      `Locked (${lockoutSeconds}s)`
                    ) : (
                      'Log In to Workspace'
                    )}
                  </button>
                </form>
              ) : authTab === 'forgot' ? (
                <form onSubmit={(e) => void handleForgotSubmit(e)} className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold text-slate-100">
                      Reset your password
                    </h2>
                    <p className="text-sm text-slate-400">
                      Enter your work email and we&apos;ll send a reset link. New passwords require 12+ characters with mixed case, a number, and a symbol.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="forgot-email"
                      className="block text-sm font-medium text-slate-300"
                    >
                      Work email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="forgot-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@company.com.au"
                        className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  {notice && (
                    <div className="rounded-lg bg-green-950/60 border border-green-700/70 px-3.5 py-2.5 text-sm text-green-200 leading-relaxed">
                      {notice}
                    </div>
                  )}

                  {activeError && (
                    <div className="rounded-lg bg-red-950/60 border border-red-800/70 px-3.5 py-2.5 text-sm text-red-200 leading-relaxed">
                      {activeError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    Send Password Reset Link
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTabSwitch('signin')}
                    className="w-full inline-flex items-center justify-center gap-1.5 text-sm text-slate-400 hover:text-slate-100 py-1"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Back to Log In
                  </button>
                </form>
              ) : (
                <form onSubmit={handleSignUpSubmit} className="space-y-3.5">
                  <div className="space-y-0.5">
                    <h2 className="text-lg font-semibold text-slate-100">
                      Start your 7-day free trial
                    </h2>
                    <p className="text-sm text-slate-400">
                      Verify your email after signup to unlock your private cloud workspace.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-company"
                      className="block text-sm font-medium text-slate-300"
                    >
                      Company Name <span className="text-amber-400">*</span>
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="signup-company"
                        type="text"
                        required
                        autoComplete="organization"
                        maxLength={120}
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="e.g. Ridgeway Tree & Civil Pty Ltd"
                        className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-abn"
                      className="block text-sm font-medium text-slate-300"
                    >
                      ABN <span className="text-slate-500 font-normal">(optional)</span>
                    </label>
                    <input
                      id="signup-abn"
                      type="text"
                      maxLength={24}
                      value={abn}
                      onChange={(e) => setAbn(e.target.value)}
                      placeholder="e.g. 51 824 753 556"
                      className="w-full px-3 py-2 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-sm font-medium text-slate-300">
                      Primary Trade
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {TRADE_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = primaryTrade === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setPrimaryTrade(opt.value)}
                            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors text-left ${
                              active
                                ? 'bg-[#0c2618] border-green-600 text-green-300'
                                : 'bg-[#131c29] border-[#2d3f56] text-slate-300 hover:bg-[#1a2738]'
                            }`}
                          >
                            <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-green-400' : 'text-slate-400'}`} />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-email"
                      className="block text-sm font-medium text-slate-300"
                    >
                      Work Email <span className="text-amber-400">*</span>
                    </label>
                    <input
                      id="signup-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com.au"
                      className="w-full px-3 py-2 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-password"
                      className="block text-sm font-medium text-slate-300"
                    >
                      Password <span className="text-amber-400">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="signup-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={MIN_PASSWORD_LENGTH}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={`Min ${MIN_PASSWORD_LENGTH} chars (strong)`}
                        className="w-full pl-3 pr-10 py-2 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <PasswordStrengthMeter password={password} />

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-confirm-password"
                      className="block text-sm font-medium text-slate-300"
                    >
                      Confirm Password <span className="text-amber-400">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="signup-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full pl-3 pr-10 py-2 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {activeError && (
                    <div className="rounded-lg bg-red-950/60 border border-red-800/70 px-3.5 py-2.5 text-sm text-red-200 leading-relaxed">
                      {activeError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Creating account...
                      </>
                    ) : (
                      'Create Account & Send Verification'
                    )}
                  </button>
                </form>
              )}

              {/* Alternative Sign-In & Instant Demo */}
              {authTab !== 'forgot' && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center gap-3 text-xs text-slate-500 uppercase tracking-wider">
                    <div className="flex-1 h-px bg-[#233043]" />
                    <span>or</span>
                    <div className="flex-1 h-px bg-[#233043]" />
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      onClick={onGoogleSignIn}
                      disabled={loading}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#131c29] hover:bg-[#1a2738] border border-[#2d3f56] disabled:opacity-60 text-slate-200 font-medium text-sm transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4 text-slate-300" />
                      Continue with Google
                    </button>

                    <button
                      type="button"
                      onClick={onEnterDemo}
                      disabled={loading}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0c2618] hover:bg-[#123823] border border-green-700/80 disabled:opacity-60 text-green-300 font-semibold text-sm transition-colors"
                    >
                      <Play className="w-4 h-4" />
                      Continue with Demo Workspace
                    </button>
                  </div>
                </div>
              )}

              <p className="text-xs text-slate-500 text-center leading-relaxed">
                Every contracting company&apos;s data is isolated under its own verified
                private workspace with Firebase Authentication and strict Firestore rules.
              </p>
            </>
          ) : (
            <form onSubmit={handleOnboardingSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-100">
                  Set up your organization workspace
                </h2>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Verified as{' '}
                  <span className="text-slate-200 font-medium">{user?.email}</span>. Enter
                  your business details to initialize your private database with a 7-day
                  free trial.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="company-name"
                  className="block text-sm font-medium text-slate-300"
                >
                  Company Name <span className="text-amber-400">*</span>
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="company-name"
                    type="text"
                    required
                    autoComplete="organization"
                    maxLength={120}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. Ridgeway Tree & Civil Pty Ltd"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="onboarding-abn"
                  className="block text-sm font-medium text-slate-300"
                >
                  ABN <span className="text-slate-500 font-normal">(optional)</span>
                </label>
                <input
                  id="onboarding-abn"
                  type="text"
                  maxLength={24}
                  value={abn}
                  onChange={(e) => setAbn(e.target.value)}
                  placeholder="e.g. 51 824 753 556"
                  className="w-full px-3 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-sm font-medium text-slate-300">
                  Primary Trade
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {TRADE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = primaryTrade === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPrimaryTrade(opt.value)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors text-left ${
                          active
                            ? 'bg-[#0c2618] border-green-600 text-green-300'
                            : 'bg-[#131c29] border-[#2d3f56] text-slate-300 hover:bg-[#1a2738]'
                        }`}
                      >
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-green-400' : 'text-slate-400'}`} />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeError && (
                <div className="rounded-lg bg-red-950/60 border border-red-800/70 px-3.5 py-2.5 text-sm text-red-200 leading-relaxed">
                  {activeError}
                </div>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={loading || !companyName.trim()}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-60 text-white font-semibold text-sm transition-colors"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    'Create Workspace'
                  )}
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="px-3.5 py-2.5 rounded-lg bg-[#131c29] hover:bg-[#1a2738] border border-[#2d3f56] text-slate-300 text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" />
                  Logout
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Public Landing Page Flat AUD Pricing Section */}
        {mode === 'login' && (
          <section
            id="pricing"
            className="w-full max-w-5xl mx-auto space-y-6 pb-8 scroll-mt-24"
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <h2
                  className="text-2xl sm:text-3xl font-bold text-slate-100 tracking-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Simple, flat Australian pricing
                </h2>
                <p className="text-sm text-slate-400">
                  {PRICING_SUBTITLE} · Every new company starts with a 7-Day Free Trial.
                </p>
              </div>
              <div
                role="group"
                aria-label="Landing page billing interval"
                className="inline-flex p-1 rounded-xl bg-[#0f1722] border border-[#233043] self-start sm:self-auto"
              >
                <button
                  type="button"
                  onClick={() => setBillingInterval('monthly')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    billingInterval === 'monthly'
                      ? 'bg-[#182334] text-amber-400 border border-[#32445e]'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingInterval('annual')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                    billingInterval === 'annual'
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

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 items-stretch">
              {BILLING_PLANS.map((plan) => {
                const pricing = getPlanPricing(plan.monthlyPriceAud, billingInterval);
                return (
                  <div
                    key={plan.id}
                    className={`min-w-0 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-6 ${
                      plan.popular
                        ? 'bg-[#131f2e] border-2 border-amber-500/80 shadow-xl shadow-black/30'
                        : 'bg-[#0f1722] border border-[#233043]'
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3
                            className="text-lg font-bold text-slate-100"
                            style={{ fontFamily: 'var(--font-display)' }}
                          >
                            {plan.name}
                          </h3>
                          {plan.popular && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[11px] font-bold whitespace-nowrap">
                              <Sparkles className="w-3 h-3" />
                              Most Popular
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-400 leading-relaxed min-h-[40px]">
                          {plan.tagline}
                        </p>
                      </div>

                      <div className="pb-4 border-b border-[#233043] space-y-1">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-3xl font-bold font-mono tabular-nums text-slate-100">
                            ${pricing.monthlyDisplay.toLocaleString('en-AU', {
                              minimumFractionDigits: billingInterval === 'annual' ? 2 : 0,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                          <span className="text-xs text-slate-400 font-medium">
                            AUD / mo
                          </span>
                        </div>
                        <p className="text-xs text-slate-400">{PRICING_SUBTITLE}</p>
                        {billingInterval === 'annual' && (
                          <p className="text-xs text-green-400 font-medium">
                            Billed {formatAUD(pricing.billedTotal)} AUD/yr · Saves{' '}
                            {formatAUD(pricing.annualSavings)}/yr
                          </p>
                        )}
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
                          className={`block text-center w-full px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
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
                          onClick={handleStartTrialFromPricing}
                          className={`w-full px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                            plan.popular
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              : 'bg-green-600 hover:bg-green-500 text-white'
                          }`}
                        >
                          Start 7-Day Free Trial
                        </button>
                      )}
                      <p className="text-xs text-slate-500 text-center">
                        Stripe Checkout or 0% Fee Australian PayID
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <HomeownerPortalModal
        open={portalOpen}
        onClose={() => setPortalOpen(false)}
      />
    </div>
  );
}
