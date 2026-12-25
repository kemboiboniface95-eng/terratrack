import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Database, Loader2, Menu, Plus } from 'lucide-react';
import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import type {
  AsbestosStatus,
  BillingInterval,
  ComplianceRecord,
  CrewId,
  DispatchJob,
  DumpTicket,
  EquipmentId,
  JSASignOff,
  JobLead,
  JobStatus,
  LeadQuotePrefill,
  NavTab,
  OrganizationProfile,
  PayIdPayment,
  PlanId,
  SavedQuote,
  TicketStatus,
  WasteMaterial,
} from './types';
import {
  PAYID_CONFIG,
  PRICING_SUBTITLE,
  SUPER_ADMIN_EMAIL,
  TRIAL_DAYS,
} from './data/billing';
import {
  CREWS,
  EQUIPMENT,
  createInitialCompliance,
  createInitialDemoLeads,
  createInitialJobs,
  createInitialQuotes,
  createInitialTickets,
} from './data/seed';
import {
  buildDefaultChecklist,
  formatDateHeading,
  getTodayStr,
} from './utils/schedule';
import { validateStrongPassword } from './utils/password';
import { auth, googleProvider } from './firebase';
import {
  activateOrganizationPlan,
  approvePayIdPayment,
  createOrganizationProfile,
  deleteDumpTicketDoc,
  deleteJobDoc,
  deleteQuoteDoc,
  fetchOrganizationProfile,
  loadSampleOrganizationData,
  markJobLeadQuoted,
  rejectPayIdPayment,
  resetOrganizationToTrial,
  saveDumpTicketDoc,
  saveJobDoc,
  saveQuoteDoc,
  submitPayIdTransfer,
  subscribeAllOrganizations,
  subscribeAllPayIdPayments,
  subscribeJobLeads,
  subscribeMyPayIdPayments,
  subscribeOrganizationData,
  subscribeOrganizationProfile,
  updateDumpTicketStatusDoc,
  updateJobChecklist,
  updateJobFields,
  updateJobJSASignOff,
  updateJobPhotos,
  updateQuoteStatusDoc,
  uploadJobProgressPhoto,
  verifyComplianceDoc,
} from './services/terraStore';
import {
  AuthScreen,
  type OnboardingPayload,
  type SignUpPayload,
} from './components/AuthScreen';
import { PublicLandingPage } from './components/PublicLandingPage';
import { Sidebar } from './components/Sidebar';
import { DispatchBoard } from './components/DispatchBoard';
import { AerialQuoting } from './components/AerialQuoting';
import { JobLeads } from './components/JobLeads';
import { FieldCrewApp } from './components/FieldCrewApp';
import { DumpTickets } from './components/DumpTickets';
import { BillingPlans } from './components/BillingPlans';
import { SuperAdminPanel } from './components/SuperAdminPanel';
import { JobModal, type JobModalDraft } from './components/JobModal';
import { Toast, type ToastMessage } from './components/Toast';

const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_SECONDS = 30;
const RESEND_COOLDOWN_SECONDS = 60;
const PENDING_ORG_STORAGE_PREFIX = 'terratrack_pending_org_';

function formatAuthError(
  err: unknown,
  context: 'signin' | 'signup' | 'reset' | 'general' = 'general'
): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
  if (context === 'signin') {
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found' ||
      code === 'auth/invalid-email' ||
      code === 'auth/user-disabled'
    ) {
      return 'Invalid email or password.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many failed attempts. Please wait a moment before trying again.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password sign-in is not yet enabled in Firebase Console.';
    }
    return 'Invalid email or password.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Unable to create account with those details. If you already have an account, try logging in or resetting your password.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 12 characters and include uppercase, lowercase, a number, and a special character.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
    return 'This password reset link is invalid or has expired. Please request a new one.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). You can use Google Sign-In or Continue with Demo Workspace meanwhile.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many requests. Please wait a moment and try again.';
  }
  if (context === 'reset') {
    return 'Unable to update your password right now. Please request a new reset link.';
  }
  return 'Authentication failed. Please try again.';
}

const TAB_META: Record<NavTab, { title: string; subtitle: string }> = {
  dispatch: {
    title: 'Dispatch Board',
    subtitle: 'Daily crew & heavy equipment timeline with live conflict alerts',
  },
  quoting: {
    title: 'Aerial Quoting',
    subtitle: 'Measure site footprints on satellite imagery and calculate AUD quotes',
  },
  leads: {
    title: 'Job Leads',
    subtitle: 'Local homeowner & builder job requests ready to measure and quote',
  },
  field: {
    title: 'Field Crew App',
    subtitle: 'Mobile job run sheet, mandatory JSA signature & dump ticket logger',
  },
  compliance: {
    title: 'Dump Tickets & Compliance',
    subtitle: 'Weighbridge tonnage tracking, receipt photos, and safety sign-offs',
  },
  billing: {
    title: 'Billing & Plans',
    subtitle: PRICING_SUBTITLE,
  },
  admin: {
    title: 'Super Admin',
    subtitle: 'Verify PayID transfers and activate contractor subscriptions',
  },
};

