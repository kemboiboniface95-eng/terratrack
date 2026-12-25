import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Hammer,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Sprout,
  Trees,
  User,
  X,
} from 'lucide-react';
import type { JobCategory, JobLead, LeadTimeline } from '../types';
import { submitJobLead } from '../services/terraStore';

interface HomeownerPortalModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitted?: (lead: JobLead) => void;
}

const SERVICE_OPTIONS: {
  id: JobCategory;
  label: string;
  subtitle: string;
  icon: typeof Trees;
}[] = [
  {
    id: 'tree',
    label: 'Tree Service',
    subtitle: 'Removals, lopping, pruning & stumps',
    icon: Trees,
  },
  {
    id: 'demolition',
    label: 'Demolition',
    subtitle: 'Sheds, slabs, strip-outs & hazmat',
    icon: Hammer,
  },
  {
    id: 'landscaping',
    label: 'Landscaping',
    subtitle: 'Grading, turf, walls & drainage',
    icon: Sprout,
  },
];

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function HomeownerPortalModal({
  open,
  onClose,
  onSubmitted,
}: HomeownerPortalModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [serviceType, setServiceType] = useState<JobCategory>('tree');
  const [address, setAddress] = useState('');
  const [timeline, setTimeline] = useState<LeadTimeline>('standard');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');

  const [stepError, setStepError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedLead, setSubmittedLead] = useState<JobLead | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const resetForm = () => {
    setStep(1);
    setServiceType('tree');
    setAddress('');
    setTimeline('standard');
    setTitle('');
    setDescription('');
    setContactName('');
    setContactPhone('');
    setContactEmail('');
    setStepError(null);
    setSubmitError(null);
    setSubmittedLead(null);
  };

  const handleClose = () => {
    if (submittedLead) resetForm();
    onClose();
  };

  const deriveSuburb = (rawAddress: string): string => {
    const parts = rawAddress
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      return parts[parts.length - 1].slice(0, 100);
    }
    return rawAddress.trim().slice(0, 100);
  };

  const handleNext = () => {
    setStepError(null);
    if (step === 1) {
      if (address.trim().length < 4) {
        setStepError('Please enter your suburb or property street address.');
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      if (description.trim().length < 10) {
        setStepError(
          'Please describe the job in at least 10 characters so contractors can quote accurately.'
        );
        return;
      }
      setStep(3);
    }
  };

  const handleSubmit = async () => {
    setStepError(null);
    setSubmitError(null);

    if (contactName.trim().length < 2) {
      setStepError('Please enter your name or company.');
      return;
    }
    if (contactPhone.trim().length < 6) {
      setStepError('Please enter a valid phone number.');
      return;
    }
    if (!EMAIL_RE.test(contactEmail.trim())) {
      setStepError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const lead = await submitJobLead({
        serviceType,
        title: title.trim() || undefined,
        suburb: deriveSuburb(address),
        address: address.trim(),
        description: description.trim(),
        timeline,
        contactName: contactName.trim(),
        contactPhone: contactPhone.trim(),
        contactEmail: contactEmail.trim(),
      });
      setSubmittedLead(lead);
      onSubmitted?.(lead);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('missing')) {
        setSubmitError(
          'Could not save your request right now because Firestore security rules need to be updated. Please try again shortly.'
        );
      } else {
        setSubmitError('Unable to submit your job request right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const selectedService = SERVICE_OPTIONS.find((s) => s.id === serviceType)!;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="homeowner-portal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="w-full max-w-[540px] max-h-[92vh] flex flex-col rounded-2xl bg-[#0f1722] border border-[#2d3f56] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#233043] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2
              id="homeowner-portal-title"
              className="text-base sm:text-lg font-bold text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Post a Job — Free Quotes
            </h2>
            <p className="text-xs text-slate-400">
              {submittedLead
                ? 'Request received by local TerraTrack contractors'
                : 'Send your scope directly to vetted local tree, demo & landscaping crews'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close job request form"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#182334] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stepper Bar */}
        {!submittedLead && (
          <div className="px-6 py-3 bg-[#0b1117] border-b border-[#233043] grid grid-cols-3 gap-2 text-xs shrink-0">
            {[
              { id: 1 as const, label: '1. Service & Site' },
              { id: 2 as const, label: '2. Job Details' },
              { id: 3 as const, label: '3. Contact Info' },
            ].map((item) => {
              const active = step === item.id;
              const done = step > item.id;
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg font-semibold whitespace-nowrap ${
                    active
                      ? 'bg-[#182334] text-amber-400 border border-[#32445e]'
                      : done
                      ? 'bg-[#0c2618] text-green-300 border border-green-800/70'
                      : 'text-slate-500 border border-transparent'
                  }`}
                >
                  {done && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  <span>{item.label}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {submittedLead ? (
            <div className="space-y-5 text-center py-2">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#0c2618] border border-green-600/70 flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7 text-green-400" />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-mono font-semibold text-amber-400">
                  Reference: {submittedLead.leadCode}
                </p>
                <h3 className="text-lg font-bold text-slate-100">
                  Your job request is live
                </h3>
                <p className="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">
                  Local TerraTrack contractors can now measure your site on satellite imagery
                  and reach out directly with free AUD quotes.
                </p>
              </div>

              <div className="rounded-xl bg-[#131c29] border border-[#233043] p-4 text-left space-y-2 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Service</span>
                  <span className="text-slate-100 font-semibold">
                    {selectedService.label}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Location</span>
                  <span className="text-slate-100 font-medium text-right">
                    {submittedLead.address}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Timeline</span>
                  <span
                    className={`font-semibold capitalize ${
                      submittedLead.timeline === 'urgent'
                        ? 'text-red-400'
                        : 'text-green-400'
                    }`}
                  >
                    {submittedLead.timeline}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Contact</span>
                  <span className="text-slate-200 text-right">
                    {submittedLead.contactName} · {submittedLead.contactPhone}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={resetForm}
                  className="flex-1 px-4 py-2.5 rounded-lg bg-[#131c29] hover:bg-[#1a2738] border border-[#2d3f56] text-xs font-semibold text-slate-200 transition-colors"
                >
                  Post Another Job
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex-1 px-4 py-2.5 rounded-lg bg-green-600 hover:bg-green-500 text-xs font-semibold text-white transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          ) : step === 1 ? (
            <div className="space-y-5">
              {/* Service Type */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-200">
                  What type of job do you need? <span className="text-amber-400">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {SERVICE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = serviceType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setServiceType(opt.id)}
                        className={`flex flex-col items-start gap-2 p-3.5 rounded-xl border text-left transition-colors ${
                          active
                            ? 'bg-[#0c2618] border-green-500 text-green-200'
                            : 'bg-[#131c29] border-[#233043] text-slate-300 hover:bg-[#182334]'
                        }`}
                      >
                        <Icon
                          className={`w-5 h-5 ${
                            active ? 'text-green-400' : 'text-amber-400'
                          }`}
                        />
                        <div>
                          <p className="text-xs font-bold text-slate-100">{opt.label}</p>
                          <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                            {opt.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Suburb / Address */}
              <div className="space-y-1.5">
                <label
                  htmlFor="lead-address"
                  className="block text-xs font-semibold text-slate-200"
                >
                  Suburb or Street Address <span className="text-amber-400">*</span>
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="lead-address"
                    type="text"
                    required
                    maxLength={240}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="e.g. 14 Campbell Parade, Bondi Beach NSW 2026"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Contractors use this address to measure access and scope on satellite view.
                </p>
              </div>

              {/* Timeline */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-200">
                  Timeline <span className="text-amber-400">*</span>
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setTimeline('standard')}
                    className={`flex items-center gap-2.5 px-3.5 py-3 rounded-xl border text-left transition-colors ${
                      timeline === 'standard'
                        ? 'bg-[#182334] border-green-500 text-slate-100'
                        : 'bg-[#131c29] border-[#233043] text-slate-300 hover:bg-[#182334]'
                    }`}
                  >
                    <Clock
                      className={`w-4 h-4 shrink-0 ${
                        timeline === 'standard' ? 'text-green-400' : 'text-slate-400'
                      }`}
                    />
                    <div>
                      <p className="text-xs font-bold">Standard</p>
                      <p className="text-[11px] text-slate-400">Next 2–4 weeks</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimeline('urgent')}
                    className={`flex items-center gap-2.5 px-3.5 py-3 rounded-xl border text-left transition-colors ${
                      timeline === 'urgent'
                        ? 'bg-[#3f1116] border-red-500 text-red-100'
                        : 'bg-[#131c29] border-[#233043] text-slate-300 hover:bg-[#182334]'
                    }`}
                  >
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        timeline === 'urgent' ? 'text-red-400' : 'text-amber-400'
                      }`}
                    />
                    <div>
                      <p className="text-xs font-bold">Urgent</p>
                      <p className="text-[11px] text-slate-400">ASAP / hazard</p>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          ) : step === 2 ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="lead-title"
                  className="block text-xs font-semibold text-slate-200"
                >
                  Short Job Heading{' '}
                  <span className="text-slate-500 font-normal">(optional)</span>
                </label>
                <input
                  id="lead-title"
                  type="text"
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    serviceType === 'tree'
                      ? 'e.g. Remove large eucalyptus behind garage'
                      : serviceType === 'demolition'
                      ? 'e.g. Demolish brick shed & concrete slab'
                      : 'e.g. Rear lawn regrading & turf installation'
                  }
                  className="w-full px-3 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="lead-description"
                  className="block text-xs font-semibold text-slate-200"
                >
                  Job Description <span className="text-amber-400">*</span>
                </label>
                <textarea
                  id="lead-description"
                  required
                  rows={5}
                  maxLength={1500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Share rough size (m² or height), side gate width for machinery, powerlines or tight access, and any waste removal notes..."
                  className="w-full px-3 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500 resize-none"
                />
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>Include access details for faster, sharper quotes.</span>
                  <span className="font-mono tabular-nums">{description.length}/1500</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="lead-name"
                  className="block text-xs font-semibold text-slate-200"
                >
                  Full Name or Builder <span className="text-amber-400">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="lead-name"
                    type="text"
                    required
                    maxLength={120}
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="e.g. Jordan Mitchell"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="lead-phone"
                    className="block text-xs font-semibold text-slate-200"
                  >
                    Phone Number <span className="text-amber-400">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="lead-phone"
                      type="tel"
                      required
                      maxLength={40}
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="0412 345 678"
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="lead-email"
                    className="block text-xs font-semibold text-slate-200"
                  >
                    Email Address <span className="text-amber-400">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="lead-email"
                      type="email"
                      required
                      maxLength={180}
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="you@example.com.au"
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#131c29] border border-[#2d3f56] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Compact review summary */}
              <div className="rounded-xl bg-[#131c29] border border-[#233043] p-4 space-y-1.5 text-xs">
                <p className="font-semibold text-slate-200">Request Summary</p>
                <p className="text-slate-400">
                  <strong className="text-amber-300">{selectedService.label}</strong> ·{' '}
                  <span
                    className={
                      timeline === 'urgent' ? 'text-red-400 font-semibold' : 'text-green-400'
                    }
                  >
                    {timeline === 'urgent' ? 'Urgent' : 'Standard'}
                  </span>{' '}
                  · {address}
                </p>
                <p className="text-slate-400 line-clamp-2">{description}</p>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Your contact details are only visible to verified TerraTrack contractors
                quoting your job — never published publicly.
              </p>
            </div>
          )}

          {(stepError || submitError) && (
            <div className="rounded-lg bg-red-950/60 border border-red-800/70 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed">
              {stepError || submitError}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {!submittedLead && (
          <div className="px-6 py-4 bg-[#0b1117] border-t border-[#233043] flex items-center justify-between gap-3 shrink-0">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setStepError(null);
                  setStep((s) => (s === 3 ? 2 : 1));
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#131c29] hover:bg-[#1a2738] border border-[#2d3f56] text-xs font-semibold text-slate-200 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
              >
                Cancel
              </button>
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
              >
                Continue
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-60 text-white text-xs font-bold transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  'Submit Job Request'
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
