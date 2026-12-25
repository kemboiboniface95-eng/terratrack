import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Users,
  Wrench,
  Clock,
  MapPin,
  Edit3,
  HardHat,
  X,
  AlertTriangle,
} from 'lucide-react';
import type {
  CrewId,
  DispatchJob,
  EquipmentId,
  JobCategory,
  ResourceCrew,
  ResourceEquipment,
} from '../types';
import {
  DAY_END_MINUTES,
  DAY_START_MINUTES,
  TOTAL_DAY_MINUTES,
  addDays,
  formatCurrency,
  formatDateHeading,
  formatDuration,
  formatMinutes12h,
  getAsbestosStatusLabel,
  getCategoryLabel,
  getStatusLabel,
} from '../utils/schedule';

interface DispatchBoardProps {
  selectedDate: string;
  onDateChange: (date: string) => void;
  jobs: DispatchJob[];
  crews: ResourceCrew[];
  equipment: ResourceEquipment[];
  onOpenNewJob: (prefill?: {
    date?: string;
    startMinutes?: number;
    endMinutes?: number;
    crewId?: CrewId;
    equipmentId?: EquipmentId;
  }) => void;
  onEditJob: (job: DispatchJob) => void;
  onOpenInFieldApp: (crewId: CrewId) => void;
  approvedQuoteIds?: Set<string>;
  todayStr: string;
}

const HOURS = Array.from({ length: 12 }, (_, i) => DAY_START_MINUTES + i * 60); // 7 AM .. 6 PM labels

function getJobSurfaceClasses(
  category: JobCategory,
  isHighlighted: boolean,
  isQuoteApproved: boolean
) {
  if (isQuoteApproved) {
    return isHighlighted
      ? 'bg-[#124e2b] border-green-300 text-white ring-2 ring-green-400/60'
      : 'bg-[#0f3d23] border-green-400 text-slate-50 hover:bg-[#134c2b]';
  }
  if (category === 'tree') {
    return isHighlighted
      ? 'bg-[#144326] border-green-400 text-slate-50 ring-1 ring-green-400/50'
      : 'bg-[#0e2d1b] border-green-600/65 text-slate-100 hover:bg-[#133b24]';
  }
  if (category === 'demolition') {
    return isHighlighted
      ? 'bg-[#452b09] border-amber-400 text-slate-50 ring-1 ring-amber-400/50'
      : 'bg-[#2c1c07] border-amber-500/70 text-slate-100 hover:bg-[#3a250a]';
  }
  return isHighlighted
    ? 'bg-[#103f38] border-emerald-300 text-slate-50 ring-1 ring-emerald-300/50'
    : 'bg-[#0d2b26] border-emerald-500/65 text-slate-100 hover:bg-[#103630]';
}

function getStatusTextClass(status: DispatchJob['status']) {
  switch (status) {
    case 'on_site':
      return 'text-green-400';
    case 'en_route':
      return 'text-amber-400';
    case 'completed':
      return 'text-slate-400';
    default:
      return 'text-slate-300';
  }
}

