import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  Calendar,
  Clock,
  Hammer,
  Trash2,
  Trees,
  Sprout,
  Wrench,
  X,
  ArrowRight,
  Users,
} from 'lucide-react';
import type {
  AsbestosStatus,
  CrewId,
  DispatchJob,
  EquipmentId,
  JobCategory,
  JobStatus,
  ResourceCrew,
  ResourceEquipment,
} from '../types';
import {
  DAY_END_MINUTES,
  DAY_START_MINUTES,
  detectConflicts,
  findNextAvailableSlot,
  formatCurrency,
  formatDuration,
  formatMinutes12h,
  generateTimeOptions,
  getFreeCrewOptions,
  getFreeEquipmentOptions,
} from '../utils/schedule';

export interface JobModalDraft {
  id?: string;
  title: string;
  clientName: string;
  address: string;
  category: JobCategory;
  date: string;
  startMinutes: number;
  endMinutes: number;
  crewId: CrewId;
  equipmentId: EquipmentId;
  status: JobStatus;
  estimatedTons: number;
  quoteValue: number;
  notes: string;
  sourceQuoteId?: string;
  asbestosStatus?: AsbestosStatus;
  asbestosRegisterUploaded?: boolean;
  asbestosRegisterName?: string;
  safeWorkNotificationNumber?: string;
}

interface JobModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialDraft: JobModalDraft;
  existingJobs: DispatchJob[];
  crews: ResourceCrew[];
  equipment: ResourceEquipment[];
  onClose: () => void;
  onSave: (draft: JobModalDraft) => void;
  onDelete?: (jobId: string) => void;
}

const START_OPTIONS = generateTimeOptions(DAY_START_MINUTES, DAY_END_MINUTES - 30, 30);
const END_OPTIONS = generateTimeOptions(DAY_START_MINUTES + 30, DAY_END_MINUTES, 30);

