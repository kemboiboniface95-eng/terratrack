import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  Image as ImageIcon,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ComplianceRecord,
  DispatchJob,
  DumpTicket,
  EquipmentId,
  ResourceCrew,
  ResourceEquipment,
  TicketStatus,
  WasteMaterial,
} from '../types';
import {
  exportTicketsToCSV,
  formatCurrencyExact,
  getMaterialLabel,
  getTodayStr,
} from '../utils/schedule';

interface DumpTicketsProps {
  tickets: DumpTicket[];
  compliance: ComplianceRecord[];
  jobs: DispatchJob[];
  crews: ResourceCrew[];
  equipment: ResourceEquipment[];
  initialTicketPrefill?: {
    jobId: string;
    jobTitle: string;
    material: WasteMaterial;
    estimatedTons: number;
  } | null;
  onClearPrefill: () => void;
  onAddTicket: (ticket: DumpTicket) => void;
  onUpdateTicketStatus: (id: string, status: TicketStatus) => void;
  onDeleteTicket: (id: string) => void;
  onVerifyCompliance: (id: string) => void;
  onOpenJobInField?: (crewId: DispatchJob['crewId']) => void;
}

const FACILITIES = [
  'Valley Organics Recycling',
  'Northside Inert Landfill',
  'Metro Hazardous Transfer Station',
  'Metro Recovery Park',
  'Riverbend Aggregate Yard',
];

function getStatusColor(status: TicketStatus) {
  switch (status) {
    case 'verified':
      return 'text-green-400';
    case 'pending_manifest':
      return 'text-amber-400';
    case 'flagged':
      return 'text-red-400';
  }
}

function getStatusText(status: TicketStatus) {
  switch (status) {
    case 'verified':
      return 'Verified';
    case 'pending_manifest':
      return 'Pending Manifest';
    case 'flagged':
      return 'Flagged';
  }
}