export function DispatchBoard({
  selectedDate,
  onDateChange,
  jobs,
  crews,
  equipment,
  onOpenNewJob,
  onEditJob,
  onOpenInFieldApp,
  approvedQuoteIds,
  todayStr,
}: DispatchBoardProps) {
  const [filterCategory, setFilterCategory] = useState<'all' | JobCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredJobId, setHoveredJobId] = useState<string | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  const dayJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jobs
      .filter((j) => j.date === selectedDate)
      .filter((j) => (filterCategory === 'all' ? true : j.category === filterCategory))
      .filter((j) => {
        if (!q) return true;
        return (
          j.title.toLowerCase().includes(q) ||
          j.clientName.toLowerCase().includes(q) ||
          j.address.toLowerCase().includes(q) ||
          j.jobCode.toLowerCase().includes(q)
        );
      });
  }, [jobs, selectedDate, filterCategory, searchQuery]);

  const allDayJobs = useMemo(
    () => jobs.filter((j) => j.date === selectedDate),
    [jobs, selectedDate]
  );

  const dayStats = useMemo(() => {
    const totalRevenue = allDayJobs.reduce((acc, j) => acc + j.quoteValue, 0);
    const totalTons = allDayJobs.reduce((acc, j) => acc + j.estimatedTons, 0);
    const crewHours = allDayJobs.reduce(
      (acc, j) => acc + (j.endMinutes - j.startMinutes) / 60,
      0
    );
    const activeCount = allDayJobs.filter(
      (j) => j.status === 'on_site' || j.status === 'en_route'
    ).length;
    return { totalRevenue, totalTons, crewHours, activeCount };
  }, [allDayJobs]);

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) ?? null,
    [jobs, selectedJobId]
  );

  // Subtle current-time reference line positioned at 10:15 AM if viewing today so timeline feels alive
  const currentTimeMinutes = useMemo(() => {
    if (selectedDate !== todayStr) return null;
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    if (mins >= DAY_START_MINUTES && mins <= DAY_END_MINUTES) return mins;
    return 10 * 60 + 15;
  }, [selectedDate, todayStr]);

  const renderJobBlocks = (rowJobs: DispatchJob[], partnerLabelFn: (j: DispatchJob) => string) => {
    return rowJobs.map((job) => {
      const clampedStart = Math.max(DAY_START_MINUTES, job.startMinutes);
      const clampedEnd = Math.min(DAY_END_MINUTES, job.endMinutes);
      const leftPct = ((clampedStart - DAY_START_MINUTES) / TOTAL_DAY_MINUTES) * 100;
      const widthPct = ((clampedEnd - clampedStart) / TOTAL_DAY_MINUTES) * 100;
      const isHighlighted = hoveredJobId === job.id || selectedJobId === job.id;
      const isQuoteApproved = Boolean(
        job.sourceQuoteId && approvedQuoteIds?.has(job.sourceQuoteId)
      );

      return (
        <button
          key={job.id}
          type="button"
          onMouseEnter={() => setHoveredJobId(job.id)}
          onMouseLeave={() => setHoveredJobId(null)}
          onClick={(e) => {
            e.stopPropagation();
            setSelectedJobId(job.id);
          }}
          style={{
            left: `calc(${leftPct}% + 2px)`,
            width: `calc(${Math.max(widthPct, 5)}% - 4px)`,
          }}
          title={`${job.title} · ${formatMinutes12h(job.startMinutes)} – ${formatMinutes12h(job.endMinutes)}`}
          className={`absolute top-2 bottom-2 z-10 rounded-md border px-2.5 py-1.5 text-left flex flex-col justify-between overflow-hidden transition-all duration-150 ${getJobSurfaceClasses(
            job.category,
            isHighlighted,
            isQuoteApproved
          )}`}
        >
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold truncate leading-tight">
                {job.title}
              </span>
              <span className="font-mono text-[11px] tabular-nums opacity-80 shrink-0 hidden sm:inline">
                {formatDuration(job.startMinutes, job.endMinutes)}
              </span>
            </div>
            <p className="text-[11px] opacity-80 truncate mt-0.5">
              {partnerLabelFn(job)} · {job.clientName}
            </p>
          </div>
          <div className="flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums opacity-90">
            <span className="truncate">
              {formatMinutes12h(job.startMinutes)}–{formatMinutes12h(job.endMinutes)}
            </span>
            <span
              className={`font-sans font-semibold shrink-0 ${
                isQuoteApproved ? 'text-green-300' : getStatusTextClass(job.status)
              }`}
            >
              {isQuoteApproved ? 'Approved' : getStatusLabel(job.status)}
            </span>
          </div>
        </button>
      );
    });
  };

  const renderTimelineCells = (onSlotClick: (hourMinutes: number) => void) => (
    <div className="absolute inset-0 flex">
      {HOURS.slice(0, -1).map((hr) => (
        <div
          key={hr}
          className="flex-1 h-full border-r border-[#1f2b3d] relative group cursor-pointer hover:bg-amber-500/[0.04] transition-colors"
          onClick={() => onSlotClick(hr)}
          title={`Click to schedule at ${formatMinutes12h(hr)}`}
        >
          <div className="absolute inset-y-0 left-1/2 border-r border-dashed border-[#1b2535] pointer-events-none" />
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* KPI summary row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-[#233043] rounded-xl bg-[#131c29] divide-y sm:divide-y-0 xl:divide-x divide-[#233043] overflow-hidden">
        <div className="px-5 py-4">
          <p className="text-xs text-slate-400">Scheduled Jobs</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-100">
            {allDayJobs.length}
          </p>
          <p className="mt-0.5 text-xs text-green-400">
            {dayStats.activeCount} active in field
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-400">Crew Hours Booked</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-100">
            {dayStats.crewHours.toFixed(1)}h
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            of {crews.length * 11}h total capacity
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-400">Day Revenue</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-400">
            {formatCurrency(dayStats.totalRevenue)}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">Quoted value assigned</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-400">Projected Debris</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-100">
            {dayStats.totalTons.toFixed(1)} t
          </p>
          <p className="mt-0.5 text-xs text-slate-400">Green waste & rubble</p>
        </div>
      </div>

      {/* Controls toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Date navigation */}
          <div className="inline-flex items-center bg-[#131c29] border border-[#233043] rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => onDateChange(addDays(selectedDate, -1))}
              aria-label="Previous day"
              className="p-2 text-slate-300 hover:text-slate-100 hover:bg-[#182334] transition-colors border-r border-[#233043]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onDateChange(todayStr)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-100 hover:bg-[#182334] transition-colors whitespace-nowrap font-mono tabular-nums"
            >
              {formatDateHeading(selectedDate)}
            </button>
            <button
              type="button"
              onClick={() => onDateChange(addDays(selectedDate, 1))}
              aria-label="Next day"
              className="p-2 text-slate-300 hover:text-slate-100 hover:bg-[#182334] transition-colors border-l border-[#233043]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Division filter tabs */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#131c29] border border-[#233043] rounded-lg max-w-full">
            {(
              [
                { id: 'all', label: 'All Trades' },
                { id: 'tree', label: 'Tree Service' },
                { id: 'demolition', label: 'Demolition' },
                { id: 'landscaping', label: 'Landscaping' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterCategory(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterCategory === opt.id
                    ? 'bg-[#233043] text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search + legend hint */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:flex-none sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search jobs, clients, codes..."
              aria-label="Search dispatched jobs"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#131c29] border border-[#233043] text-slate-100 placeholder:text-slate-500 focus:border-amber-500"
            />
          </div>
          <div className="hidden sm:flex items-center gap-4 text-xs text-slate-400 whitespace-nowrap">
            <span>Tree: Green</span>
            <span aria-hidden="true">·</span>
            <span>Demo: Amber</span>
            <span aria-hidden="true">·</span>
            <span>Landscaping: Emerald</span>
          </div>
        </div>
      </div>

      {/* Main daily timeline calendar (7:00 AM - 6:00 PM) */}
      <div className="border border-[#233043] rounded-xl bg-[#131c29] overflow-hidden min-w-0 max-w-full">
        <div className="overflow-x-auto w-full">
          <div className="min-w-[920px]">
            {/* Timeline Hour Header */}
            <div className="grid grid-cols-[220px_1fr] border-b border-[#233043] bg-[#0f1722]">
              <div className="sticky left-0 z-20 bg-[#0f1722] px-4 py-3 text-xs font-semibold text-slate-300 border-r border-[#233043] flex items-center justify-between">
                <span>Resource</span>
                <span className="font-mono text-[11px] text-slate-400">
                  7AM – 6PM
                </span>
              </div>
              <div className="flex relative">
                {HOURS.slice(0, -1).map((hr, idx) => (
                  <div
                    key={hr}
                    className="flex-1 px-2 py-3 text-[11px] font-mono tabular-nums text-slate-400 border-r border-[#1f2b3d] last:border-r-0 flex items-center justify-between"
                  >
                    <span>{formatMinutes12h(hr)}</span>
                    {idx === HOURS.length - 2 && (
                      <span className="text-slate-400">6:00 PM</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Section 1: CREWS */}
            <div className="px-4 py-2 bg-[#0c131d] border-b border-[#233043] flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Users className="w-3.5 h-3.5 text-green-400" />
                <span>Crews</span>
                <span className="text-slate-500 font-normal">
                  · Click any empty hour slot to dispatch
                </span>
              </div>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {crews.length} teams
              </span>
            </div>

            <div className="divide-y divide-[#1f2b3d]">
              {crews.map((crew) => {
                const rowJobs = dayJobs.filter((j) => j.crewId === crew.id);
                const bookedHrs = allDayJobs
                  .filter((j) => j.crewId === crew.id)
                  .reduce((sum, j) => sum + (j.endMinutes - j.startMinutes) / 60, 0);

                return (
                  <div
                    key={crew.id}
                    className="grid grid-cols-[220px_1fr] h-[84px]"
                  >
                    <div className="sticky left-0 z-20 px-4 py-3 border-r border-[#233043] bg-[#101824] flex flex-col justify-center">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-100 truncate">
                          {crew.name}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1 truncate">
                        {crew.lead} · {crew.members} crew ·{' '}
                        <span className="font-mono tabular-nums">
                          {bookedHrs.toFixed(1)}h
                        </span>
                      </p>
                      <button
                        type="button"
                        onClick={() => onOpenInFieldApp(crew.id)}
                        className="mt-1 text-[11px] font-medium text-amber-400 hover:text-amber-300 text-left w-fit transition-colors"
                      >
                        Open field view
                      </button>
                    </div>

                    <div className="relative h-full bg-[#131c29]">
                      {renderTimelineCells((hr) =>
                        onOpenNewJob({
                          date: selectedDate,
                          startMinutes: hr,
                          endMinutes: Math.min(DAY_END_MINUTES, hr + 120),
                          crewId: crew.id,
                        })
                      )}
                      {currentTimeMinutes !== null && (
                        <div
                          className="absolute top-0 bottom-0 w-px bg-amber-400/60 pointer-events-none z-20"
                          style={{
                            left: `${
                              ((currentTimeMinutes - DAY_START_MINUTES) /
                                TOTAL_DAY_MINUTES) *
                              100
                            }%`,
                          }}
                        />
                      )}
                      {renderJobBlocks(rowJobs, (j) => {
                        const eq = equipment.find((e) => e.id === j.equipmentId);
                        return eq ? `${eq.unitCode} ${eq.name}` : 'Unassigned';
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Section 2: HEAVY EQUIPMENT */}
            <div className="px-4 py-2 bg-[#0c131d] border-y border-[#233043] flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Wrench className="w-3.5 h-3.5 text-amber-400" />
                <span>Heavy Equipment</span>
                <span className="text-slate-500 font-normal">
                  · Synced live with crew assignments
                </span>
              </div>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {equipment.length} machines
              </span>
            </div>

            <div className="divide-y divide-[#1f2b3d]">
              {equipment.map((eq) => {
                const rowJobs = dayJobs.filter((j) => j.equipmentId === eq.id);
                const bookedHrs = allDayJobs
                  .filter((j) => j.equipmentId === eq.id)
                  .reduce((sum, j) => sum + (j.endMinutes - j.startMinutes) / 60, 0);

                return (
                  <div
                    key={eq.id}
                    className="grid grid-cols-[220px_1fr] h-[84px]"
                  >
                    <div className="sticky left-0 z-20 px-4 py-3 border-r border-[#233043] bg-[#101824] flex flex-col justify-center">
                      <span className="text-sm font-semibold text-slate-100 truncate">
                        {eq.name}
                      </span>
                      <p className="text-xs text-slate-400 mt-1 truncate">
                        {eq.unitCode} · {eq.capacity} ·{' '}
                        <span className="font-mono tabular-nums">
                          {bookedHrs.toFixed(1)}h
                        </span>
                      </p>
                      {eq.status === 'service_due' ? (
                        <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-400">
                          <AlertTriangle className="w-3 h-3" />
                          Service due in {eq.nextServiceHours - eq.hoursLogged} hrs
                        </span>
                      ) : (
                        <span className="mt-1 text-[11px] text-green-400">
                          Operational · {eq.hoursLogged.toLocaleString()} hrs
                        </span>
                      )}
                    </div>

                    <div className="relative h-full bg-[#131c29]">
                      {renderTimelineCells((hr) =>
                        onOpenNewJob({
                          date: selectedDate,
                          startMinutes: hr,
                          endMinutes: Math.min(DAY_END_MINUTES, hr + 120),
                          equipmentId: eq.id,
                        })
                      )}
                      {currentTimeMinutes !== null && (
                        <div
                          className="absolute top-0 bottom-0 w-px bg-amber-400/60 pointer-events-none z-20"
                          style={{
                            left: `${
                              ((currentTimeMinutes - DAY_START_MINUTES) /
                                TOTAL_DAY_MINUTES) *
                              100
                            }%`,
                          }}
                        />
                      )}
                      {renderJobBlocks(rowJobs, (j) => {
                        const cr = crews.find((c) => c.id === j.crewId);
                        return cr ? cr.name : 'Unassigned';
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Empty day prompt */}
        {dayJobs.length === 0 && (
          <div className="px-6 py-10 text-center border-t border-[#233043] bg-[#0f1722]/60 space-y-3">
            <p className="text-sm text-slate-300">
              {allDayJobs.length === 0
                ? 'No jobs scheduled on this date yet.'
                : 'No jobs match your current search or trade filter.'}
            </p>
            <button
              type="button"
              onClick={() => onOpenNewJob({ date: selectedDate })}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              Schedule Job on {selectedDate}
            </button>
          </div>
        )}
      </div>

      {/* Selected job inline inspector */}
      {selectedJob && (
        <div className="border border-[#32445e] rounded-xl bg-[#131c29] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2 flex-1 min-w-[260px]">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="font-mono text-amber-400 font-medium">
                  {selectedJob.jobCode}
                </span>
                <span aria-hidden="true">·</span>
                <span>{getCategoryLabel(selectedJob.category)}</span>
                <span aria-hidden="true">·</span>
                <span className={getStatusTextClass(selectedJob.status)}>
                  {getStatusLabel(selectedJob.status)}
                </span>
              </div>
              <h3 className="text-lg font-bold text-slate-100">
                {selectedJob.title}
              </h3>
              {selectedJob.notes && (
                <div className="bg-[#0f1722] border border-[#233043] rounded-lg px-3.5 py-2.5 space-y-1">
                  <span className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Job Description
                  </span>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    {selectedJob.notes}
                  </p>
                </div>
              )}
              <p className="text-sm font-medium text-slate-200">{selectedJob.clientName}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onEditJob(selectedJob)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit / Reassign
              </button>
              <button
                type="button"
                onClick={() => onOpenInFieldApp(selectedJob.crewId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#182334] hover:bg-[#233043] border border-[#32445e] text-slate-100 text-xs font-medium transition-colors whitespace-nowrap"
              >
                <HardHat className="w-3.5 h-3.5" />
                Crew View
              </button>
              <button
                type="button"
                onClick={() => setSelectedJobId(null)}
                aria-label="Close job inspector"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#182334] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#233043] text-sm">
            <div className="space-y-1">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> Time Window
              </span>
              <p className="font-mono tabular-nums text-slate-100 font-medium">
                {formatMinutes12h(selectedJob.startMinutes)} –{' '}
                {formatMinutes12h(selectedJob.endMinutes)} (
                {formatDuration(selectedJob.startMinutes, selectedJob.endMinutes)})
              </p>
            </div>
            <div className="space-y-1">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" /> Assigned Crew
              </span>
              <p className="text-slate-100 font-medium">
                {crews.find((c) => c.id === selectedJob.crewId)?.name}
              </p>
            </div>
            <div className="space-y-1">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5" /> Heavy Equipment
              </span>
              <p className="text-slate-100 font-medium">
                {equipment.find((e) => e.id === selectedJob.equipmentId)?.name}
              </p>
            </div>
            <div className="space-y-1">
              <span className="text-slate-400 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" /> Site & Estimate
              </span>
              <p className="text-slate-100 font-medium truncate">
                {selectedJob.address} ·{' '}
                <span className="font-mono tabular-nums text-amber-400">
                  {formatCurrency(selectedJob.quoteValue)}
                </span>
              </p>
            </div>
          </div>

          {selectedJob.category === 'demolition' && (
            <div className="pt-3 border-t border-[#233043] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-300">
                Asbestos Status:{' '}
                <strong
                  className={
                    selectedJob.asbestosStatus === 'friable'
                      ? 'text-red-400'
                      : selectedJob.asbestosStatus === 'non_friable'
                      ? 'text-amber-400'
                      : 'text-green-400'
                  }
                >
                  {getAsbestosStatusLabel(selectedJob.asbestosStatus)}
                </strong>
              </span>
              <span className="text-slate-400 font-mono">
                Register: {selectedJob.asbestosRegisterUploaded ? 'Uploaded' : 'Missing'} · SafeWork:{' '}
                {selectedJob.safeWorkNotificationNumber || 'Pending'}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