export function JobModal({
  open,
  mode,
  initialDraft,
  existingJobs,
  crews,
  equipment,
  onClose,
  onSave,
  onDelete,
}: JobModalProps) {
  const [draft, setDraft] = useState<JobModalDraft>(initialDraft);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(initialDraft);
      setConfirmDelete(false);
      setFormError(null);
    }
  }, [open, initialDraft]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const invalidTimeRange = draft.endMinutes <= draft.startMinutes;

  // Live double-booking check for both assigned crew and heavy equipment
  const conflicts = useMemo(() => {
    if (invalidTimeRange) return [];
    return detectConflicts(
      {
        date: draft.date,
        startMinutes: draft.startMinutes,
        endMinutes: draft.endMinutes,
        crewId: draft.crewId,
        equipmentId: draft.equipmentId,
      },
      existingJobs,
      crews,
      equipment,
      mode === 'edit' ? draft.id : undefined
    );
  }, [draft, existingJobs, crews, equipment, mode, invalidTimeRange]);

  const nextSlot = useMemo(() => {
    if (conflicts.length === 0 || invalidTimeRange) return null;
    const duration = Math.max(60, draft.endMinutes - draft.startMinutes);
    return findNextAvailableSlot(
      draft.date,
      duration,
      draft.crewId,
      draft.equipmentId,
      existingJobs,
      crews,
      equipment,
      mode === 'edit' ? draft.id : undefined
    );
  }, [conflicts, draft, existingJobs, crews, equipment, mode, invalidTimeRange]);

  const freeCrews = useMemo(() => {
    if (invalidTimeRange) return [];
    return getFreeCrewOptions(
      draft.date,
      draft.startMinutes,
      draft.endMinutes,
      existingJobs,
      crews,
      mode === 'edit' ? draft.id : undefined
    );
  }, [draft, existingJobs, crews, mode, invalidTimeRange]);

  const freeEquipment = useMemo(() => {
    if (invalidTimeRange) return [];
    return getFreeEquipmentOptions(
      draft.date,
      draft.startMinutes,
      draft.endMinutes,
      existingJobs,
      equipment,
      mode === 'edit' ? draft.id : undefined
    );
  }, [draft, existingJobs, equipment, mode, invalidTimeRange]);

  if (!open) return null;

  const hasCrewConflict = conflicts.some((c) => c.resourceType === 'crew');
  const hasEquipmentConflict = conflicts.some((c) => c.resourceType === 'equipment');

  const handleStartChange = (newStart: number) => {
    const duration = Math.max(60, draft.endMinutes - draft.startMinutes);
    const nextEnd = Math.min(DAY_END_MINUTES, Math.max(newStart + 30, newStart + duration));
    setDraft((prev) => ({ ...prev, startMinutes: newStart, endMinutes: nextEnd }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) {
      setFormError('Enter a job title before scheduling.');
      return;
    }
    if (!draft.clientName.trim()) {
      setFormError('Enter a client name before scheduling.');
      return;
    }
    if (invalidTimeRange) {
      setFormError('End time must be after start time.');
      return;
    }
    if (conflicts.length > 0) {
      setFormError(
        'Cannot save while a crew or equipment double-booking conflict exists. Change the time window or reassign resources.'
      );
      return;
    }
    setFormError(null);
    onSave({
      ...draft,
      title: draft.title.trim(),
      clientName: draft.clientName.trim(),
      address: draft.address.trim() || 'Site address TBC',
      notes: draft.notes.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="job-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-[#131c29] border border-[#2d3d54] rounded-xl shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#233043] sticky top-0 bg-[#131c29] z-10">
          <div>
            <h2
              id="job-modal-title"
              className="text-lg font-bold text-slate-100"
            >
              {mode === 'create' ? 'Schedule New Job' : 'Edit Dispatched Job'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Assign both a crew and heavy equipment · Conflicts are checked live
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#182334] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* RED DOUBLE-BOOKING ALERT */}
          {conflicts.length > 0 && (
            <div
              role="alert"
              data-testid="double-booking-alert"
              className="rounded-lg border border-red-500/80 bg-[#3f1116] p-4 space-y-3"
            >
              <div className="flex items-start gap-3">
                <AlertOctagon className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5 min-w-0 flex-1">
                  <p className="text-sm font-bold text-red-200">
                    Double-Booking Alert — {conflicts.length} resource{' '}
                    {conflicts.length === 1 ? 'conflict' : 'conflicts'} detected
                  </p>
                  <ul className="space-y-1 text-xs text-red-100/95">
                    {conflicts.map((c, idx) => (
                      <li
                        key={`${c.resourceType}-${c.conflictingJob.id}-${idx}`}
                        className="leading-relaxed"
                      >
                        <span className="font-semibold text-white">
                          {c.resourceName}
                        </span>{' '}
                        ({c.resourceType === 'crew' ? 'Crew' : 'Equipment'}) is already
                        scheduled on{' '}
                        <span className="font-semibold text-white">
                          {c.conflictingJob.title}
                        </span>{' '}
                        <span className="font-mono tabular-nums text-red-200">
                          ({formatMinutes12h(c.conflictingJob.startMinutes)} –{' '}
                          {formatMinutes12h(c.conflictingJob.endMinutes)})
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Quick conflict resolution actions */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-red-500/30">
                {nextSlot && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        startMinutes: nextSlot.startMinutes,
                        endMinutes: nextSlot.endMinutes,
                      }))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-red-600 hover:bg-red-500 text-white transition-colors whitespace-nowrap"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Move to {formatMinutes12h(nextSlot.startMinutes)} –{' '}
                    {formatMinutes12h(nextSlot.endMinutes)}
                  </button>
                )}
                {hasCrewConflict && freeCrews.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, crewId: freeCrews[0].id }))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#182334] hover:bg-[#233043] border border-red-400/40 text-red-100 transition-colors whitespace-nowrap"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Switch to {freeCrews[0].shortName}
                  </button>
                )}
                {hasEquipmentConflict && freeEquipment.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        equipmentId: freeEquipment[0].id,
                      }))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#182334] hover:bg-[#233043] border border-red-400/40 text-red-100 transition-colors whitespace-nowrap"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    Switch to {freeEquipment[0].name}
                  </button>
                )}
              </div>
            </div>
          )}

          {formError && conflicts.length === 0 && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/60 bg-[#3f1116] px-4 py-2.5 text-xs text-red-200 flex items-center gap-2"
            >
              <AlertOctagon className="w-4 h-4 shrink-0 text-red-400" />
              <span>{formError}</span>
            </div>
          )}

          {/* Job Category selector */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">
              Trade Division
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'tree', label: 'Tree Service', icon: Trees },
                  { id: 'demolition', label: 'Demolition', icon: Hammer },
                  { id: 'landscaping', label: 'Landscaping', icon: Sprout },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const selected = draft.category === id;
                const activeStyle =
                  id === 'tree'
                    ? 'bg-[#0c2618] border-green-500 text-green-300'
                    : id === 'demolition'
                    ? 'bg-[#2b1b06] border-amber-500 text-amber-300'
                    : 'bg-[#0c2623] border-emerald-400 text-emerald-300';
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, category: id }))}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                      selected
                        ? activeStyle
                        : 'bg-[#0f1722] border-[#233043] text-slate-300 hover:bg-[#182334]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Asbestos Status selector on every Demolition job */}
          {draft.category === 'demolition' && (
            <div className="p-4 rounded-lg bg-[#2a170a]/70 border border-amber-500/60 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-300">
                  Asbestos &amp; Hazmat Status (Demolition)
                </span>
                <span className="text-[11px] text-amber-200/80">
                  Required before Start Job in Field App
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'clear', label: 'Clear / No Asbestos' },
                    { id: 'non_friable', label: 'Non-Friable Bonded' },
                    { id: 'friable', label: 'Friable - Licensed Only' },
                  ] as const
                ).map((opt) => {
                  const selected = (draft.asbestosStatus ?? 'clear') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, asbestosStatus: opt.id }))
                      }
                      className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                        selected
                          ? opt.id === 'friable'
                            ? 'bg-red-600 border-red-400 text-white'
                            : opt.id === 'non_friable'
                            ? 'bg-amber-500 border-amber-400 text-slate-950'
                            : 'bg-[#0c2618] border-green-500 text-green-300'
                          : 'bg-[#0b1117] border-[#233043] text-slate-300 hover:bg-[#182334]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[#0b1117] border border-[#233043] text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.asbestosRegisterUploaded)}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        asbestosRegisterUploaded: e.target.checked,
                        asbestosRegisterName: e.target.checked
                          ? prev.asbestosRegisterName || 'Asbestos-Register-On-File.pdf'
                          : undefined,
                      }))
                    }
                    className="w-4 h-4 accent-green-500 rounded"
                  />
                  <span>Asbestos Register / Survey uploaded</span>
                </label>

                <input
                  type="text"
                  maxLength={64}
                  value={draft.safeWorkNotificationNumber ?? ''}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      safeWorkNotificationNumber: e.target.value,
                    }))
                  }
                  placeholder="SafeWork Notification # (e.g. SW-NSW-...)"
                  className="px-3 py-2 rounded-lg bg-[#0b1117] border border-[#233043] text-xs font-mono text-slate-100 placeholder:text-slate-500"
                />
              </div>
            </div>
          )}

          {/* Title & Client */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="job-title"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Job Title
              </label>
              <input
                id="job-title"
                type="text"
                required
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="e.g. Elm Tree Removal & Stump Grind"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0b1117] border border-[#233043] text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500"
              />
            </div>

            <div>
              <label
                htmlFor="job-client"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Client Name
              </label>
              <input
                id="job-client"
                type="text"
                required
                value={draft.clientName}
                onChange={(e) =>
                  setDraft({ ...draft, clientName: e.target.value })
                }
                placeholder="e.g. Westside Estates HOA"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0b1117] border border-[#233043] text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500"
              />
            </div>

            <div>
              <label
                htmlFor="job-address"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Site Address
              </label>
              <input
                id="job-address"
                type="text"
                value={draft.address}
                onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                placeholder="Street address & gate code"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0b1117] border border-[#233043] text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500"
              />
            </div>
          </div>

          {/* Date & Time Row */}
          <div className="p-4 rounded-lg bg-[#0f1722] border border-[#233043] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                Schedule Window (7:00 AM – 6:00 PM)
              </span>
              {!invalidTimeRange && (
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  Duration: {formatDuration(draft.startMinutes, draft.endMinutes)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="job-date"
                  className="block text-xs text-slate-400 mb-1"
                >
                  Date
                </label>
                <input
                  id="job-date"
                  type="date"
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b1117] border border-[#233043] text-sm font-mono text-slate-100 focus:border-amber-500"
                />
              </div>
              <div>
                <label
                  htmlFor="job-start"
                  className="block text-xs text-slate-400 mb-1"
                >
                  Start Time
                </label>
                <select
                  id="job-start"
                  value={draft.startMinutes}
                  onChange={(e) => handleStartChange(Number(e.target.value))}
                  className={`w-full px-3 py-2 rounded-lg bg-[#0b1117] border text-sm font-mono tabular-nums text-slate-100 ${
                    conflicts.length > 0 ? 'border-red-500' : 'border-[#233043]'
                  }`}
                >
                  {START_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {formatMinutes12h(t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="job-end"
                  className="block text-xs text-slate-400 mb-1"
                >
                  End Time
                </label>
                <select
                  id="job-end"
                  value={draft.endMinutes}
                  onChange={(e) =>
                    setDraft({ ...draft, endMinutes: Number(e.target.value) })
                  }
                  className={`w-full px-3 py-2 rounded-lg bg-[#0b1117] border text-sm font-mono tabular-nums text-slate-100 ${
                    invalidTimeRange || conflicts.length > 0
                      ? 'border-red-500'
                      : 'border-[#233043]'
                  }`}
                >
                  {END_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {formatMinutes12h(t)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {invalidTimeRange && (
              <p className="text-xs text-red-400">
                End time must be later than start time.
              </p>
            )}
          </div>

          {/* Resource Pairing: Crew + Equipment */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="job-crew"
                className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1.5"
              >
                <span>Assigned Crew</span>
                {hasCrewConflict && (
                  <span className="text-red-400 font-semibold">Booked</span>
                )}
              </label>
              <select
                id="job-crew"
                value={draft.crewId}
                onChange={(e) =>
                  setDraft({ ...draft, crewId: e.target.value as CrewId })
                }
                className={`w-full px-3 py-2.5 rounded-lg bg-[#0b1117] border text-sm text-slate-100 ${
                  hasCrewConflict
                    ? 'border-red-500 ring-1 ring-red-500/40'
                    : 'border-[#233043]'
                }`}
              >
                {crews.map((c) => {
                  const busy = existingJobs.some(
                    (j) =>
                      j.id !== (mode === 'edit' ? draft.id : undefined) &&
                      j.date === draft.date &&
                      j.crewId === c.id &&
                      Math.max(draft.startMinutes, j.startMinutes) <
                        Math.min(draft.endMinutes, j.endMinutes)
                  );
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name} {busy ? '— CONFLICT' : '— Available'}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label
                htmlFor="job-equipment"
                className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1.5"
              >
                <span>Assigned Heavy Equipment</span>
                {hasEquipmentConflict && (
                  <span className="text-red-400 font-semibold">Booked</span>
                )}
              </label>
              <select
                id="job-equipment"
                value={draft.equipmentId}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    equipmentId: e.target.value as EquipmentId,
                  })
                }
                className={`w-full px-3 py-2.5 rounded-lg bg-[#0b1117] border text-sm text-slate-100 ${
                  hasEquipmentConflict
                    ? 'border-red-500 ring-1 ring-red-500/40'
                    : 'border-[#233043]'
                }`}
              >
                {equipment.map((eq) => {
                  const busy = existingJobs.some(
                    (j) =>
                      j.id !== (mode === 'edit' ? draft.id : undefined) &&
                      j.date === draft.date &&
                      j.equipmentId === eq.id &&
                      Math.max(draft.startMinutes, j.startMinutes) <
                        Math.min(draft.endMinutes, j.endMinutes)
                  );
                  return (
                    <option key={eq.id} value={eq.id}>
                      {eq.name} ({eq.unitCode}){' '}
                      {busy ? '— CONFLICT' : '— Available'}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Financials & Estimates */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="job-value"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Quote Value ($)
              </label>
              <input
                id="job-value"
                type="number"
                min={0}
                step={50}
                value={draft.quoteValue}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    quoteValue: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0b1117] border border-[#233043] text-sm font-mono tabular-nums text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="job-tons"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Est. Waste / Load (tons)
              </label>
              <input
                id="job-tons"
                type="number"
                min={0}
                step={0.5}
                value={draft.estimatedTons}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    estimatedTons: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0b1117] border border-[#233043] text-sm font-mono tabular-nums text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="job-status"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Dispatch Status
              </label>
              <select
                id="job-status"
                value={draft.status}
                onChange={(e) =>
                  setDraft({ ...draft, status: e.target.value as JobStatus })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0b1117] border border-[#233043] text-sm text-slate-100"
              >
                <option value="scheduled">Scheduled</option>
                <option value="en_route">En Route</option>
                <option value="on_site">On Site</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="job-notes"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Site Access & Dispatch Notes
            </label>
            <textarea
              id="job-notes"
              rows={2}
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              placeholder="Gate width, overhead wires, tipper staging, disposal facility instructions..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0b1117] border border-[#233043] text-sm text-slate-100 placeholder:text-slate-500 resize-none"
            />
          </div>

          {/* Actions footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#233043]">
            <div className="flex items-center gap-2">
              {mode === 'edit' && onDelete && draft.id && (
                <>
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-400 hover:text-red-300 hover:bg-[#3f1116] rounded-lg transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove Job
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onDelete(draft.id!)}
                        className="px-3 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-500 text-white rounded-md transition-colors"
                      >
                        Confirm Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-2 py-1.5 text-xs text-slate-400 hover:text-slate-200"
                      >
                        Keep
                      </button>
                    </div>
                  )}
                </>
              )}
              {draft.quoteValue > 0 && mode === 'create' && (
                <span className="text-xs text-slate-400 font-mono tabular-nums">
                  Est. {formatCurrency(draft.quoteValue)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-slate-100 hover:bg-[#182334] rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={conflicts.length > 0 || invalidTimeRange}
                className={`inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  conflicts.length > 0 || invalidTimeRange
                    ? 'bg-red-950/70 text-red-300 border border-red-700/60 cursor-not-allowed'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                {conflicts.length > 0 ? (
                  <>
                    <AlertOctagon className="w-4 h-4" />
                    Resolve Conflict to Save
                  </>
                ) : (
                  <>
                    {mode === 'create' ? 'Assign & Schedule' : 'Save Changes'}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
