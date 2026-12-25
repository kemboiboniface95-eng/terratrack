import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Hammer,
  Inbox,
  Mail,
  MapPin,
  Phone,
  Search,
  Sprout,
  Trees,
  User,
} from 'lucide-react';
import type { JobCategory, JobLead, LeadTimeline } from '../types';

interface JobLeadsProps {
  leads: JobLead[];
  loading: boolean;
  isDemo: boolean;
  error: string | null;
  onQuoteOnMap: (lead: JobLead) => void;
  onMarkQuoted: (leadId: string) => void;
}

const SERVICE_META: Record<
  JobCategory,
  { label: string; icon: typeof Trees; badgeClass: string }
> = {
  tree: {
    label: 'Tree Service',
    icon: Trees,
    badgeClass: 'bg-[#0c2618] border-green-700/70 text-green-300',
  },
  demolition: {
    label: 'Demolition',
    icon: Hammer,
    badgeClass: 'bg-[#2b1b06] border-amber-600/70 text-amber-300',
  },
  landscaping: {
    label: 'Landscaping',
    icon: Sprout,
    badgeClass: 'bg-[#0c2623] border-emerald-700/70 text-emerald-300',
  },
};

export function JobLeads({
  leads,
  loading,
  isDemo,
  error,
  onQuoteOnMap,
  onMarkQuoted,
}: JobLeadsProps) {
  const [serviceFilter, setServiceFilter] = useState<'all' | JobCategory>('all');
  const [timelineFilter, setTimelineFilter] = useState<'all' | LeadTimeline>('all');
  const [search, setSearch] = useState('');

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((lead) => {
      if (serviceFilter !== 'all' && lead.serviceType !== serviceFilter) return false;
      if (timelineFilter !== 'all' && lead.timeline !== timelineFilter) return false;
      if (!q) return true;
      return (
        lead.title.toLowerCase().includes(q) ||
        lead.address.toLowerCase().includes(q) ||
        (lead.suburb ?? '').toLowerCase().includes(q) ||
        lead.description.toLowerCase().includes(q) ||
        lead.contactName.toLowerCase().includes(q) ||
        lead.leadCode.toLowerCase().includes(q)
      );
    });
  }, [leads, serviceFilter, timelineFilter, search]);

  const urgentCount = useMemo(
    () => leads.filter((l) => l.timeline === 'urgent' && l.status === 'open').length,
    [leads]
  );
  const openCount = useMemo(
    () => leads.filter((l) => l.status === 'open').length,
    [leads]
  );

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* Top Filter & Summary Strip */}
      <section className="rounded-2xl bg-[#0f1722] border border-[#233043] p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 min-w-0">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              className="text-base sm:text-lg font-bold text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Local Homeowner &amp; Builder Requests
            </h2>
            <span className="px-2 py-0.5 rounded bg-[#182334] border border-[#2d3f56] text-[11px] font-mono tabular-nums text-slate-200">
              {openCount} Open
            </span>
            {urgentCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#3f1116] border border-red-700/70 text-[11px] font-semibold text-red-200">
                <AlertTriangle className="w-3 h-3" />
                {urgentCount} Urgent
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Browse incoming requests from the public portal and launch any address straight
            onto the satellite map to measure &amp; quote.
            {isDemo ? ' Showing sample preview leads in Demo Workspace.' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="relative min-w-0 w-full sm:w-56 flex-1 sm:flex-none">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search suburb, job, client..."
              aria-label="Search job leads"
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0b1117] border border-[#2a394f] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <select
            aria-label="Filter by trade"
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value as 'all' | JobCategory)}
            className="px-3 py-2 rounded-lg bg-[#0b1117] border border-[#2a394f] text-xs text-slate-200"
          >
            <option value="all">All Trades</option>
            <option value="tree">Tree Service</option>
            <option value="demolition">Demolition</option>
            <option value="landscaping">Landscaping</option>
          </select>

          <select
            aria-label="Filter by timeline"
            value={timelineFilter}
            onChange={(e) => setTimelineFilter(e.target.value as 'all' | LeadTimeline)}
            className="px-3 py-2 rounded-lg bg-[#0b1117] border border-[#2a394f] text-xs text-slate-200"
          >
            <option value="all">All Timelines</option>
            <option value="urgent">Urgent Only</option>
            <option value="standard">Standard Only</option>
          </select>
        </div>
      </section>

      {error && (
        <div className="rounded-xl bg-red-950/60 border border-red-800/70 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl bg-[#0f1722] border border-[#233043] p-12 text-center text-sm text-slate-400">
          Loading incoming homeowner job requests...
        </div>
      ) : filteredLeads.length === 0 ? (
        <div className="rounded-2xl bg-[#0f1722] border border-[#233043] p-12 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#131c29] border border-[#233043] flex items-center justify-center">
            <Inbox className="w-6 h-6 text-slate-400" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-100">
              {leads.length === 0
                ? 'No homeowner job requests yet'
                : 'No job leads match your filters'}
            </h3>
            <p className="text-xs text-slate-400 max-w-md leading-relaxed">
              {leads.length === 0
                ? 'Requests submitted via "Post a Job (Free Quotes)" on the public landing page will appear here live.'
                : 'Try clearing your search text or selecting All Trades / All Timelines.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-5 min-w-0">
          {filteredLeads.map((lead) => {
            const meta = SERVICE_META[lead.serviceType];
            const Icon = meta.icon;
            const isUrgent = lead.timeline === 'urgent';
            const isQuoted = lead.status === 'quoted';

            return (
              <article
                key={lead.id}
                className="min-w-0 rounded-2xl bg-[#131c29] border border-[#233043] hover:border-[#32445e] p-4 sm:p-5 flex flex-col justify-between gap-5 transition-colors"
              >
                <div className="space-y-4">
                  {/* Lead Header */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {meta.label}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
                          isUrgent
                            ? 'bg-[#3f1116] border-red-600/70 text-red-200'
                            : 'bg-[#0f1722] border-[#2d3f56] text-slate-300'
                        }`}
                      >
                        {isUrgent ? (
                          <AlertTriangle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3 text-green-400" />
                        )}
                        {isUrgent ? 'Urgent' : 'Standard'}
                      </span>
                      {isQuoted && (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#0c2618] border border-green-700/70 text-[11px] font-semibold text-green-300 whitespace-nowrap">
                          <CheckCircle2 className="w-3 h-3" />
                          Quoted
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      {lead.leadCode} · {lead.createdAtLabel}
                    </span>
                  </div>

                  {/* Job Description (top of card, above client name & address) */}
                  <div className="bg-[#0f1722] border border-[#233043] rounded-xl p-3.5 space-y-1.5">
                    <span className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Job Description
                    </span>
                    <h3 className="text-base font-bold text-slate-100 leading-snug">
                      {lead.title}
                    </h3>
                    <p className="text-sm text-slate-300 leading-relaxed">
                      {lead.description}
                    </p>
                  </div>

                  {/* Client Name & Contact Details */}
                  <div className="space-y-2 text-sm text-slate-300">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <User className="w-4 h-4 text-slate-500 shrink-0" />
                        <span className="truncate font-semibold text-slate-100">
                          {lead.contactName}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 min-w-0">
                        <Phone className="w-4 h-4 text-slate-500 shrink-0" />
                        <a
                          href={`tel:${lead.contactPhone.replace(/[^\d+]/g, '')}`}
                          className="truncate font-mono text-xs sm:text-sm tabular-nums text-slate-200 hover:text-amber-400 transition-colors"
                        >
                          {lead.contactPhone}
                        </a>
                      </div>
                      <div className="flex items-center gap-2 min-w-0">
                        <Mail className="w-4 h-4 text-slate-500 shrink-0" />
                        <a
                          href={`mailto:${lead.contactEmail}`}
                          className="truncate text-xs sm:text-sm text-slate-200 hover:text-amber-400 transition-colors"
                        >
                          {lead.contactEmail}
                        </a>
                      </div>
                    </div>

                    {/* Site Address */}
                    <div className="flex items-start gap-2 text-sm text-amber-300 font-medium pt-0.5">
                      <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{lead.address}</span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[#233043]">
                  <button
                    type="button"
                    onClick={() => onQuoteOnMap(lead)}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold transition-colors whitespace-nowrap"
                  >
                    <MapPin className="w-4 h-4" />
                    Quote on Satellite Map
                  </button>
                  {!isQuoted && (
                    <button
                      type="button"
                      onClick={() => onMarkQuoted(lead.id)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-[#0f1722] hover:bg-[#182334] border border-[#2d3f56] text-sm font-semibold text-slate-200 transition-colors whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-4 h-4 text-green-400" />
                      Mark Quoted
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