export default function App() {
  const todayStr = useMemo(() => getTodayStr(), []);
  const [activeTab, setActiveTab] = useState<NavTab>('dispatch');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [selectedFieldCrewId, setSelectedFieldCrewId] = useState<CrewId>('crew-a');

  // Firebase Auth & Tenant State
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [orgProfile, setOrgProfile] = useState<OrganizationProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authActionLoading, setAuthActionLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [failedLoginAttempts, setFailedLoginAttempts] = useState(0);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resetOobCode, setResetOobCode] = useState<string | null>(null);
  const [showAuthScreen, setShowAuthScreen] = useState(false);
  const [authInitialTab, setAuthInitialTab] = useState<'signin' | 'signup'>('signin');
  const [seedingSample, setSeedingSample] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const pendingSignUpRef = useRef(false);

  // Live Firestore-backed (or Demo Workspace) organization data
  const [jobs, setJobs] = useState<DispatchJob[]>([]);
  const [quotes, setQuotes] = useState<SavedQuote[]>([]);
  const [tickets, setTickets] = useState<DumpTicket[]>([]);
  const [compliance, setCompliance] = useState<ComplianceRecord[]>([]);

  // Public homeowner job leads (loaded for registered contractors or Demo Workspace)
  const [leads, setLeads] = useState<JobLead[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);
  const [leadPrefill, setLeadPrefill] = useState<LeadQuotePrefill | null>(null);

  // PayID submissions & Super Admin verification queue
  const [myPayments, setMyPayments] = useState<PayIdPayment[]>([]);
  const [allPayments, setAllPayments] = useState<PayIdPayment[]>([]);
  const [allOrganizations, setAllOrganizations] = useState<OrganizationProfile[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  // Job Modal State
  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [jobModalMode, setJobModalMode] = useState<'create' | 'edit'>('create');
  const [jobModalDraft, setJobModalDraft] = useState<JobModalDraft>({
    title: '',
    clientName: '',
    address: '',
    category: 'tree',
    date: todayStr,
    startMinutes: 8 * 60,
    endMinutes: 10 * 60,
    crewId: 'crew-a',
    equipmentId: 'eq-vermeer',
    status: 'scheduled',
    estimatedTons: 4,
    quoteValue: 3200,
    notes: '',
  });

  // Quick-log dump ticket handoff from Field Crew App
  const [ticketPrefill, setTicketPrefill] = useState<{
    jobId: string;
    jobTitle: string;
    material: WasteMaterial;
    estimatedTons: number;
  } | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const showToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'success') => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), text, tone });
      toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
    },
    []
  );

  // Handle return status from Stripe Checkout
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const billingStatus = params.get('billing');
    const sessionId = params.get('session_id');
    if (billingStatus === 'success' || billingStatus === 'cancelled') {
      setActiveTab('billing');
      if (billingStatus === 'success') {
        if (sessionId && /^cs_[a-zA-Z0-9_]{8,128}$/.test(sessionId)) {
          fetch('/api/billing/verify-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId }),
          })
            .then((res) => res.json())
            .then((data: { verified?: boolean; planId?: string | null }) => {
              if (data.verified) {
                showToast(
                  `Stripe payment verified${data.planId ? ` for ${data.planId.replace('_', ' ')}` : ''}. Automatic Firestore sync activates once webhook access is configured.`
                );
              } else {
                showToast(
                  'Stripe Checkout completed — waiting for final payment confirmation.',
                  'warning'
                );
              }
            })
            .catch(() => {
              showToast('Stripe Checkout completed. Confirmation is pending.');
            });
        } else {
          showToast('Stripe Checkout completed. Your subscription confirmation will update shortly.');
        }
      } else {
        showToast('Stripe Checkout cancelled — your 7-day free trial remains active.', 'warning');
      }
      params.delete('billing');
      params.delete('session_id');
      params.delete('plan');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [showToast]);

  // Detect Firebase password reset email link (?mode=resetPassword&oobCode=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get('mode');
    const oobCode = params.get('oobCode');
    if (modeParam === 'resetPassword' && oobCode) {
      setResetOobCode(oobCode);
      setAuthError(null);
      setAuthNotice(null);
      params.delete('mode');
      params.delete('oobCode');
      params.delete('apiKey');
      params.delete('lang');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  // Countdown timers for failed login lockout and verification resend cooldown
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = window.setTimeout(() => setLockoutSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [lockoutSeconds]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const clearAllSessionState = useCallback(
    (preserveDemo = false) => {
      setOrgProfile((prev) => (preserveDemo && prev?.isDemo ? prev : null));
      setJobs([]);
      setQuotes([]);
      setTickets([]);
      setCompliance([]);
      setLeads([]);
      setMyPayments([]);
      setAllPayments([]);
      setAllOrganizations([]);
      setLeadsLoading(false);
      setLeadsError(null);
      setLeadPrefill(null);
      setTicketPrefill(null);
      setAdminLoading(false);
      setAdminError(null);
      setJobModalOpen(false);
      setMobileMenuOpen(false);
      setActiveTab('dispatch');
      setSelectedDate(todayStr);
      try {
        Object.keys(sessionStorage)
          .filter((k) => k.startsWith(PENDING_ORG_STORAGE_PREFIX))
          .forEach((k) => sessionStorage.removeItem(k));
        localStorage.removeItem('terratrack_cache');
      } catch {
        // Ignore storage access errors in restricted environments
      }
    },
    [todayStr]
  );

  // Subscribe to Firebase Auth readiness
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError(null);
      if (!nextUser) {
        clearAllSessionState(true);
        setProfileLoading(false);
        setAuthReady(true);
        return;
      }

      // Skip race while Email/Password signup sends verification email
      if (pendingSignUpRef.current) {
        setAuthReady(true);
        return;
      }

      // Block ALL unverified accounts from reading or writing Firestore
      if (!nextUser.emailVerified) {
        setOrgProfile(null);
        setJobs([]);
        setQuotes([]);
        setTickets([]);
        setCompliance([]);
        setLeads([]);
        setMyPayments([]);
        setAllPayments([]);
        setAllOrganizations([]);
        setProfileLoading(false);
        setAuthReady(true);
        return;
      }

      // Skip race while Email/Password signup writes the initial org document
      if (pendingSignUpRef.current) {
        setAuthReady(true);
        return;
      }

      setProfileLoading(true);
      try {
        const profile = await fetchOrganizationProfile(nextUser.uid);
        setOrgProfile(profile);
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        setProfileLoading(false);
        setAuthReady(true);
      }
    });
    return () => unsubscribe();
  }, []);

  // Subscribe to organization-scoped Firestore collections ONLY when authenticated & non-demo
  const orgId = orgProfile?.orgId ?? null;
  const isDemo = Boolean(orgProfile?.isDemo);
  const isVerifiedUser = Boolean(user && user.emailVerified);
  useEffect(() => {
    if (!authReady || !isVerifiedUser || !orgId || isDemo) return;
    try {
      const unsubscribe = subscribeOrganizationData(orgId, {
        onJobs: setJobs,
        onQuotes: setQuotes,
        onTickets: setTickets,
        onCompliance: setCompliance,
      });
      return () => unsubscribe();
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
      return undefined;
    }
  }, [authReady, isVerifiedUser, orgId, isDemo]);

  // Live organization profile & PayID payment status sync
  const isSuperAdmin = Boolean(
    !isDemo &&
      isVerifiedUser &&
      user?.email?.toLowerCase() === SUPER_ADMIN_EMAIL
  );

  useEffect(() => {
    if (!authReady || !isVerifiedUser || !orgId || isDemo) return;
    const unsubProfile = subscribeOrganizationProfile(orgId, (updated) => {
      setOrgProfile(updated);
    });
    const unsubPayments = subscribeMyPayIdPayments(orgId, setMyPayments);
    return () => {
      unsubProfile();
      unsubPayments();
    };
  }, [authReady, isVerifiedUser, orgId, isDemo]);

  // Super Admin subscriptions (only for verified kemboiboniface95@gmail.com)
  useEffect(() => {
    if (!authReady || !isSuperAdmin) return;
    setAdminLoading(true);
    setAdminError(null);
    const unsubPayments = subscribeAllPayIdPayments(
      (items) => {
        setAllPayments(items);
        setAdminLoading(false);
      },
      (err) => {
        console.warn('Super Admin payid_payments read error:', err);
        setAdminError(
          'Unable to load PayID verification queue. Ensure Firestore rules are deployed.'
        );
        setAdminLoading(false);
      }
    );
    const unsubOrgs = subscribeAllOrganizations(
      (items) => {
        setAllOrganizations(items);
      },
      (err) => {
        console.warn('Super Admin organizations read error:', err);
      }
    );
    return () => {
      unsubPayments();
      unsubOrgs();
    };
  }, [authReady, isSuperAdmin]);

  // Subscribe to public homeowner job_leads ONLY when verified & registered org profile
  useEffect(() => {
    if (!authReady || !isVerifiedUser || !orgId || isDemo) return;
    setLeadsLoading(true);
    setLeadsError(null);
    const unsubscribe = subscribeJobLeads(
      (nextLeads) => {
        setLeads(nextLeads);
        setLeadsLoading(false);
      },
      (err) => {
        console.warn('Could not load job_leads:', err);
        setLeadsError(
          'Unable to load homeowner job leads right now. Ensure the latest Firestore rules are deployed.'
        );
        setLeadsLoading(false);
      }
    );
    return () => unsubscribe();
  }, [authReady, isVerifiedUser, orgId, isDemo]);

  const handleEmailSignIn = async (email: string, password: string) => {
    if (lockoutSeconds > 0) return;
    setAuthActionLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      setFailedLoginAttempts(0);
      setLockoutSeconds(0);
      if (!cred.user.emailVerified) {
        setAuthNotice('Please verify your email address before accessing your workspace.');
      }
    } catch (err) {
      const nextAttempts = failedLoginAttempts + 1;
      setFailedLoginAttempts(nextAttempts);
      if (nextAttempts >= MAX_LOGIN_ATTEMPTS) {
        setLockoutSeconds(LOGIN_LOCKOUT_SECONDS);
        setFailedLoginAttempts(0);
      }
      setAuthError(formatAuthError(err, 'signin'));
    } finally {
      setAuthActionLoading(false);
    }
  };

  const handleEmailSignUp = async (payload: SignUpPayload) => {
    const check = validateStrongPassword(payload.password);
    if (!check.isValid) {
      setAuthError(check.errorMessage || 'Please choose a stronger password.');
      return;
    }
    setAuthActionLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    pendingSignUpRef.current = true;
    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        payload.email,
        payload.password
      );
      await updateProfile(cred.user, {
        displayName: payload.companyName,
      }).catch(() => {});

      // Save non-sensitive onboarding details only (never password) until email is verified
      try {
        sessionStorage.setItem(
          `${PENDING_ORG_STORAGE_PREFIX}${cred.user.uid}`,
          JSON.stringify({
            companyName: payload.companyName,
            abn: payload.abn,
            primaryTrade: payload.primaryTrade,
          })
        );
      } catch {
        // Ignore storage error; onboarding screen collects details after verification
      }

      await sendEmailVerification(cred.user);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setOrgProfile(null);
      setUser(cred.user);
      setAuthNotice(
        'Verification email sent. Click the link in your inbox, then tap "I\'ve Verified My Email" below.'
      );
    } catch (err) {
      setAuthError(formatAuthError(err, 'signup'));
    } finally {
      pendingSignUpRef.current = false;
      setAuthActionLoading(false);
      setProfileLoading(false);
    }
  };

  const handleRequestPasswordReset = async (email: string) => {
    setAuthActionLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendPasswordResetEmail(auth, email);
    } catch {
      // Intentionally swallow user-not-found / enumeration details
    } finally {
      setAuthNotice(
        'If an account exists for that email, a password reset link has been sent.'
      );
      setAuthActionLoading(false);
    }
  };

  const handleConfirmPasswordReset = async (newPassword: string) => {
    if (!resetOobCode) return;
    const check = validateStrongPassword(newPassword);
    if (!check.isValid) {
      setAuthError(check.errorMessage || 'Please choose a stronger password.');
      return;
    }
    setAuthActionLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await confirmPasswordReset(auth, resetOobCode, newPassword);
      setResetOobCode(null);
      setAuthNotice('Password updated. You can now log in with your new strong password.');
      showToast('Password updated successfully.');
    } catch (err) {
      setAuthError(formatAuthError(err, 'reset'));
    } finally {
      setAuthActionLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!user || resendCooldown > 0) return;
    setAuthActionLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendEmailVerification(user);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setAuthNotice('A new verification link has been sent to your email.');
    } catch (err) {
      setAuthError(formatAuthError(err, 'general'));
    } finally {
      setAuthActionLoading(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!auth.currentUser) return;
    setAuthActionLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const refreshed = auth.currentUser;
      if (!refreshed.emailVerified) {
        setAuthError(
          'Your email is not verified yet. Please click the verification link in your inbox and try again.'
        );
        return;
      }

      setUser(refreshed);
      const existingProfile = await fetchOrganizationProfile(refreshed.uid);
      if (existingProfile) {
        setOrgProfile(existingProfile);
        return;
      }

      const pendingKey = `${PENDING_ORG_STORAGE_PREFIX}${refreshed.uid}`;
      let pendingData: OnboardingPayload | null = null;
      try {
        const raw = sessionStorage.getItem(pendingKey);
        if (raw) {
          pendingData = JSON.parse(raw) as OnboardingPayload;
          sessionStorage.removeItem(pendingKey);
        }
      } catch {
        pendingData = null;
      }

      if (pendingData?.companyName) {
        const profile = await createOrganizationProfile({
          uid: refreshed.uid,
          email: refreshed.email ?? '',
          companyName: pendingData.companyName,
          abn: pendingData.abn,
          primaryTrade: pendingData.primaryTrade,
        });
        setOrgProfile(profile);
        showToast(
          `Email verified! Workspace created for ${profile.companyName} (7-day free trial).`
        );
      } else {
        setOrgProfile(null);
        showToast('Email verified! Complete your company setup below.');
      }
    } catch (err) {
      setAuthError(formatAuthError(err, 'general'));
    } finally {
      setAuthActionLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthActionLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setFailedLoginAttempts(0);
      setLockoutSeconds(0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(formatAuthError(err, 'general'));
      }
    } finally {
      setAuthActionLoading(false);
    }
  };

  const handleEnterDemo = () => {
    setAuthError(null);
    const trialDate = new Date();
    trialDate.setDate(trialDate.getDate() + TRIAL_DAYS);
    const y = trialDate.getFullYear();
    const m = String(trialDate.getMonth() + 1).padStart(2, '0');
    const d = String(trialDate.getDate()).padStart(2, '0');
    setJobs(createInitialJobs());
    setQuotes(createInitialQuotes());
    setTickets(createInitialTickets());
    setCompliance(createInitialCompliance());
    setLeads(createInitialDemoLeads());
    setLeadsLoading(false);
    setLeadsError(null);
    setOrgProfile({
      orgId: 'demo-workspace',
      ownerUid: 'demo-workspace',
      companyName: 'Ridgeway Civil (Demo)',
      abn: '51 824 753 556',
      email: 'demo@terratrack.local',
      primaryTrade: 'multi_trade',
      planStatus: 'trial',
      trialEndsAt: `${y}-${m}-${d}`,
      seededDemo: true,
      isDemo: true,
    });
    setActiveTab('dispatch');
    showToast('Entered Demo Workspace — changes stay local until you sign up.');
  };

  const handleCreateOrganization = async (payload: OnboardingPayload) => {
    if (!user) return;
    setAuthActionLoading(true);
    setAuthError(null);
    try {
      const profile = await createOrganizationProfile({
        uid: user.uid,
        email: user.email ?? '',
        companyName: payload.companyName,
        abn: payload.abn,
        primaryTrade: payload.primaryTrade,
      });
      setOrgProfile(profile);
      showToast(`Created workspace for ${profile.companyName} (7-day free trial).`);
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setAuthActionLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (isDemo) {
      clearAllSessionState(false);
      setShowAuthScreen(false);
      setAuthError(null);
      setAuthNotice(null);
      showToast('Exited Demo Workspace.', 'warning');
      return;
    }
    try {
      await signOut(auth);
      clearAllSessionState(false);
      setShowAuthScreen(false);
      setAuthError(null);
      setAuthNotice(null);
      showToast('Logged out of TerraTrack. Local session data cleared.', 'warning');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Logout failed.', 'error');
    }
  };

  const handleLoadSampleData = async () => {
    if (!orgId || seedingSample || isDemo) return;
    setSeedingSample(true);
    try {
      await loadSampleOrganizationData(orgId);
      setOrgProfile((prev) => (prev ? { ...prev, seededDemo: true } : prev));
      showToast('Loaded sample jobs, quote, dump tickets, and compliance records.');
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSeedingSample(false);
    }
  };

  const openNewJobModal = useCallback(
    (prefill?: {
      date?: string;
      startMinutes?: number;
      endMinutes?: number;
      crewId?: CrewId;
      equipmentId?: EquipmentId;
      title?: string;
      clientName?: string;
      address?: string;
      category?: DispatchJob['category'];
      estimatedTons?: number;
      quoteValue?: number;
      notes?: string;
      sourceQuoteId?: string;
    }) => {
      setJobModalMode('create');
      setJobModalDraft({
        title: prefill?.title ?? '',
        clientName: prefill?.clientName ?? '',
        address: prefill?.address ?? '',
        category: prefill?.category ?? 'tree',
        date: prefill?.date ?? selectedDate,
        startMinutes: prefill?.startMinutes ?? 8 * 60,
        endMinutes: prefill?.endMinutes ?? 10 * 60 + 30,
        crewId: prefill?.crewId ?? 'crew-a',
        equipmentId: prefill?.equipmentId ?? 'eq-vermeer',
        status: 'scheduled',
        estimatedTons: prefill?.estimatedTons ?? 4,
        quoteValue: prefill?.quoteValue ?? 3500,
        notes: prefill?.notes ?? '',
        sourceQuoteId: prefill?.sourceQuoteId,
        asbestosStatus: (prefill?.category ?? 'tree') === 'demolition' ? 'clear' : undefined,
        asbestosRegisterUploaded:
          (prefill?.category ?? 'tree') === 'demolition' ? false : undefined,
      });
      setJobModalOpen(true);
    },
    [selectedDate]
  );

  const openEditJobModal = useCallback((job: DispatchJob) => {
    setJobModalMode('edit');
    setJobModalDraft({
      id: job.id,
      title: job.title,
      clientName: job.clientName,
      address: job.address,
      category: job.category,
      date: job.date,
      startMinutes: job.startMinutes,
      endMinutes: job.endMinutes,
      crewId: job.crewId,
      equipmentId: job.equipmentId,
      status: job.status,
      estimatedTons: job.estimatedTons,
      quoteValue: job.quoteValue,
      notes: job.notes,
      sourceQuoteId: job.sourceQuoteId,
      asbestosStatus: job.asbestosStatus,
      asbestosRegisterUploaded: job.asbestosRegisterUploaded,
      asbestosRegisterName: job.asbestosRegisterName,
      safeWorkNotificationNumber: job.safeWorkNotificationNumber,
    });
    setJobModalOpen(true);
  }, []);

  const handleSaveJob = async (draft: JobModalDraft) => {
    if (!orgId) return;
    if (jobModalMode === 'create') {
      const nextNum = 2408 + jobs.length;
      const newJob: DispatchJob = {
        id: `job-${Date.now()}`,
        jobCode: `TT-${nextNum}`,
        title: draft.title,
        clientName: draft.clientName,
        address: draft.address,
        category: draft.category,
        date: draft.date,
        startMinutes: draft.startMinutes,
        endMinutes: draft.endMinutes,
        crewId: draft.crewId,
        equipmentId: draft.equipmentId,
        status: draft.status,
        estimatedTons: draft.estimatedTons,
        quoteValue: draft.quoteValue,
        notes: draft.notes,
        sourceQuoteId: draft.sourceQuoteId,
        asbestosStatus:
          draft.category === 'demolition' ? draft.asbestosStatus ?? 'clear' : undefined,
        asbestosRegisterUploaded:
          draft.category === 'demolition'
            ? Boolean(draft.asbestosRegisterUploaded)
            : undefined,
        asbestosRegisterName:
          draft.category === 'demolition' ? draft.asbestosRegisterName : undefined,
        safeWorkNotificationNumber:
          draft.category === 'demolition' ? draft.safeWorkNotificationNumber : undefined,
        checklist: buildDefaultChecklist(draft.category),
        fieldNotes: [],
        photos: [],
        loggedSeconds: 0,
      };
      setJobModalOpen(false);
      setSelectedDate(draft.date);
      setActiveTab('dispatch');
      if (isDemo) {
        setJobs((prev) => [...prev, newJob]);
        showToast(`Scheduled "${newJob.title}" (${newJob.jobCode}).`);
        return;
      }
      try {
        await saveJobDoc(orgId, newJob);
        showToast(`Scheduled "${newJob.title}" (${newJob.jobCode}).`);
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      }
    } else if (draft.id) {
      setJobModalOpen(false);
      setSelectedDate(draft.date);
      const updates = {
        title: draft.title,
        clientName: draft.clientName,
        address: draft.address,
        category: draft.category,
        date: draft.date,
        startMinutes: draft.startMinutes,
        endMinutes: draft.endMinutes,
        crewId: draft.crewId,
        equipmentId: draft.equipmentId,
        status: draft.status,
        estimatedTons: draft.estimatedTons,
        quoteValue: draft.quoteValue,
        notes: draft.notes,
        ...(draft.category === 'demolition'
          ? {
              asbestosStatus: draft.asbestosStatus ?? 'clear',
              asbestosRegisterUploaded: Boolean(draft.asbestosRegisterUploaded),
              asbestosRegisterName: draft.asbestosRegisterName,
              safeWorkNotificationNumber: draft.safeWorkNotificationNumber,
            }
          : {}),
      };
      if (isDemo) {
        setJobs((prev) =>
          prev.map((j) => (j.id === draft.id ? { ...j, ...updates } : j))
        );
        showToast(`Updated "${draft.title}".`);
        return;
      }
      try {
        await updateJobFields(orgId, draft.id, updates);
        showToast(`Updated "${draft.title}".`);
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  };

  const handleDeleteJob = async (jobId: string) => {
    if (!orgId) return;
    const target = jobs.find((j) => j.id === jobId);
    setJobModalOpen(false);
    if (isDemo) {
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
      showToast(
        target ? `Removed "${target.title}" from schedule.` : 'Job removed.',
        'warning'
      );
      return;
    }
    try {
      await deleteJobDoc(orgId, jobId);
      showToast(
        target ? `Removed "${target.title}" from schedule.` : 'Job removed.',
        'warning'
      );
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  // Field Crew handlers
  const handleUpdateJobStatus = async (jobId: string, status: JobStatus) => {
    if (!orgId) return;
    if (isDemo) {
      setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, status } : j)));
      showToast(`Job status updated to ${status.replace('_', ' ')}.`);
      return;
    }
    try {
      await updateJobFields(orgId, jobId, { status });
      showToast(`Job status updated to ${status.replace('_', ' ')}.`);
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleToggleChecklist = async (jobId: string, itemId: string) => {
    if (!orgId) return;
    const target = jobs.find((j) => j.id === jobId);
    if (!target) return;

    const mandatoryIds = ['jsa-power', 'jsa-zone', 'jsa-ppe', 'jsa-dbyd'];
    const normalized = mandatoryIds.every((id) =>
      target.checklist.some((item) => item.id === id)
    )
      ? target.checklist
      : buildDefaultChecklist(target.category);

    const nextChecklist = normalized.map((item) =>
      item.id === itemId ? { ...item, checked: !item.checked } : item
    );

    if (isDemo) {
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, checklist: nextChecklist } : j))
      );
      return;
    }
    try {
      await updateJobChecklist(orgId, jobId, nextChecklist);
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleSignJSA = async (jobId: string, signOff: JSASignOff) => {
    if (!orgId) return;
    if (isDemo) {
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, jsaSignOff: signOff } : j))
      );
      showToast(`JSA signed by ${signOff.signedBy}.`);
      return;
    }
    try {
      await updateJobJSASignOff(orgId, jobId, signOff);
      showToast(`JSA signed & saved by ${signOff.signedBy}.`);
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleClearJSA = async (jobId: string) => {
    if (!orgId) return;
    if (isDemo) {
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, jsaSignOff: undefined } : j))
      );
      showToast('JSA unlocked for re-signing.', 'warning');
      return;
    }
    try {
      await updateJobJSASignOff(orgId, jobId, null);
      showToast('JSA unlocked for re-signing.', 'warning');
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleAddJobPhotos = async (
    jobId: string,
    payloads: { dataUrl: string; caption: string; author: string }[]
  ) => {
    if (!orgId || payloads.length === 0) return;
    const target = jobs.find((j) => j.id === jobId);
    if (!target) return;
    const existingPhotos = target.photos ?? [];
    const remaining = 12 - existingPhotos.length;
    if (remaining <= 0) {
      showToast('Maximum 12 progress photos per job.', 'warning');
      return;
    }

    const batch = payloads.slice(0, remaining);
    const now = Date.now();
    const timestamp = new Date(now).toISOString();

    if (isDemo) {
      const added = batch.map((p, i) => ({
        id: `ph-${now + i}-${Math.random().toString(36).slice(2, 6)}`,
        url: p.dataUrl,
        caption: p.caption,
        timestamp,
        author: p.author,
      }));
      const nextPhotos = [...existingPhotos, ...added];
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, photos: nextPhotos } : j))
      );
      showToast(
        added.length === 1
          ? `Progress photo "${added[0].caption}" attached to daily report.`
          : `${added.length} progress photos attached to daily report.`
      );
      return;
    }

    try {
      const uploadedItems = await Promise.all(
        batch.map((p) => uploadJobProgressPhoto(orgId, jobId, p.dataUrl))
      );
      const added = uploadedItems
        .map((u, i) => ({
          id: `ph-${now + i}-${Math.random().toString(36).slice(2, 6)}`,
          url: u.url,
          caption: batch[i].caption,
          timestamp,
          author: batch[i].author,
          usedStorage: u.usedStorage,
        }))
        .filter((item) => item.url.length > 0);

      if (added.length === 0) {
        showToast(
          'Could not compress photo small enough for inline fallback. Enable Firebase Storage to attach full-size photos.',
          'warning'
        );
        return;
      }

      const usedFallback = added.some((item) => !item.usedStorage);
      const nextPhotos = [
        ...existingPhotos,
        ...added.map(({ usedStorage: _unused, ...rest }) => rest),
      ];
      await updateJobPhotos(orgId, jobId, nextPhotos);
      showToast(
        usedFallback
          ? `${added.length} photo${added.length === 1 ? '' : 's'} saved inline (compact copy).`
          : `${added.length} progress photo${added.length === 1 ? '' : 's'} saved to cloud.`,
        usedFallback ? 'warning' : 'success'
      );
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleDeleteJobPhoto = async (jobId: string, photoId: string) => {
    if (!orgId) return;
    const target = jobs.find((j) => j.id === jobId);
    if (!target) return;
    const nextPhotos = (target.photos ?? []).filter((p) => p.id !== photoId);

    if (isDemo) {
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, photos: nextPhotos } : j))
      );
      showToast('Site photo removed from daily report.');
      return;
    }

    try {
      await updateJobPhotos(orgId, jobId, nextPhotos);
      showToast('Site photo removed from daily report.');
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleTicketCreate = async (ticket: DumpTicket, fromField: boolean) => {
    if (!orgId) return;
    if (isDemo) {
      setTickets((prev) => [ticket, ...prev]);
      showToast(
        fromField
          ? `Dump ticket ${ticket.ticketNumber} (${ticket.netTons.toFixed(2)} t) logged.`
          : `Logged weighbridge ticket ${ticket.ticketNumber}.`
      );
      return;
    }
    try {
      const result = await saveDumpTicketDoc(orgId, ticket);
      if (result.hadPhoto && !result.usedStorage) {
        showToast(
          `Dump ticket ${ticket.ticketNumber} saved (receipt stored inline; enable Firebase Storage rules for bucket upload).`,
          'warning'
        );
      } else {
        showToast(
          fromField
            ? `Dump ticket ${ticket.ticketNumber} (${ticket.netTons.toFixed(2)} t) saved to cloud.`
            : `Logged weighbridge ticket ${ticket.ticketNumber}.`
        );
      }
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const approvedQuoteIds = useMemo(
    () => new Set(quotes.filter((q) => q.status === 'approved').map((q) => q.id)),
    [quotes]
  );

  const handleUpdateAsbestosCompliance = async (
    jobId: string,
    payload: {
      asbestosStatus: AsbestosStatus;
      asbestosRegisterUploaded: boolean;
      asbestosRegisterName?: string;
      safeWorkNotificationNumber?: string;
    }
  ) => {
    if (!orgId) return;
    if (isDemo) {
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, ...payload } : j))
      );
      showToast('Asbestos compliance updated.');
      return;
    }
    try {
      await updateJobFields(orgId, jobId, payload);
      showToast('Asbestos compliance saved.');
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const sidebarStats = useMemo(() => {
    const todayJobs = jobs.filter((j) => j.date === todayStr).length;
    const flaggedTickets = tickets.filter(
      (t) => t.status === 'flagged' || t.status === 'pending_manifest'
    ).length;
    const flaggedDocs = compliance.filter(
      (c) => c.status === 'expired' || c.status === 'expiring_soon'
    ).length;
    const openLeads = leads.filter((l) => l.status === 'open').length;
    const pendingPayments = allPayments.filter(
      (p) => p.status === 'pending_verification'
    ).length;
    return {
      todayJobs,
      savedQuotes: quotes.length,
      flaggedCompliance: flaggedTickets + flaggedDocs,
      openLeads,
      pendingPayments,
    };
  }, [jobs, quotes, tickets, compliance, leads, allPayments, todayStr]);

  const handleSubmitPayIdTransfer = useCallback(
    async (payload: {
      planId: PlanId;
      planName: string;
      interval: BillingInterval;
      amountAud: number;
      reference: string;
    }) => {
      if (!orgProfile) return;
      if (isDemo) {
        const today = getTodayStr();
        const demoPayment: PayIdPayment = {
          id: `payid-demo-${Date.now()}`,
          orgId: orgProfile.orgId,
          ownerUid: orgProfile.ownerUid,
          companyName: orgProfile.companyName,
          abn: orgProfile.abn,
          companyEmail: orgProfile.email,
          planId: payload.planId,
          planName: payload.planName,
          interval: payload.interval,
          amountAud: payload.amountAud,
          currency: 'AUD',
          reference: payload.reference,
          payId: PAYID_CONFIG.payId,
          accountName: PAYID_CONFIG.accountName,
          status: 'pending_verification',
          submittedAtLabel: today,
          isDemo: true,
        };
        setMyPayments((prev) => [demoPayment, ...prev]);
        setOrgProfile((prev) =>
          prev
            ? {
                ...prev,
                planStatus: 'pending_verification',
                pendingPlanId: payload.planId,
                pendingInterval: payload.interval,
                pendingAmountAud: payload.amountAud,
                payidReference: payload.reference,
                paymentMethod: 'payid',
                payidSubmittedAt: today,
              }
            : prev
        );
        showToast(
          `PayID transfer ${payload.reference} marked Pending Verification (Demo Workspace).`
        );
        return;
      }

      try {
        await submitPayIdTransfer({
          orgProfile,
          ...payload,
        });
        showToast(
          `PayID transfer ${payload.reference} submitted — marked Pending Verification.`
        );
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Unable to submit PayID transfer.',
          'error'
        );
      }
    },
    [orgProfile, isDemo, showToast]
  );

  const handleApprovePayIdPayment = useCallback(
    async (payment: PayIdPayment) => {
      if (!isSuperAdmin || !user?.email) return;
      try {
        await approvePayIdPayment({
          paymentId: payment.id,
          orgId: payment.orgId,
          planId: payment.planId,
          interval: payment.interval,
          reviewerEmail: user.email,
        });
        showToast(
          `Approved ${payment.companyName} (${payment.reference}) — workspace activated.`
        );
      } catch (err) {
        setAdminError(
          err instanceof Error ? err.message : 'Failed to approve PayID transfer.'
        );
      }
    },
    [isSuperAdmin, user, showToast]
  );

  const handleRejectPayIdPayment = useCallback(
    async (payment: PayIdPayment, note: string) => {
      if (!isSuperAdmin || !user?.email) return;
      try {
        await rejectPayIdPayment({
          paymentId: payment.id,
          orgId: payment.orgId,
          reviewerEmail: user.email,
          reviewNote: note,
        });
        showToast(
          `Rejected ${payment.reference} — returned workspace to trial status.`,
          'warning'
        );
      } catch (err) {
        setAdminError(
          err instanceof Error ? err.message : 'Failed to reject PayID transfer.'
        );
      }
    },
    [isSuperAdmin, user, showToast]
  );

  const handleActivateOrgPlan = useCallback(
    async (params: {
      org: OrganizationProfile;
      planId: PlanId;
      interval: BillingInterval;
      paymentMethod: 'stripe' | 'payid';
    }) => {
      if (!isSuperAdmin) return;
      try {
        await activateOrganizationPlan({
          orgId: params.org.orgId,
          planId: params.planId,
          interval: params.interval,
          paymentMethod: params.paymentMethod,
        });
        showToast(
          `Activated ${params.org.companyName} on ${params.planId.replace('_', ' ')} (${params.interval}, ${params.paymentMethod === 'stripe' ? 'Stripe' : 'PayID'}).`
        );
      } catch (err) {
        setAdminError(
          err instanceof Error ? err.message : 'Failed to activate workspace plan.'
        );
      }
    },
    [isSuperAdmin, showToast]
  );

  const handleResetOrgToTrial = useCallback(
    async (org: OrganizationProfile) => {
      if (!isSuperAdmin) return;
      try {
        await resetOrganizationToTrial(org.orgId);
        showToast(`Returned ${org.companyName} to 7-Day Trial status.`, 'warning');
      } catch (err) {
        setAdminError(
          err instanceof Error ? err.message : 'Failed to return workspace to trial.'
        );
      }
    },
    [isSuperAdmin, showToast]
  );

  const handleConsumeLeadPrefill = useCallback(() => {
    setLeadPrefill(null);
  }, []);

  const handleQuoteLeadOnMap = useCallback(
    (lead: JobLead) => {
      setLeadPrefill({
        leadId: lead.id,
        leadCode: lead.leadCode,
        address: lead.address,
        clientName: lead.contactName,
        title: lead.title,
        category: lead.serviceType,
        notes: [
          `Lead ${lead.leadCode} (${lead.timeline.toUpperCase()}).`,
          lead.description,
          `Contact: ${lead.contactName} · ${lead.contactPhone} · ${lead.contactEmail}`,
        ].join(' '),
        nonce: Date.now(),
      });
      setActiveTab('quoting');
      showToast(`Loading ${lead.address} onto the satellite map...`);
    },
    [showToast]
  );

  const handleMarkLeadQuoted = useCallback(
    async (leadId: string) => {
      if (isDemo) {
        setLeads((prev) =>
          prev.map((l) => (l.id === leadId ? { ...l, status: 'quoted' } : l))
        );
        showToast('Lead marked as Quoted.');
        return;
      }
      try {
        await markJobLeadQuoted(leadId);
        showToast('Lead marked as Quoted.');
      } catch (err) {
        setLeadsError(
          err instanceof Error ? err.message : 'Unable to update lead status right now.'
        );
      }
    },
    [isDemo, showToast]
  );

  // Auth loading / Login / Organization onboarding gates
  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen bg-[#0b1117] text-slate-300 flex items-center justify-center gap-3 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
        Loading TerraTrack workspace...
      </div>
    );
  }

  if (resetOobCode) {
    return (
      <AuthScreen
        mode="reset_password"
        user={user}
        loading={authActionLoading}
        error={authError}
        notice={authNotice}
        onClearError={() => {
          setAuthError(null);
          setAuthNotice(null);
        }}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onGoogleSignIn={handleGoogleSignIn}
        onEnterDemo={handleEnterDemo}
        onRequestPasswordReset={handleRequestPasswordReset}
        onConfirmPasswordReset={handleConfirmPasswordReset}
        onExitResetMode={() => {
          setResetOobCode(null);
          setAuthError(null);
          setAuthNotice(null);
        }}
        onResendVerification={handleResendVerification}
        onCheckVerification={handleCheckVerification}
        onCreateOrganization={handleCreateOrganization}
        onSignOut={handleSignOut}
      />
    );
  }

  if (!user && !isDemo) {
    if (!showAuthScreen) {
      return (
        <PublicLandingPage
          onOpenAuth={(tab = 'signin') => {
            setAuthInitialTab(tab);
            setAuthError(null);
            setAuthNotice(null);
            setShowAuthScreen(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onEnterDemo={handleEnterDemo}
        />
      );
    }

    return (
      <AuthScreen
        mode="login"
        initialTab={authInitialTab}
        onBackToHome={() => {
          setShowAuthScreen(false);
          setAuthError(null);
          setAuthNotice(null);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        user={user}
        loading={authActionLoading}
        error={authError}
        notice={authNotice}
        lockoutSeconds={lockoutSeconds}
        onClearError={() => {
          setAuthError(null);
          setAuthNotice(null);
        }}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onGoogleSignIn={handleGoogleSignIn}
        onEnterDemo={handleEnterDemo}
        onRequestPasswordReset={handleRequestPasswordReset}
        onConfirmPasswordReset={handleConfirmPasswordReset}
        onExitResetMode={() => setResetOobCode(null)}
        onResendVerification={handleResendVerification}
        onCheckVerification={handleCheckVerification}
        onCreateOrganization={handleCreateOrganization}
        onSignOut={handleSignOut}
      />
    );
  }

  if (user && !user.emailVerified && !isDemo) {
    return (
      <AuthScreen
        mode="verify_email"
        user={user}
        loading={authActionLoading}
        error={authError}
        notice={authNotice}
        resendCooldown={resendCooldown}
        onClearError={() => {
          setAuthError(null);
          setAuthNotice(null);
        }}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onGoogleSignIn={handleGoogleSignIn}
        onEnterDemo={handleEnterDemo}
        onRequestPasswordReset={handleRequestPasswordReset}
        onConfirmPasswordReset={handleConfirmPasswordReset}
        onExitResetMode={() => setResetOobCode(null)}
        onResendVerification={handleResendVerification}
        onCheckVerification={handleCheckVerification}
        onCreateOrganization={handleCreateOrganization}
        onSignOut={handleSignOut}
      />
    );
  }

  if (!orgProfile) {
    return (
      <AuthScreen
        mode="onboarding"
        user={user}
        loading={authActionLoading}
        error={authError}
        notice={authNotice}
        onClearError={() => {
          setAuthError(null);
          setAuthNotice(null);
        }}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onGoogleSignIn={handleGoogleSignIn}
        onEnterDemo={handleEnterDemo}
        onRequestPasswordReset={handleRequestPasswordReset}
        onConfirmPasswordReset={handleConfirmPasswordReset}
        onExitResetMode={() => setResetOobCode(null)}
        onResendVerification={handleResendVerification}
        onCheckVerification={handleCheckVerification}
        onCreateOrganization={handleCreateOrganization}
        onSignOut={handleSignOut}
      />
    );
  }

  const currentMeta = TAB_META[activeTab];
  const isEmptyWorkspace =
    !isDemo &&
    !orgProfile.seededDemo &&
    jobs.length === 0 &&
    quotes.length === 0 &&
    tickets.length === 0 &&
    compliance.length === 0;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden flex bg-[#0b1117] text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        companyName={orgProfile.companyName}
        userEmail={orgProfile.email}
        planStatus={orgProfile.planStatus}
        isSuperAdmin={isSuperAdmin}
        onSignOut={handleSignOut}
        stats={sidebarStats}
      />

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 max-w-full overflow-x-hidden flex flex-col">
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Top Bar Contract */}
        <header className="sticky top-0 z-30 h-16 px-3 sm:px-5 lg:px-6 xl:px-8 bg-[#0f1722]/95 backdrop-blur border-b border-[#233043] flex items-center justify-between gap-3 shrink-0 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-300 hover:text-slate-100 hover:bg-[#182334] shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-slate-100 truncate whitespace-nowrap leading-tight">
                {currentMeta.title}
              </h1>
              <p className="hidden sm:block text-xs text-slate-400 truncate">
                {currentMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden xl:inline text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
              {formatDateHeading(selectedDate)}
            </span>
            <button
              type="button"
              onClick={() => openNewJobModal({ date: selectedDate })}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              New Job
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 min-w-0 p-3 sm:p-5 lg:p-6 xl:p-8 max-w-[1600px] w-full mx-auto space-y-5">
          {isEmptyWorkspace && (
            <div className="rounded-xl bg-[#0f1722] border border-[#2d3f56] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Database className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-slate-100">
                    Your workspace is ready — add a job or load sample data
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Load a starter set of tree, demolition, and landscaping records to explore
                    conflicts, JSA sign-offs, and weighbridge logs immediately.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLoadSampleData}
                disabled={seedingSample}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {seedingSample ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Loading...
                  </>
                ) : (
                  'Load Sample Data'
                )}
              </button>
            </div>
          )}

          {activeTab === 'dispatch' && (
            <DispatchBoard
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
              jobs={jobs}
              crews={CREWS}
              equipment={EQUIPMENT}
              onOpenNewJob={openNewJobModal}
              onEditJob={openEditJobModal}
              onOpenInFieldApp={(crewId) => {
                setSelectedFieldCrewId(crewId);
                setActiveTab('field');
              }}
              approvedQuoteIds={approvedQuoteIds}
              todayStr={todayStr}
            />
          )}

          {activeTab === 'quoting' && (
            <AerialQuoting
              quotes={quotes}
              companyName={orgProfile.companyName}
              leadPrefill={leadPrefill}
              onConsumeLeadPrefill={handleConsumeLeadPrefill}
              onSaveAndDispatch={async (q) => {
                if (isDemo) {
                  setQuotes((prev) => [q, ...prev]);
                  showToast(
                    `Saved quote ${q.quoteCode} (${q.areaSqM ?? 0} m²) — assign crew & time to dispatch.`
                  );
                } else {
                  try {
                    await saveQuoteDoc(orgProfile.orgId, q);
                    showToast(
                      `Saved quote ${q.quoteCode} (${q.areaSqM ?? 0} m²) — assign crew & time to dispatch.`
                    );
                  } catch (err) {
                    setFatalError(err instanceof Error ? err : new Error(String(err)));
                    return;
                  }
                }
                const defaultCrew: CrewId =
                  q.category === 'tree'
                    ? 'crew-a'
                    : q.category === 'demolition'
                    ? 'crew-b'
                    : 'crew-c';
                const defaultEquip: EquipmentId =
                  q.category === 'tree'
                    ? 'eq-vermeer'
                    : q.category === 'demolition'
                    ? 'eq-cat320'
                    : 'eq-tipper';
                openNewJobModal({
                  title: q.title,
                  clientName: q.clientName,
                  address: q.address,
                  category: q.category,
                  crewId: defaultCrew,
                  equipmentId: defaultEquip,
                  estimatedTons: q.estimatedTons,
                  quoteValue: Math.round(q.total),
                  notes: q.notes,
                  sourceQuoteId: q.id,
                  date: selectedDate,
                  startMinutes: 13 * 60,
                  endMinutes: 16 * 60,
                });
              }}
              onUpdateQuoteStatus={async (id, status) => {
                if (isDemo) {
                  setQuotes((prev) =>
                    prev.map((item) => (item.id === id ? { ...item, status } : item))
                  );
                  showToast(`Quote marked ${status}.`);
                  return;
                }
                try {
                  await updateQuoteStatusDoc(orgProfile.orgId, id, status);
                  showToast(`Quote marked ${status}.`);
                } catch (err) {
                  setFatalError(err instanceof Error ? err : new Error(String(err)));
                }
              }}
              onApproveQuote={async (quote) => {
                const exists = quotes.some((item) => item.id === quote.id);
                if (isDemo) {
                  setQuotes((prev) =>
                    exists
                      ? prev.map((item) =>
                          item.id === quote.id
                            ? { ...item, status: 'approved' }
                            : item
                        )
                      : [{ ...quote, status: 'approved' }, ...prev]
                  );
                  showToast(
                    `Quote ${quote.quoteCode} marked Approved — highlighted green on Dispatch Board.`
                  );
                  return;
                }
                try {
                  if (exists) {
                    await updateQuoteStatusDoc(orgProfile.orgId, quote.id, 'approved');
                  } else {
                    await saveQuoteDoc(orgProfile.orgId, {
                      ...quote,
                      status: 'approved',
                    });
                  }
                  showToast(
                    `Quote ${quote.quoteCode} marked Approved — highlighted green on Dispatch Board.`
                  );
                } catch (err) {
                  setFatalError(err instanceof Error ? err : new Error(String(err)));
                }
              }}
              onDeleteQuote={async (id) => {
                if (isDemo) {
                  setQuotes((prev) => prev.filter((item) => item.id !== id));
                  showToast('Quote removed.', 'warning');
                  return;
                }
                try {
                  await deleteQuoteDoc(orgProfile.orgId, id);
                  showToast('Quote removed.', 'warning');
                } catch (err) {
                  setFatalError(err instanceof Error ? err : new Error(String(err)));
                }
              }}
              onConvertToJob={(quote) => {
                const defaultCrew: CrewId =
                  quote.category === 'tree'
                    ? 'crew-a'
                    : quote.category === 'demolition'
                    ? 'crew-b'
                    : 'crew-c';
                const defaultEquip: EquipmentId =
                  quote.category === 'tree'
                    ? 'eq-vermeer'
                    : quote.category === 'demolition'
                    ? 'eq-cat320'
                    : 'eq-tipper';
                openNewJobModal({
                  title: quote.title,
                  clientName: quote.clientName,
                  address: quote.address,
                  category: quote.category,
                  crewId: defaultCrew,
                  equipmentId: defaultEquip,
                  estimatedTons: quote.estimatedTons,
                  quoteValue: Math.round(quote.total),
                  notes: quote.notes,
                  sourceQuoteId: quote.id,
                  date: selectedDate,
                  startMinutes: 13 * 60,
                  endMinutes: 16 * 60,
                });
              }}
            />
          )}

          {activeTab === 'leads' && (
            <JobLeads
              leads={leads}
              loading={leadsLoading}
              isDemo={isDemo}
              error={leadsError}
              onQuoteOnMap={handleQuoteLeadOnMap}
              onMarkQuoted={(leadId) => void handleMarkLeadQuoted(leadId)}
            />
          )}

          {activeTab === 'field' && (
            <FieldCrewApp
              selectedCrewId={selectedFieldCrewId}
              onSelectCrew={setSelectedFieldCrewId}
              jobs={jobs}
              crews={CREWS}
              equipment={EQUIPMENT}
              todayStr={todayStr}
              onUpdateJobStatus={handleUpdateJobStatus}
              onToggleChecklist={handleToggleChecklist}
              onSignJSA={handleSignJSA}
              onClearJSA={handleClearJSA}
              onUpdateAsbestosCompliance={handleUpdateAsbestosCompliance}
              onSubmitDumpTicket={(ticket) => void handleTicketCreate(ticket, true)}
              onAddJobPhotos={handleAddJobPhotos}
              onDeleteJobPhoto={handleDeleteJobPhoto}
              onOpenComplianceTab={() => setActiveTab('compliance')}
            />
          )}

          {activeTab === 'compliance' && (
            <DumpTickets
              tickets={tickets}
              compliance={compliance}
              jobs={jobs}
              crews={CREWS}
              equipment={EQUIPMENT}
              initialTicketPrefill={ticketPrefill}
              onClearPrefill={() => setTicketPrefill(null)}
              onAddTicket={(t) => void handleTicketCreate(t, false)}
              onUpdateTicketStatus={async (id, status: TicketStatus) => {
                if (isDemo) {
                  setTickets((prev) =>
                    prev.map((t) => (t.id === id ? { ...t, status } : t))
                  );
                  showToast(`Ticket status set to ${status.replace('_', ' ')}.`);
                  return;
                }
                try {
                  await updateDumpTicketStatusDoc(orgProfile.orgId, id, status);
                  showToast(`Ticket status set to ${status.replace('_', ' ')}.`);
                } catch (err) {
                  setFatalError(err instanceof Error ? err : new Error(String(err)));
                }
              }}
              onDeleteTicket={async (id) => {
                if (isDemo) {
                  setTickets((prev) => prev.filter((t) => t.id !== id));
                  showToast('Dump ticket deleted.', 'warning');
                  return;
                }
                try {
                  await deleteDumpTicketDoc(orgProfile.orgId, id);
                  showToast('Dump ticket deleted.', 'warning');
                } catch (err) {
                  setFatalError(err instanceof Error ? err : new Error(String(err)));
                }
              }}
              onVerifyCompliance={async (id) => {
                if (isDemo) {
                  setCompliance((prev) =>
                    prev.map((c) =>
                      c.id === id
                        ? { ...c, status: 'valid', lastVerified: todayStr }
                        : c
                    )
                  );
                  showToast('Compliance record marked verified.');
                  return;
                }
                try {
                  await verifyComplianceDoc(orgProfile.orgId, id, todayStr);
                  showToast('Compliance record marked verified.');
                } catch (err) {
                  setFatalError(err instanceof Error ? err : new Error(String(err)));
                }
              }}
              onOpenJobInField={(crewId) => {
                setSelectedFieldCrewId(crewId);
                setActiveTab('field');
              }}
            />
          )}

          {activeTab === 'billing' && (
            <BillingPlans
              orgProfile={orgProfile}
              myPayments={myPayments}
              onSubmitPayIdTransfer={handleSubmitPayIdTransfer}
              onToast={showToast}
            />
          )}

          {activeTab === 'admin' && isSuperAdmin && (
            <SuperAdminPanel
              payments={allPayments}
              organizations={allOrganizations}
              loading={adminLoading}
              error={adminError}
              reviewerEmail={user?.email ?? SUPER_ADMIN_EMAIL}
              onApprovePayment={handleApprovePayIdPayment}
              onRejectPayment={handleRejectPayIdPayment}
              onActivateOrgPlan={handleActivateOrgPlan}
              onResetOrgToTrial={handleResetOrgToTrial}
            />
          )}
        </main>
      </div>

      {/* Global Create / Edit Job Modal with Live Double-Booking Alert */}
      <JobModal
        open={jobModalOpen}
        mode={jobModalMode}
        initialDraft={jobModalDraft}
        existingJobs={jobs}
        crews={CREWS}
        equipment={EQUIPMENT}
        onClose={() => setJobModalOpen(false)}
        onSave={handleSaveJob}
        onDelete={handleDeleteJob}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