export function DumpTickets({
  tickets,
  compliance,
  jobs,
  crews,
  equipment,
  initialTicketPrefill,
  onClearPrefill,
  onAddTicket,
  onUpdateTicketStatus,
  onDeleteTicket,
  onVerifyCompliance,
  onOpenJobInField,
}: DumpTicketsProps) {
  const [section, setSection] = useState<'tickets' | 'jsa' | 'compliance'>('tickets');
  const [materialFilter, setMaterialFilter] = useState<'all' | WasteMaterial | 'flagged'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(Boolean(initialTicketPrefill));
  const [receiptTicket, setReceiptTicket] = useState<DumpTicket | null>(null);

  // Ticket modal form state
  const [ticketNumber, setTicketNumber] = useState(`WB-${Math.floor(40920 + Math.random() * 800)}`);
  const [jobId, setJobId] = useState(initialTicketPrefill?.jobId ?? jobs[0]?.id ?? '');
  const [material, setMaterial] = useState<WasteMaterial>(
    initialTicketPrefill?.material ?? 'green_waste'
  );
  const [facilityName, setFacilityName] = useState(FACILITIES[0]);
  const [vehicleId, setVehicleId] = useState<EquipmentId>('eq-tipper');
  const [driverName, setDriverName] = useState('Caleb Harris');
  const [tareTons, setTareTons] = useState(7.2);
  const [grossTons, setGrossTons] = useState(
    Number((7.2 + (initialTicketPrefill?.estimatedTons ?? 4.5)).toFixed(2))
  );
  const [tippingFee, setTippingFee] = useState(215);
  const [manifestCode, setManifestCode] = useState(
    `EPA-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`
  );
  const [status, setStatus] = useState<TicketStatus>('verified');
  const [notes, setNotes] = useState('');
  const [wasteLocateConsignmentId, setWasteLocateConsignmentId] = useState('');
  const [transporterRego, setTransporterRego] = useState('');
  const [ticketFormError, setTicketFormError] = useState<string | null>(null);

  const netTons = Math.max(0, Number((grossTons - tareTons).toFixed(2)));
  const currentMonthPrefix = getTodayStr().slice(0, 7); // YYYY-MM

  React.useEffect(() => {
    if (initialTicketPrefill) {
      setSection('tickets');
      setJobId(initialTicketPrefill.jobId);
      setMaterial(initialTicketPrefill.material);
      setGrossTons(Number((7.2 + Math.max(1, initialTicketPrefill.estimatedTons)).toFixed(2)));
      setTicketNumber(`WB-${Math.floor(40920 + Math.random() * 800)}`);
      setManifestCode(`EPA-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`);
      setModalOpen(true);
      onClearPrefill();
    }
  }, [initialTicketPrefill, onClearPrefill]);

  const jobLookup = useMemo(() => {
    const map: Record<string, DispatchJob> = {};
    for (const j of jobs) map[j.id] = j;
    return map;
  }, [jobs]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets
      .filter((t) => {
        if (materialFilter === 'all') return true;
        if (materialFilter === 'flagged') {
          return t.status === 'flagged' || t.status === 'pending_manifest';
        }
        return t.material === materialFilter;
      })
      .filter((t) => {
        if (!q) return true;
        const linkedJob = t.jobId ? jobLookup[t.jobId] : undefined;
        const safetyText = linkedJob?.jsaSignOff ? 'signed verified' : 'pending jsa';
        return (
          t.ticketNumber.toLowerCase().includes(q) ||
          t.jobTitle.toLowerCase().includes(q) ||
          t.facilityName.toLowerCase().includes(q) ||
          t.manifestCode.toLowerCase().includes(q) ||
          t.driverName.toLowerCase().includes(q) ||
          getMaterialLabel(t.material).toLowerCase().includes(q) ||
          safetyText.includes(q)
        );
      })
      .sort((a, b) => (a.date === b.date ? (a.time < b.time ? 1 : -1) : a.date < b.date ? 1 : -1));
  }, [tickets, materialFilter, searchQuery, jobLookup]);

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jobs.filter((j) => {
      if (!q) return true;
      const crewName = crews.find((c) => c.id === j.crewId)?.name ?? '';
      return (
        j.title.toLowerCase().includes(q) ||
        j.jobCode.toLowerCase().includes(q) ||
        j.clientName.toLowerCase().includes(q) ||
        crewName.toLowerCase().includes(q) ||
        (j.jsaSignOff?.signedBy.toLowerCase().includes(q) ?? false)
      );
    });
  }, [jobs, searchQuery, crews]);

  const stats = useMemo(() => {
    const monthTonnes = tickets
      .filter((t) => t.date.startsWith(currentMonthPrefix))
      .reduce((s, t) => s + t.netTons, 0);
    const totalFees = tickets.reduce((s, t) => s + t.tippingFee, 0);
    const withReceipts = tickets.filter((t) => Boolean(t.receiptPhotoUrl)).length;
    const signedJobs = jobs.filter((j) => Boolean(j.jsaSignOff)).length;
    const flaggedTickets = tickets.filter(
      (t) => t.status === 'flagged' || t.status === 'pending_manifest'
    ).length;
    const expiredDocs = compliance.filter(
      (c) => c.status === 'expired' || c.status === 'expiring_soon'
    ).length;
    return {
      monthTonnes,
      totalFees,
      withReceipts,
      signedJobs,
      totalJobs: jobs.length,
      flaggedTickets,
      expiredDocs,
    };
  }, [tickets, jobs, compliance, currentMonthPrefix]);

  const handleSubmitTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (material === 'asbestos_hazmat') {
      if (!wasteLocateConsignmentId.trim()) {
        setTicketFormError('NSW EPA WasteLocate Consignment ID is required for Asbestos Waste.');
        return;
      }
      if (!transporterRego.trim()) {
        setTicketFormError('Licensed transporter rego number is required for Asbestos Waste.');
        return;
      }
    }
    setTicketFormError(null);
    const linkedJob = jobs.find((j) => j.id === jobId);
    const newTicket: DumpTicket = {
      id: `dt-${Date.now()}`,
      ticketNumber: ticketNumber.trim() || `WB-${Date.now().toString().slice(-5)}`,
      jobId: linkedJob?.id,
      jobTitle: linkedJob?.title ?? 'Unlinked Load',
      date: getTodayStr(),
      time: new Date().toTimeString().slice(0, 5),
      material,
      facilityName,
      vehicleId,
      driverName: driverName.trim() || 'Yard Driver',
      grossTons,
      tareTons,
      netTons,
      tippingFee,
      manifestCode:
        material === 'asbestos_hazmat'
          ? wasteLocateConsignmentId.trim()
          : manifestCode.trim() || 'PENDING-DOC',
      status: manifestCode.trim() || wasteLocateConsignmentId.trim() ? status : 'flagged',
      notes: notes.trim(),
      wasteLocateConsignmentId:
        material === 'asbestos_hazmat' ? wasteLocateConsignmentId.trim() : undefined,
      transporterRego:
        material === 'asbestos_hazmat' ? transporterRego.trim().toUpperCase() : undefined,
    };
    onAddTicket(newTicket);
    setModalOpen(false);
    setNotes('');
    setWasteLocateConsignmentId('');
    setTransporterRego('');
  };

  const monthLabel = new Date().toLocaleDateString('en-AU', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* KPI summary row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-[#233043] rounded-xl bg-[#131c29] divide-y sm:divide-y-0 xl:divide-x divide-[#233043] overflow-hidden">
        <div className="px-5 py-4">
          <p className="text-xs text-slate-400">Tonnes Hauled This Month</p>
          <p
            data-testid="tonnes-this-month"
            className="mt-1 text-2xl font-bold font-mono tabular-nums text-green-400"
          >
            {stats.monthTonnes.toFixed(2)} t
          </p>
          <p className="mt-0.5 text-xs text-slate-400">{monthLabel}</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-400">Submitted Dump Tickets</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-100">
            {tickets.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            {stats.withReceipts} with receipt photo ·{' '}
            <span className="font-mono tabular-nums text-amber-400">
              {formatCurrencyExact(stats.totalFees)}
            </span>
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-400">JSA Safety Sign-Offs</p>
          <p
            data-testid="jsa-signoff-count"
            className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-100"
          >
            {stats.signedJobs} / {stats.totalJobs}
          </p>
          <p className="mt-0.5 text-xs text-amber-400">
            {stats.totalJobs - stats.signedJobs} pending crew signature
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-400">Open Compliance Flags</p>
          <p
            className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
              stats.flaggedTickets + stats.expiredDocs > 0 ? 'text-red-400' : 'text-green-400'
            }`}
          >
            {stats.flaggedTickets + stats.expiredDocs}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            {stats.flaggedTickets} manifests · {stats.expiredDocs} permits/plant
          </p>
        </div>
      </div>

      {/* Section toggle + Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#131c29] border border-[#233043] rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSection('tickets')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              section === 'tickets'
                ? 'bg-[#233043] text-amber-400'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            Dump Tickets ({tickets.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('jsa')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              section === 'jsa'
                ? 'bg-[#233043] text-amber-400'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            Safety Sign-Offs ({stats.signedJobs}/{stats.totalJobs})
          </button>
          <button
            type="button"
            onClick={() => setSection('compliance')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              section === 'compliance'
                ? 'bg-[#233043] text-amber-400'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            Equipment &amp; Licenses ({compliance.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {section === 'tickets' && (
            <button
              type="button"
              onClick={() => exportTicketsToCSV(filteredTickets)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#182334] hover:bg-[#233043] border border-[#32445e] text-xs font-medium text-slate-100 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setTicketNumber(`WB-${Math.floor(40920 + Math.random() * 800)}`);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Log Dump Ticket
          </button>
        </div>
      </div>

      {section === 'tickets' && (
        <div className="border border-[#233043] rounded-xl bg-[#131c29] overflow-hidden min-w-0 max-w-full">
          {/* Filters & search */}
          <div className="px-4 py-3 border-b border-[#233043] bg-[#0f1722] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'all', label: 'All Loads' },
                  { id: 'green_waste', label: 'Green Waste' },
                  { id: 'concrete_rubble', label: 'Concrete/Brick' },
                  { id: 'mixed_demo', label: 'Mixed Demo' },
                  { id: 'asbestos_hazmat', label: 'Asbestos Waste' },
                  { id: 'flagged', label: 'Needs Action' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMaterialFilter(f.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    materialFilter === f.id
                      ? 'bg-[#233043] text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ticket, station, material, JSA..."
                aria-label="Search dump tickets"
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#233043] bg-[#101824] text-slate-400 font-medium">
                  <th className="px-5 py-3">Ticket / Date</th>
                  <th className="px-4 py-3">Job &amp; Transfer Station</th>
                  <th className="px-4 py-3">Material</th>
                  <th className="px-4 py-3 text-right">Net Weight</th>
                  <th className="px-4 py-3">Receipt</th>
                  <th className="px-4 py-3">Safety Sign-Off</th>
                  <th className="px-4 py-3">Ticket Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1f2b3d]">
                {filteredTickets.map((t) => {
                  const linkedJob = t.jobId ? jobLookup[t.jobId] : undefined;
                  const jsaSigned = Boolean(linkedJob?.jsaSignOff);
                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-[#182334]/70 transition-colors"
                    >
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span className="font-mono font-semibold text-amber-400">
                          {t.ticketNumber}
                        </span>
                        <div className="font-mono text-[11px] text-slate-400 mt-0.5 tabular-nums">
                          {t.date} · {t.time}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 min-w-[200px]">
                        <p className="font-semibold text-slate-100">{t.jobTitle}</p>
                        <p className="text-slate-400 mt-0.5">
                          {t.facilityName} · {t.driverName}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-200 whitespace-nowrap">
                        {getMaterialLabel(t.material)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap font-semibold">
                        {t.netTons.toFixed(2)} t
                        <div className="text-[11px] text-slate-500 font-normal">
                          {formatCurrencyExact(t.tippingFee)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {t.receiptPhotoUrl ? (
                          <button
                            type="button"
                            onClick={() => setReceiptTicket(t)}
                            className="inline-flex items-center gap-1.5 text-green-400 hover:text-green-300 font-medium"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            View Photo
                          </button>
                        ) : (
                          <span className="text-slate-500">No photo</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {linkedJob ? (
                          jsaSigned ? (
                            <span className="inline-flex items-center gap-1.5 text-green-400 font-medium">
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              Signed · {linkedJob.jsaSignOff?.signedBy.split(' ')[0]}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
                              <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
                              Pending JSA
                            </span>
                          )
                        ) : (
                          <span className="text-slate-500">Unlinked</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <select
                          aria-label={`Ticket status for ${t.ticketNumber}`}
                          value={t.status}
                          onChange={(e) =>
                            onUpdateTicketStatus(t.id, e.target.value as TicketStatus)
                          }
                          className={`px-2 py-1 rounded bg-[#0b1117] border border-[#233043] text-xs font-medium ${getStatusColor(
                            t.status
                          )}`}
                        >
                          <option value="verified">Verified</option>
                          <option value="pending_manifest">Pending Manifest</option>
                          <option value="flagged">Flagged</option>
                        </select>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setReceiptTicket(t)}
                            title="View weighbridge receipt"
                            className="p-1.5 rounded-md text-slate-300 hover:text-amber-400 hover:bg-[#182334] transition-colors"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTicket(t.id)}
                            title="Delete ticket"
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-400 hover:bg-[#3f1116] transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredTickets.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-5 py-10 text-center text-slate-400">
                      No dump tickets match your search. Submit one from the Field Crew App or click &ldquo;Log Dump Ticket&rdquo;.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'jsa' && (
        <div className="border border-[#233043] rounded-xl bg-[#131c29] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#233043] bg-[#0f1722] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                Jobsite JSA Safety Sign-Off Register
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Live digital signatures captured from the Field Crew App
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search job, crew, signer..."
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="divide-y divide-[#1f2b3d]">
            {filteredJobs.map((job) => {
              const crew = crews.find((c) => c.id === job.crewId);
              const doneCount = job.checklist.filter((c) => c.checked).length;
              return (
                <div
                  key={job.id}
                  className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#182334]/40 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-amber-400 font-semibold">
                        {job.jobCode}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="font-semibold text-sm text-slate-100">
                        {job.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      {crew?.name ?? 'Unassigned'} · {job.date} · Checks:{' '}
                      <span className="font-mono tabular-nums text-slate-200">
                        {doneCount}/{job.checklist.length}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 shrink-0">
                    {job.jsaSignOff ? (
                      <>
                        <div className="rounded-lg bg-[#0b1117] border border-green-700/40 px-3 py-1.5 flex items-center gap-3">
                          <img
                            src={job.jsaSignOff.signatureDataUrl}
                            alt={`Signature for ${job.jobCode}`}
                            className="h-8 w-24 object-contain"
                          />
                          <div className="text-[11px]">
                            <p className="text-green-400 font-semibold flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Signed
                            </p>
                            <p className="text-slate-300 font-mono tabular-nums">
                              {job.jsaSignOff.signedBy} · {job.jsaSignOff.signedAt}
                            </p>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                          <ClipboardCheck className="w-4 h-4" />
                          Pending Signature
                        </span>
                        {onOpenJobInField && (
                          <button
                            type="button"
                            onClick={() => onOpenJobInField(job.crewId)}
                            className="px-3 py-1.5 rounded-lg bg-[#182334] hover:bg-[#233043] border border-[#32445e] text-xs font-medium text-slate-100 transition-colors whitespace-nowrap"
                          >
                            Open in Field App
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {section === 'compliance' && (
        /* Equipment & Licenses Compliance Registry */
        <div className="border border-[#233043] rounded-xl bg-[#131c29] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#233043] bg-[#0f1722] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                Plant Inspections, Operator Licenses &amp; Insurance
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Audit trail for heavy machinery, EPA waste transport permits, and crew certifications
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-green-400 shrink-0" />
          </div>

          <div className="divide-y divide-[#1f2b3d]">
            {compliance.map((rec) => (
              <div
                key={rec.id}
                className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#182334]/50 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-sm text-slate-100">
                      {rec.assetName}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="font-mono text-slate-400">{rec.identifier}</span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Holder: {rec.holder} · Last verified{' '}
                    <span className="font-mono tabular-nums">{rec.lastVerified}</span> ·
                    Expires{' '}
                    <span className="font-mono tabular-nums">{rec.expiryDate}</span>
                  </p>
                  <p className="text-xs text-slate-400">{rec.notes}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
                      rec.status === 'expired'
                        ? 'text-red-400'
                        : rec.status === 'expiring_soon'
                        ? 'text-amber-400'
                        : 'text-green-400'
                    }`}
                  >
                    {rec.status === 'expired' ? (
                      <>
                        <AlertOctagon className="w-3.5 h-3.5" />
                        Expired
                      </>
                    ) : rec.status === 'expiring_soon' ? (
                      <>
                        <AlertOctagon className="w-3.5 h-3.5" />
                        Expiring Soon
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Compliant
                      </>
                    )}
                  </span>

                  {rec.status !== 'valid' && (
                    <button
                      type="button"
                      onClick={() => onVerifyCompliance(rec.id)}
                      className="px-3 py-1.5 rounded-lg bg-green-700 hover:bg-green-600 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      Mark Verified
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Log Dump Ticket Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-[#131c29] border border-[#2d3d54] rounded-xl shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#233043]">
              <div>
                <h3 className="text-lg font-bold text-slate-100">
                  Log Weighbridge Dump Ticket
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Record net weight, tipping fee, and EPA manifest ID
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#182334]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitTicket} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Ticket #
                  </label>
                  <input
                    type="text"
                    required
                    value={ticketNumber}
                    onChange={(e) => setTicketNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    EPA Manifest / Cert #
                  </label>
                  <input
                    type="text"
                    value={manifestCode}
                    onChange={(e) => setManifestCode(e.target.value)}
                    placeholder="Leave blank to flag"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Linked Dispatch Job
                </label>
                <select
                  value={jobId}
                  onChange={(e) => setJobId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
                >
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.jobCode} — {j.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Waste Material
                  </label>
                  <select
                    value={material}
                    onChange={(e) => setMaterial(e.target.value as WasteMaterial)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
                  >
                    <option value="green_waste">Green Waste</option>
                    <option value="concrete_rubble">Concrete/Brick</option>
                    <option value="mixed_demo">Mixed Demo</option>
                    <option value="asbestos_hazmat">Asbestos Waste</option>
                    <option value="soil_fill">Soil &amp; Clean Fill</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Transfer Station
                  </label>
                  <select
                    value={facilityName}
                    onChange={(e) => setFacilityName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
                  >
                    {FACILITIES.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {material === 'asbestos_hazmat' && (
                <div className="p-3.5 rounded-lg bg-[#3f1116]/70 border border-red-500/70 space-y-3">
                  <p className="text-xs font-bold text-red-200 flex items-center gap-2">
                    <AlertOctagon className="w-4 h-4 text-red-400 shrink-0" />
                    Mandatory Asbestos Waste Tracking Details
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-red-100 mb-1">
                        NSW EPA WasteLocate Consignment ID *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={64}
                        value={wasteLocateConsignmentId}
                        onChange={(e) => setWasteLocateConsignmentId(e.target.value)}
                        placeholder="e.g. WL-NSW-884120"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#0b1117] border border-red-500/60 text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-red-100 mb-1">
                        Licensed Transporter Rego # *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={32}
                        value={transporterRego}
                        onChange={(e) => setTransporterRego(e.target.value.toUpperCase())}
                        placeholder="e.g. XN-44-HZ"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#0b1117] border border-red-500/60 text-slate-100"
                      />
                    </div>
                  </div>
                </div>
              )}

              {ticketFormError && (
                <p className="text-xs text-red-300 bg-[#3f1116] border border-red-600/60 rounded-lg px-3 py-2">
                  {ticketFormError}
                </p>
              )}

              <div className="grid grid-cols-3 gap-3 p-4 rounded-lg bg-[#0f1722] border border-[#233043]">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Gross (tonnes)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.05}
                    value={grossTons}
                    onChange={(e) => setGrossTons(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums rounded bg-[#0b1117] border border-[#233043] text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Tare (tonnes)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.05}
                    value={tareTons}
                    onChange={(e) => setTareTons(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums rounded bg-[#0b1117] border border-[#233043] text-slate-100"
                  />
                </div>
                <div>
                  <span className="block text-xs text-slate-400 mb-1">
                    Net Weight
                  </span>
                  <div className="px-2.5 py-1.5 text-sm font-mono font-bold tabular-nums text-green-400">
                    {netTons.toFixed(2)} t
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Tipping Fee ($)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={tippingFee}
                    onChange={(e) => setTippingFee(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Vehicle
                  </label>
                  <select
                    value={vehicleId}
                    onChange={(e) => setVehicleId(e.target.value as EquipmentId)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
                  >
                    {equipment.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.unitCode} · {eq.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TicketStatus)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
                  >
                    <option value="verified">Verified</option>
                    <option value="pending_manifest">Pending Manifest</option>
                    <option value="flagged">Flagged</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Driver
                  </label>
                  <input
                    type="text"
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Notes
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Contamination check, gate ref..."
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0b1117] border border-[#233043] text-slate-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#233043]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm text-slate-300 hover:text-slate-100 rounded-lg hover:bg-[#182334]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
                >
                  Save Dump Ticket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Weighbridge Docket & Receipt Photo Modal */}
      {receiptTicket && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReceiptTicket(null);
          }}
        >
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-[#131c29] border border-[#2d3d54] rounded-xl shadow-2xl">
            <div className="px-6 py-4 border-b border-[#233043] flex items-center justify-between">
              <span className="text-sm font-bold text-slate-100">
                Weighbridge Compliance Docket
              </span>
              <button
                type="button"
                onClick={() => setReceiptTicket(null)}
                aria-label="Close docket"
                className="p-1.5 text-slate-400 hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 font-mono text-xs text-slate-200">
              <div className="text-center pb-4 border-b border-dashed border-[#32445e]">
                <p className="text-base font-bold text-amber-400">
                  {receiptTicket.facilityName}
                </p>
                <p className="text-slate-400 mt-1">
                  Docket #{receiptTicket.ticketNumber} · {receiptTicket.date}{' '}
                  {receiptTicket.time}
                </p>
              </div>

              {receiptTicket.receiptPhotoUrl && (
                <div className="rounded-lg overflow-hidden border border-[#233043] bg-[#0b1117]">
                  <img
                    src={receiptTicket.receiptPhotoUrl}
                    alt={`Weighbridge receipt photo for ${receiptTicket.ticketNumber}`}
                    className="w-full max-h-64 object-contain"
                  />
                </div>
              )}

              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-400">Job</span>
                  <span className="text-right font-sans font-medium text-slate-100">
                    {receiptTicket.jobTitle}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Material</span>
                  <span className="text-slate-100">
                    {getMaterialLabel(receiptTicket.material)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Driver</span>
                  <span>{receiptTicket.driverName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">EPA Manifest</span>
                  <span className="text-amber-300">
                    {receiptTicket.manifestCode}
                  </span>
                </div>
                {receiptTicket.wasteLocateConsignmentId && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">WasteLocate ID</span>
                    <span className="text-red-300 font-semibold">
                      {receiptTicket.wasteLocateConsignmentId}
                    </span>
                  </div>
                )}
                {receiptTicket.transporterRego && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Transporter Rego</span>
                    <span className="text-red-300 font-semibold">
                      {receiptTicket.transporterRego}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-400">Status</span>
                  <span className={getStatusColor(receiptTicket.status)}>
                    {getStatusText(receiptTicket.status)}
                  </span>
                </div>
              </div>

              <div className="py-3 border-y border-dashed border-[#32445e] space-y-1.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-400">Gross Weight</span>
                  <span>{receiptTicket.grossTons.toFixed(2)} tonnes</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Tare Weight</span>
                  <span>{receiptTicket.tareTons.toFixed(2)} tonnes</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-green-400 pt-1">
                  <span>Net Weight</span>
                  <span>{receiptTicket.netTons.toFixed(2)} tonnes</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-amber-400 pt-1">
                  <span>Tipping Fee</span>
                  <span>{formatCurrencyExact(receiptTicket.tippingFee)}</span>
                </div>
              </div>

              {receiptTicket.notes && (
                <p className="font-sans text-slate-300 leading-relaxed">
                  {receiptTicket.notes}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 font-sans">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Docket
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <p className="pt-2 text-xs text-slate-500 text-center">
        Digital record-keeping tool only — contractor remains responsible for SafeWork &amp; EPA statutory compliance.
      </p>
    </div>
  );
}
