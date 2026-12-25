import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileCheck2,
  ImagePlus,
  Loader2,
  Lock,
  MapPin,
  PenTool,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AsbestosStatus,
  CrewId,
  DispatchJob,
  DumpTicket,
  FieldPhoto,
  JSASignOff,
  JobStatus,
  ResourceCrew,
  ResourceEquipment,
  SafetyItem,
  WasteMaterial,
} from '../types';
import {
  buildDefaultChecklist,
  formatAUD,
  formatMinutes12h,
  getAsbestosStatusLabel,
  getCategoryLabel,
  getStatusLabel,
  getTodayStr,
} from '../utils/schedule';

interface FieldCrewAppProps {
  selectedCrewId: CrewId;
  onSelectCrew: (id: CrewId) => void;
  jobs: DispatchJob[];
  crews: ResourceCrew[];
  equipment: ResourceEquipment[];
  todayStr: string;
  onUpdateJobStatus: (jobId: string, status: JobStatus) => void;
  onToggleChecklist: (jobId: string, itemId: string) => void;
  onSignJSA: (jobId: string, signOff: JSASignOff) => void;
  onClearJSA: (jobId: string) => void;
  onUpdateAsbestosCompliance: (
    jobId: string,
    payload: {
      asbestosStatus: AsbestosStatus;
      asbestosRegisterUploaded: boolean;
      asbestosRegisterName?: string;
      safeWorkNotificationNumber?: string;
    }
  ) => void;
  onSubmitDumpTicket: (ticket: DumpTicket) => void;
  onAddJobPhotos: (
    jobId: string,
    payloads: { dataUrl: string; caption: string; author: string }[]
  ) => Promise<void>;
  onDeleteJobPhoto: (jobId: string, photoId: string) => Promise<void>;
  onOpenComplianceTab: () => void;
}

interface ScannedReceiptResult {
  facilityName: string | null;
  date: string | null;
  material: WasteMaterial | null;
  netTonnes: number | null;
  grossTonnes: number | null;
  tareTonnes: number | null;
  totalTipFeeAud: number | null;
  ticketNumber: string | null;
  confidence: 'high' | 'medium' | 'low';
  notes: string | null;
}

const TRANSFER_STATIONS = [
  'Valley Organics Recycling',
  'Northside Inert Landfill',
  'Metro Recovery Park',
  'Riverbend Aggregate Yard',
  'Metro Hazardous Transfer Station',
];

const MATERIAL_OPTIONS: { id: WasteMaterial; label: string }[] = [
  { id: 'green_waste', label: 'Green Waste' },
  { id: 'concrete_rubble', label: 'Concrete/Brick' },
  { id: 'mixed_demo', label: 'Mixed Demo' },
  { id: 'asbestos_hazmat', label: 'Asbestos Waste' },
];

const ASBESTOS_STATUS_OPTIONS: { id: AsbestosStatus; label: string }[] = [
  { id: 'clear', label: 'Clear / No Asbestos' },
  { id: 'non_friable', label: 'Non-Friable Bonded' },
  { id: 'friable', label: 'Friable - Licensed Only' },
];

const PHOTO_STAGE_CHIPS = [
  'Before',
  'In Progress',
  'After Pruning',
  'Demo Complete',
  'Hazmat Area',
];

const MAX_JOB_PHOTOS = 12;

function formatPhotoTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleTimeString('en-AU', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

const MANDATORY_JSA_IDS = ['jsa-power', 'jsa-zone', 'jsa-ppe', 'jsa-dbyd'];

function getNormalizedJSAChecklist(job: DispatchJob): SafetyItem[] {
  const hasMandatoryIds = MANDATORY_JSA_IDS.every((id) =>
    job.checklist.some((item) => item.id === id)
  );
  if (hasMandatoryIds) return job.checklist;
  return buildDefaultChecklist(job.category);
}

function estimateTipFeeAud(mat: WasteMaterial, tonnes: number): number {
  const rate =
    mat === 'green_waste'
      ? 65
      : mat === 'concrete_rubble'
      ? 48
      : mat === 'asbestos_hazmat'
      ? 260
      : 145;
  return Number((Math.max(0, tonnes) * rate).toFixed(2));
}

function compressImage(
  file: File,
  maxWidth: number,
  quality: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Invalid image payload.'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(reader.result as string);
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function FieldCrewApp({
  selectedCrewId,
  onSelectCrew,
  jobs,
  crews,
  equipment,
  todayStr,
  onUpdateJobStatus,
  onToggleChecklist,
  onSignJSA,
  onClearJSA,
  onUpdateAsbestosCompliance,
  onSubmitDumpTicket,
  onAddJobPhotos,
  onDeleteJobPhoto,
  onOpenComplianceTab,
}: FieldCrewAppProps) {
  const activeCrew = useMemo(
    () => crews.find((c) => c.id === selectedCrewId) ?? crews[0],
    [crews, selectedCrewId]
  );

  const crewJobs = useMemo(
    () =>
      jobs
        .filter((j) => j.crewId === selectedCrewId && j.date === todayStr)
        .sort((a, b) => a.startMinutes - b.startMinutes),
    [jobs, selectedCrewId, todayStr]
  );

  const [activeJobId, setActiveJobId] = useState<string>(crewJobs[0]?.id ?? '');

  useEffect(() => {
    if (!crewJobs.some((j) => j.id === activeJobId)) {
      setActiveJobId(crewJobs[0]?.id ?? '');
    }
  }, [crewJobs, activeJobId]);

  const activeJob = useMemo(
    () => crewJobs.find((j) => j.id === activeJobId) ?? crewJobs[0] ?? null,
    [crewJobs, activeJobId]
  );

  const activeEquipment = activeJob
    ? equipment.find((e) => e.id === activeJob.equipmentId) ?? null
    : null;

  const isDemolition = activeJob?.category === 'demolition';
  const [safeWorkDraft, setSafeWorkDraft] = useState('');
  const registerInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSafeWorkDraft(activeJob?.safeWorkNotificationNumber ?? '');
  }, [activeJob?.id, activeJob?.safeWorkNotificationNumber]);

  // Expandable Site Progress Photos Gallery state
  const jobPhotos: FieldPhoto[] = activeJob?.photos ?? [];
  const [galleryExpanded, setGalleryExpanded] = useState<boolean>(
    () => (activeJob?.photos?.length ?? 0) > 0
  );
  const [photoStage, setPhotoStage] = useState<string>('In Progress');
  const [photoNote, setPhotoNote] = useState<string>('');
  const [uploadingPhotos, setUploadingPhotos] = useState<boolean>(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const cameraPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const libraryPhotoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setGalleryExpanded((activeJob?.photos?.length ?? 0) > 0);
    setPhotoError(null);
    setLightboxIndex(null);
    setPhotoNote('');
  }, [activeJob?.id]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight' && jobPhotos.length > 0) {
        setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % jobPhotos.length));
      } else if (e.key === 'ArrowLeft' && jobPhotos.length > 0) {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + jobPhotos.length) % jobPhotos.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, jobPhotos.length]);

  const handlePhotoFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0 || !activeJob) return;
    const files = Array.from(fileList);
    e.target.value = '';

    const remaining = MAX_JOB_PHOTOS - jobPhotos.length;
    if (remaining <= 0) {
      setPhotoError(`Maximum ${MAX_JOB_PHOTOS} progress photos attached to this job.`);
      return;
    }

    const toProcess = files.slice(0, remaining);
    const trimmedNote = photoNote.trim();
    const caption = trimmedNote ? `${photoStage} — ${trimmedNote}` : photoStage;

    setUploadingPhotos(true);
    setPhotoError(null);
    setGalleryExpanded(true);

    try {
      const payloads: { dataUrl: string; caption: string; author: string }[] = [];
      for (const file of toProcess) {
        const dataUrl = await compressImage(file, 960, 0.75);
        payloads.push({
          dataUrl,
          caption,
          author: activeCrew.lead,
        });
      }
      if (payloads.length > 0) {
        await onAddJobPhotos(activeJob.id, payloads);
      }
      if (files.length > remaining) {
        setPhotoError(
          `Attached ${remaining} photo${remaining === 1 ? '' : 's'} (limit is ${MAX_JOB_PHOTOS} per job).`
        );
      }
      setPhotoNote('');
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Could not attach progress photo.'
      );
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleRemovePhoto = async (photoId: string) => {
    if (!activeJob) return;
    setDeletingPhotoId(photoId);
    setPhotoError(null);
    try {
      await onDeleteJobPhoto(activeJob.id, photoId);
      setLightboxIndex((prev) => {
        if (prev === null) return null;
        if (jobPhotos.length <= 1) return null;
        return Math.min(prev, jobPhotos.length - 2);
      });
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Could not remove photo.'
      );
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const asbestosReady =
    !isDemolition ||
    (Boolean(activeJob?.asbestosRegisterUploaded) &&
      Boolean(activeJob?.safeWorkNotificationNumber?.trim()));

  const startJobLocked = isDemolition && !asbestosReady;

  const jsaItems = activeJob ? getNormalizedJSAChecklist(activeJob) : [];
  const allChecked = jsaItems.length > 0 && jsaItems.every((i) => i.checked);
  const checkedCount = jsaItems.filter((i) => i.checked).length;

  // Digital Signature Canvas state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const [hasSignature, setHasSignature] = useState(false);
  const [signerName, setSignerName] = useState(activeCrew.lead);

  useEffect(() => {
    setSignerName(activeCrew.lead);
  }, [activeCrew.lead]);

  const clearSignaturePad = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasSignature(false);
  };

  useEffect(() => {
    clearSignaturePad();
  }, [activeJob?.id]);

  const getCanvasPoint = (
    e: React.PointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleSigPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const pt = getCanvasPoint(e);
    if (!canvas || !pt) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handleSigPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    const pt = getCanvasPoint(e);
    if (!canvas || !pt) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    if (!hasSignature) setHasSignature(true);
  };

  const handleSigPointerUp = () => {
    isDrawingRef.current = false;
  };

  const handleConfirmJSA = () => {
    if (!activeJob || !allChecked || !hasSignature || !canvasRef.current) return;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    const timeLabel = new Date().toLocaleTimeString('en-AU', {
      hour: '2-digit',
      minute: '2-digit',
    });
    onSignJSA(activeJob.id, {
      signedBy: signerName.trim() || activeCrew.lead,
      signedAt: `${getTodayStr()} · ${timeLabel}`,
      signatureDataUrl: dataUrl,
    });
  };

  // Asbestos compliance quick handlers
  const handleAsbestosStatusChange = (status: AsbestosStatus) => {
    if (!activeJob) return;
    onUpdateAsbestosCompliance(activeJob.id, {
      asbestosStatus: status,
      asbestosRegisterUploaded: Boolean(activeJob.asbestosRegisterUploaded),
      asbestosRegisterName: activeJob.asbestosRegisterName,
      safeWorkNotificationNumber: safeWorkDraft.trim() || activeJob.safeWorkNotificationNumber,
    });
  };

  const handleRegisterFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeJob) return;
    onUpdateAsbestosCompliance(activeJob.id, {
      asbestosStatus: activeJob.asbestosStatus ?? 'clear',
      asbestosRegisterUploaded: true,
      asbestosRegisterName: file.name.slice(0, 140),
      safeWorkNotificationNumber: safeWorkDraft.trim() || activeJob.safeWorkNotificationNumber,
    });
    e.target.value = '';
  };

  const handleToggleRegisterUploaded = () => {
    if (!activeJob) return;
    const next = !activeJob.asbestosRegisterUploaded;
    onUpdateAsbestosCompliance(activeJob.id, {
      asbestosStatus: activeJob.asbestosStatus ?? 'clear',
      asbestosRegisterUploaded: next,
      asbestosRegisterName: next
        ? activeJob.asbestosRegisterName || 'Asbestos-Register-On-File.pdf'
        : undefined,
      safeWorkNotificationNumber: safeWorkDraft.trim() || activeJob.safeWorkNotificationNumber,
    });
  };

  const handleSaveSafeWorkRef = () => {
    if (!activeJob) return;
    onUpdateAsbestosCompliance(activeJob.id, {
      asbestosStatus: activeJob.asbestosStatus ?? 'clear',
      asbestosRegisterUploaded: Boolean(activeJob.asbestosRegisterUploaded),
      asbestosRegisterName: activeJob.asbestosRegisterName,
      safeWorkNotificationNumber: safeWorkDraft.trim(),
    });
  };

  // Dump Ticket & Waste Logger state (+ AI Receipt Scan)
  const [stationName, setStationName] = useState(TRANSFER_STATIONS[0]);
  const [ticketDate, setTicketDate] = useState(todayStr);
  const [material, setMaterial] = useState<WasteMaterial>('green_waste');
  const [netTonnes, setNetTonnes] = useState<string>('4.2');
  const [grossTonnes, setGrossTonnes] = useState<number | null>(null);
  const [tareTonnes, setTareTonnes] = useState<number | null>(null);
  const [tipFeeAud, setTipFeeAud] = useState<string>('273.00');
  const [scannedDocketNo, setScannedDocketNo] = useState<string | null>(null);
  const [wasteLocateId, setWasteLocateId] = useState('');
  const [transporterRego, setTransporterRego] = useState('');

  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [receiptOcrDataUrl, setReceiptOcrDataUrl] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState<string>('');
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [scanResult, setScanResult] = useState<ScannedReceiptResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [aiFilledFields, setAiFilledFields] = useState<Set<string>>(new Set());

  const [ticketError, setTicketError] = useState<string | null>(null);
  const [lastSubmittedTicket, setLastSubmittedTicket] = useState<DumpTicket | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!activeJob) return;
    const defaultMat: WasteMaterial =
      activeJob.category === 'tree'
        ? 'green_waste'
        : activeJob.category === 'demolition'
        ? activeJob.asbestosStatus === 'non_friable' || activeJob.asbestosStatus === 'friable'
          ? 'asbestos_hazmat'
          : 'concrete_rubble'
        : 'mixed_demo';
    const defaultTons = activeJob.estimatedTons > 0 ? activeJob.estimatedTons : 3.5;
    setMaterial(defaultMat);
    setNetTonnes(defaultTons.toFixed(1));
    setTipFeeAud(estimateTipFeeAud(defaultMat, defaultTons).toFixed(2));
    setTicketDate(todayStr);
    setGrossTonnes(null);
    setTareTonnes(null);
    setScannedDocketNo(null);
    setScanResult(null);
    setScanError(null);
    setAiFilledFields(new Set());
    setLastSubmittedTicket(null);
    setTicketError(null);
  }, [activeJob?.id, todayStr]);

  const runReceiptScan = async (ocrDataUrl: string) => {
    setScanningReceipt(true);
    setScanError(null);
    setScanResult(null);
    setTicketError(null);

    try {
      const response = await fetch('/api/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: ocrDataUrl }),
      });

      const body = (await response.json()) as {
        success?: boolean;
        data?: ScannedReceiptResult;
        error?: string;
      };

      if (!response.ok || !body.success || !body.data) {
        setScanError(
          body.error || 'Could not extract receipt details. Please review and enter manually.'
        );
        return;
      }

      const data = body.data;
      const filled = new Set<string>();

      if (data.facilityName) {
        setStationName(data.facilityName);
        filled.add('facilityName');
      }
      if (data.date) {
        setTicketDate(data.date);
        filled.add('date');
      }
      if (data.material) {
        setMaterial(data.material);
        filled.add('material');
      }
      if (typeof data.netTonnes === 'number' && data.netTonnes > 0) {
        setNetTonnes(data.netTonnes.toFixed(2));
        filled.add('netTonnes');
      }
      if (typeof data.grossTonnes === 'number') setGrossTonnes(data.grossTonnes);
      if (typeof data.tareTonnes === 'number') setTareTonnes(data.tareTonnes);
      if (typeof data.totalTipFeeAud === 'number' && data.totalTipFeeAud >= 0) {
        setTipFeeAud(data.totalTipFeeAud.toFixed(2));
        filled.add('totalTipFeeAud');
      } else if (typeof data.netTonnes === 'number' && data.material) {
        setTipFeeAud(estimateTipFeeAud(data.material, data.netTonnes).toFixed(2));
      }
      if (data.ticketNumber) {
        setScannedDocketNo(data.ticketNumber);
      }

      setAiFilledFields(filled);
      setScanResult(data);
    } catch {
      setScanError(
        'Network error contacting receipt scanner. Check your connection or enter values manually.'
      );
    } finally {
      setScanningReceipt(false);
    }
  };

  const handleReceiptFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const [ocrImage, storagePreview] = await Promise.all([
        compressImage(file, 1280, 0.85),
        compressImage(file, 640, 0.72),
      ]);
      setReceiptOcrDataUrl(ocrImage);
      setReceiptPreview(storagePreview);
      setReceiptName(file.name);
      setTicketError(null);
      void runReceiptScan(ocrImage);
    } catch {
      setTicketError('Could not load receipt photo. Please try another image.');
    }
    e.target.value = '';
  };

  const isAsbestosLoad = material === 'asbestos_hazmat';

  const handleSubmitTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeJob) return;

    const weight = parseFloat(netTonnes);
    const feeValue = parseFloat(tipFeeAud);

    if (!stationName.trim()) {
      setTicketError('Enter the transfer station or landfill name.');
      return;
    }
    if (Number.isNaN(weight) || weight <= 0) {
      setTicketError('Enter a valid net weight in tonnes.');
      return;
    }
    if (Number.isNaN(feeValue) || feeValue < 0) {
      setTicketError('Enter a valid tipping fee in AUD.');
      return;
    }
    if (isAsbestosLoad) {
      if (!wasteLocateId.trim()) {
        setTicketError('NSW EPA WasteLocate Consignment ID is required for Asbestos Waste.');
        return;
      }
      if (!transporterRego.trim()) {
        setTicketError('Licensed transporter rego number is required for Asbestos Waste.');
        return;
      }
    }
    setTicketError(null);

    const tare = tareTonnes ?? 7.2;
    const gross = grossTonnes ?? Number((tare + weight).toFixed(2));
    const ticketNum = scannedDocketNo || `WB-${Math.floor(41000 + Math.random() * 899)}`;

    const ticket: DumpTicket = {
      id: `dt-${Date.now()}`,
      ticketNumber: ticketNum,
      jobId: activeJob.id,
      jobTitle: activeJob.title,
      date: ticketDate || getTodayStr(),
      time: new Date().toTimeString().slice(0, 5),
      material,
      facilityName: stationName.trim(),
      vehicleId: activeJob.equipmentId,
      driverName: activeCrew.lead,
      grossTons: Number(gross.toFixed(2)),
      tareTons: Number(tare.toFixed(2)),
      netTons: Number(weight.toFixed(2)),
      tippingFee: Number(feeValue.toFixed(2)),
      manifestCode: isAsbestosLoad
        ? wasteLocateId.trim()
        : receiptPreview
        ? `WB-IMG-${Date.now().toString().slice(-4)}`
        : 'PENDING-RECEIPT',
      status: receiptPreview || isAsbestosLoad ? 'verified' : 'pending_manifest',
      notes: isAsbestosLoad
        ? `Asbestos Waste · WasteLocate: ${wasteLocateId.trim()} · Transporter Rego: ${transporterRego.trim()}`
        : scanResult
        ? `AI-scanned from weighbridge receipt (${receiptName || 'photo'}).`
        : receiptPreview
        ? `Submitted from Field Crew App with receipt photo (${receiptName}).`
        : 'Submitted from Field Crew App without receipt photo.',
      receiptPhotoUrl: receiptPreview ?? undefined,
      submittedFromField: true,
      wasteLocateConsignmentId: isAsbestosLoad ? wasteLocateId.trim() : undefined,
      transporterRego: isAsbestosLoad ? transporterRego.trim().toUpperCase() : undefined,
    };

    onSubmitDumpTicket(ticket);
    setLastSubmittedTicket(ticket);
    setReceiptPreview(null);
    setReceiptOcrDataUrl(null);
    setReceiptName('');
    setScanResult(null);
    setScanError(null);
    setScannedDocketNo(null);
    setAiFilledFields(new Set());
    if (isAsbestosLoad) {
      setWasteLocateId('');
      setTransporterRego('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Crew Switcher Bar above mobile preview */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#131c29] border border-[#233043] rounded-lg w-fit">
          {crews.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectCrew(c.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                c.id === selectedCrewId
                  ? 'bg-[#233043] text-amber-400 font-semibold'
                  : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        <p className="text-xs text-slate-400">
          Crew lead view · <span className="text-slate-200 font-medium">{activeCrew.lead}</span> ·{' '}
          {activeCrew.certification}
        </p>
      </div>

      {/* Clean Mobile Screen Container */}
      <div className="w-full max-w-[440px] mx-auto sm:rounded-[30px] sm:border-[6px] sm:border-[#1c2838] sm:shadow-[0_24px_70px_rgba(0,0,0,0.65)] bg-[#0b1117] overflow-hidden">
        {/* Mobile App Header */}
        <div className="px-5 py-4 bg-[#0f1722] border-b border-[#233043] flex items-center justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-amber-400">
              {activeCrew.shortName} · Field Crew
            </p>
            <h2 className="text-base font-bold text-slate-100 truncate">
              {activeCrew.lead}
            </h2>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
            {todayStr}
          </span>
        </div>

        {/* Mobile Scrollable Content */}
        <div className="p-4 space-y-4">
          {/* Job Selector */}
          {crewJobs.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {crewJobs.map((j) => (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => setActiveJobId(j.id)}
                  className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors min-h-[40px] ${
                    activeJob?.id === j.id
                      ? 'bg-[#182334] border-amber-500 text-amber-400'
                      : 'bg-[#131c29] border-[#233043] text-slate-300'
                  }`}
                >
                  <span className="font-mono">{j.jobCode}</span> ·{' '}
                  {formatMinutes12h(j.startMinutes)}
                </button>
              ))}
            </div>
          )}

          {!activeJob ? (
            <div className="rounded-2xl bg-[#131c29] border border-[#233043] p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-200">
                No jobs assigned today
              </p>
              <p className="text-xs text-slate-400">
                Schedule a job for {activeCrew.name} on the Dispatch Board to load its JSA and waste logger here.
              </p>
            </div>
          ) : (
            <>
              {/* Active Job Details Card */}
              <section className="rounded-2xl bg-[#131c29] border border-[#233043] p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono text-amber-400 font-semibold">
                        {activeJob.jobCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{getCategoryLabel(activeJob.category)}</span>
                    </div>
                    <h3 className="mt-1 text-lg font-bold text-slate-100 leading-snug">
                      {activeJob.title}
                    </h3>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 whitespace-nowrap ${
                      activeJob.status === 'on_site' || activeJob.status === 'completed'
                        ? 'text-green-400'
                        : activeJob.status === 'en_route'
                        ? 'text-amber-400'
                        : 'text-slate-300'
                    }`}
                  >
                    {getStatusLabel(activeJob.status)}
                  </span>
                </div>

                {activeJob.notes && (
                  <div className="rounded-xl bg-[#0f1722] border border-[#233043] px-3.5 py-2.5 space-y-1">
                    <span className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Job Description
                    </span>
                    <p className="text-sm text-slate-200 leading-relaxed">
                      {activeJob.notes}
                    </p>
                  </div>
                )}

                <div className="space-y-1.5 text-sm text-slate-300 pt-2 border-t border-[#1f2b3d]">
                  <p className="font-semibold text-slate-100">
                    {activeJob.clientName}
                  </p>
                  <p className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <span>{activeJob.address}</span>
                  </p>
                  <p className="flex items-center gap-2 font-mono text-xs sm:text-sm tabular-nums">
                    <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>
                      {formatMinutes12h(activeJob.startMinutes)} –{' '}
                      {formatMinutes12h(activeJob.endMinutes)}
                    </span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      {activeEquipment?.name} ({activeEquipment?.unitCode})
                    </span>
                  </p>
                </div>

                {/* Asbestos & Hazmat Gate (Demolition Jobs ONLY) */}
                {isDemolition && (
                  <div
                    className={`rounded-xl border p-3.5 space-y-3 ${
                      asbestosReady
                        ? 'bg-[#0c2618]/70 border-green-600/60'
                        : 'bg-[#2a170a] border-amber-500/70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <AlertTriangle
                          className={`w-4 h-4 shrink-0 ${
                            asbestosReady ? 'text-green-400' : 'text-amber-400'
                          }`}
                        />
                        <div>
                          <p className="text-xs font-bold text-slate-100">
                            Asbestos &amp; Hazmat Clearance
                          </p>
                          <p className="text-[11px] text-slate-300">
                            Status: {getAsbestosStatusLabel(activeJob.asbestosStatus)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold ${
                          asbestosReady ? 'text-green-300' : 'text-amber-300'
                        }`}
                      >
                        {asbestosReady ? 'Cleared' : 'Locked'}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="field-asbestos-status"
                        className="block text-[11px] font-medium text-slate-300"
                      >
                        Asbestos Status
                      </label>
                      <select
                        id="field-asbestos-status"
                        value={activeJob.asbestosStatus ?? 'clear'}
                        onChange={(e) =>
                          handleAsbestosStatusChange(e.target.value as AsbestosStatus)
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#0b1117] border border-[#233043] text-xs text-slate-100"
                      >
                        {ASBESTOS_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Asbestos Register / Survey Upload Gate */}
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-slate-300">
                        Asbestos Register / Survey
                      </span>
                      <input
                        ref={registerInputRef}
                        type="file"
                        accept=".pdf,image/*"
                        onChange={handleRegisterFileSelected}
                        className="hidden"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleToggleRegisterUploaded}
                          className={`flex-1 min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                            activeJob.asbestosRegisterUploaded
                              ? 'bg-[#0c2618] border-green-500/70 text-green-300'
                              : 'bg-[#0b1117] border-[#32445e] text-slate-200 hover:bg-[#182334]'
                          }`}
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          {activeJob.asbestosRegisterUploaded
                            ? 'Register Uploaded'
                            : 'Mark Register Uploaded'}
                        </button>
                        <button
                          type="button"
                          onClick={() => registerInputRef.current?.click()}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0b1117] hover:bg-[#182334] border border-[#32445e] text-xs text-amber-400 font-medium whitespace-nowrap"
                        >
                          Attach
                        </button>
                      </div>
                      {activeJob.asbestosRegisterName && (
                        <p className="text-[11px] text-green-300/90 truncate">
                          File: {activeJob.asbestosRegisterName}
                        </p>
                      )}
                    </div>

                    {/* SafeWork Notification Number Gate */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="field-safework-num"
                        className="block text-[11px] font-medium text-slate-300"
                      >
                        SafeWork Notification Number
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="field-safework-num"
                          type="text"
                          value={safeWorkDraft}
                          onChange={(e) => setSafeWorkDraft(e.target.value)}
                          placeholder="e.g. SW-NSW-2026-4418"
                          maxLength={64}
                          className="flex-1 px-3 py-2 min-h-[40px] rounded-lg bg-[#0b1117] border border-[#233043] text-xs font-mono text-slate-100 placeholder:text-slate-500"
                        />
                        <button
                          type="button"
                          onClick={handleSaveSafeWorkRef}
                          disabled={!safeWorkDraft.trim()}
                          className="min-h-[40px] px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-semibold whitespace-nowrap"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Touch-friendly job status bar with Start Job lock for demolition */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onUpdateJobStatus(activeJob.id, 'en_route')}
                    className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors ${
                      activeJob.status === 'en_route'
                        ? 'bg-amber-500 border-amber-400 text-slate-950'
                        : 'bg-[#0f1722] border-[#233043] text-slate-200 hover:bg-[#182334]'
                    }`}
                  >
                    En Route
                  </button>

                  <button
                    type="button"
                    disabled={startJobLocked}
                    onClick={() => onUpdateJobStatus(activeJob.id, 'on_site')}
                    title={
                      startJobLocked
                        ? 'Upload Asbestos Register & enter SafeWork Notification Number to unlock Start Job'
                        : 'Start Job on site'
                    }
                    className={`min-h-[44px] px-2 rounded-xl border text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1 ${
                      startJobLocked
                        ? 'bg-[#182334] border-[#32445e] text-slate-500 cursor-not-allowed'
                        : activeJob.status === 'on_site'
                        ? 'bg-amber-500 border-amber-400 text-slate-950'
                        : 'bg-[#0f1722] border-[#233043] text-slate-200 hover:bg-[#182334]'
                    }`}
                  >
                    {startJobLocked && <Lock className="w-3.5 h-3.5 shrink-0" />}
                    <span>{isDemolition ? 'Start Job' : 'On Site'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateJobStatus(activeJob.id, 'completed')}
                    className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors ${
                      activeJob.status === 'completed'
                        ? 'bg-[#0c2618] border-green-500 text-green-300'
                        : 'bg-[#0f1722] border-[#233043] text-slate-200 hover:bg-[#182334]'
                    }`}
                  >
                    Complete
                  </button>
                </div>

                {startJobLocked && (
                  <p className="text-[11px] text-amber-300 leading-relaxed">
                    Start Job is locked until an Asbestos Register / Survey is marked uploaded and a SafeWork Notification Number is saved above.
                  </p>
                )}
              </section>

              {/* CARD 1: Mandatory JSA Safety Checklist + Digital Signature */}
              <section className="rounded-2xl bg-[#131c29] border border-[#233043] p-4 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <ClipboardCheck className="w-5 h-5 text-green-400 shrink-0" />
                    <div>
                      <h4 className="text-sm font-bold text-slate-100">
                        1. Mandatory JSA Safety Checklist
                      </h4>
                      <p className="text-xs text-slate-400">
                        All 4 checks and signature required
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                      activeJob.jsaSignOff
                        ? 'text-green-400'
                        : checkedCount === jsaItems.length
                        ? 'text-amber-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {checkedCount}/{jsaItems.length}
                  </span>
                </div>

                <ul className="space-y-2">
                  {jsaItems.map((item) => (
                    <li key={item.id}>
                      <label
                        className={`flex items-center gap-3 px-3.5 py-3 min-h-[48px] rounded-xl border cursor-pointer transition-colors ${
                          item.checked
                            ? 'bg-[#0c2618]/80 border-green-600/60'
                            : 'bg-[#0f1722] border-[#233043] hover:border-[#32445e]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={() => onToggleChecklist(activeJob.id, item.id)}
                          className="w-5 h-5 accent-green-500 shrink-0 rounded"
                        />
                        <span
                          className={`text-sm font-medium leading-snug ${
                            item.checked ? 'text-green-200' : 'text-slate-100'
                          }`}
                        >
                          {item.label}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>

                {activeJob.jsaSignOff ? (
                  <div className="rounded-xl bg-[#0c2618] border border-green-500/70 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-green-300">
                        <ShieldCheck className="w-4 h-4" />
                        JSA Signed &amp; Verified
                      </span>
                      <button
                        type="button"
                        onClick={() => onClearJSA(activeJob.id)}
                        className="text-xs text-slate-300 hover:text-white underline"
                      >
                        Re-sign
                      </button>
                    </div>
                    <div className="rounded-lg bg-[#0b1117] border border-green-700/40 p-2 flex items-center justify-center">
                      <img
                        src={activeJob.jsaSignOff.signatureDataUrl}
                        alt={`Digital signature by ${activeJob.jsaSignOff.signedBy}`}
                        className="h-14 w-auto object-contain"
                      />
                    </div>
                    <p className="text-[11px] font-mono text-green-200/90 tabular-nums">
                      Signed by {activeJob.jsaSignOff.signedBy} ·{' '}
                      {activeJob.jsaSignOff.signedAt}
                    </p>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-[#1f2b3d] space-y-3">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="jsa-signer-name"
                        className="text-xs font-semibold text-slate-200 flex items-center gap-1.5"
                      >
                        <PenTool className="w-3.5 h-3.5 text-amber-400" />
                        Digital Signature Confirmation
                      </label>
                      <button
                        type="button"
                        onClick={clearSignaturePad}
                        className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Clear
                      </button>
                    </div>

                    <input
                      id="jsa-signer-name"
                      type="text"
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      placeholder="Crew lead full name"
                      className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl bg-[#0b1117] border border-[#233043] text-sm text-slate-100"
                    />

                    <div className="relative rounded-xl bg-[#0b1117] border border-dashed border-[#32445e] overflow-hidden">
                      <canvas
                        ref={canvasRef}
                        width={420}
                        height={130}
                        onPointerDown={handleSigPointerDown}
                        onPointerMove={handleSigPointerMove}
                        onPointerUp={handleSigPointerUp}
                        onPointerLeave={handleSigPointerUp}
                        className="w-full h-[118px] touch-none cursor-crosshair block"
                      />
                      {!hasSignature && (
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-500">
                          Sign here with finger or mouse
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleConfirmJSA}
                      disabled={!allChecked || !hasSignature}
                      className={`w-full min-h-[48px] rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2 ${
                        allChecked && hasSignature
                          ? 'bg-green-600 hover:bg-green-500 text-white'
                          : 'bg-[#182334] text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {!allChecked
                        ? `Complete All 4 Checks (${checkedCount}/4)`
                        : !hasSignature
                        ? 'Add Signature to Confirm JSA'
                        : 'Confirm & Sign JSA'}
                    </button>
                  </div>
                )}
              </section>

              {/* CARD 2: Dump Ticket & Waste Logger with AI Receipt Scanning */}
              <section className="rounded-2xl bg-[#131c29] border border-[#233043] p-4 space-y-4">
                <div className="flex items-center gap-2.5">
                  <Truck className="w-5 h-5 text-amber-400 shrink-0" />
                  <div>
                    <h4 className="text-sm font-bold text-slate-100">
                      2. Dump Ticket &amp; Waste Logger
                    </h4>
                    <p className="text-xs text-slate-400">
                      Snap a weighbridge receipt to auto-fill &amp; confirm
                    </p>
                  </div>
                </div>

                {lastSubmittedTicket && (
                  <div className="rounded-xl bg-[#0c2618] border border-green-500/60 p-3 text-xs text-green-200 space-y-2">
                    <div className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-green-400 shrink-0" />
                      <span>
                        Ticket {lastSubmittedTicket.ticketNumber} logged (
                        {lastSubmittedTicket.netTons.toFixed(2)} t ·{' '}
                        {formatAUD(lastSubmittedTicket.tippingFee)})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenComplianceTab}
                      className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 font-semibold"
                    >
                      View in Dump Tickets &amp; Compliance
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <form onSubmit={handleSubmitTicket} className="space-y-3.5">
                  {/* Prominent Receipt Photo Scan Zone */}
                  <div className="space-y-2">
                    <input
                      ref={receiptInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleReceiptFileChange}
                      className="hidden"
                    />

                    {receiptPreview ? (
                      <div className="rounded-xl bg-[#0f1722] border border-[#2d3f56] p-2.5 space-y-2.5">
                        <div className="aspect-[16/9] w-full rounded-lg overflow-hidden bg-[#0b1117] relative">
                          <img
                            src={receiptPreview}
                            alt="Uploaded weighbridge receipt preview"
                            className="w-full h-full object-cover"
                          />
                          {scanningReceipt && (
                            <div className="absolute inset-0 bg-[#0b1117]/80 flex flex-col items-center justify-center gap-2 text-xs text-amber-300 font-semibold">
                              <Loader2 className="w-6 h-6 animate-spin" />
                              <span>Scanning weighbridge receipt...</span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-300 truncate">
                            {receiptName || 'Receipt attached'}
                          </span>
                          <div className="flex items-center gap-2.5 shrink-0">
                            {receiptOcrDataUrl && !scanningReceipt && (
                              <button
                                type="button"
                                onClick={() => void runReceiptScan(receiptOcrDataUrl)}
                                className="inline-flex items-center gap-1 text-green-400 hover:text-green-300 font-medium"
                              >
                                <ScanLine className="w-3.5 h-3.5" />
                                Re-scan
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => receiptInputRef.current?.click()}
                              className="text-amber-400 hover:text-amber-300 font-medium"
                            >
                              Replace
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReceiptPreview(null);
                                setReceiptOcrDataUrl(null);
                                setReceiptName('');
                                setScanResult(null);
                                setScanError(null);
                                setAiFilledFields(new Set());
                              }}
                              aria-label="Remove receipt photo"
                              className="text-red-400 hover:text-red-300"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {scanResult && !scanningReceipt && (
                          <div className="rounded-lg bg-[#0c2618] border border-green-600/60 px-3 py-2 text-xs text-green-200 space-y-1">
                            <div className="flex items-center justify-between gap-2 font-semibold">
                              <span className="inline-flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 text-green-400" />
                                Receipt scanned ({aiFilledFields.size} fields pre-filled)
                              </span>
                              <span className="font-mono text-[11px] uppercase text-green-300">
                                {scanResult.confidence}
                              </span>
                            </div>
                            <p className="text-[11px] text-green-200/85">
                              Review the highlighted fields below and tap once to confirm &amp; save.
                            </p>
                            {scanResult.notes && (
                              <p className="text-[11px] text-slate-300">{scanResult.notes}</p>
                            )}
                          </div>
                        )}

                        {scanError && !scanningReceipt && (
                          <div className="rounded-lg bg-[#3f1116] border border-red-700/60 px-3 py-2 text-xs text-red-200 leading-relaxed">
                            {scanError}
                          </div>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => receiptInputRef.current?.click()}
                        className="w-full min-h-[60px] px-4 py-3 rounded-xl border border-dashed border-amber-500/60 bg-amber-500/10 hover:bg-amber-500/15 text-slate-100 transition-colors flex items-center justify-center gap-2.5 text-xs font-semibold"
                      >
                        <Camera className="w-4 h-4 text-amber-400" />
                        <span>Scan Weighbridge Receipt Photo</span>
                        <Upload className="w-3.5 h-3.5 text-amber-300" />
                      </button>
                    )}
                  </div>

                  {/* Facility Name */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="field-station"
                        className="text-xs font-medium text-slate-300"
                      >
                        Facility / Transfer Station
                      </label>
                      {aiFilledFields.has('facilityName') && (
                        <span className="text-[11px] font-medium text-green-400">
                          Auto-filled
                        </span>
                      )}
                    </div>
                    <input
                      id="field-station"
                      type="text"
                      list="transfer-station-list"
                      value={stationName}
                      onChange={(e) => setStationName(e.target.value)}
                      placeholder="e.g. Metro Recovery Park"
                      className={`w-full px-3.5 py-2.5 min-h-[44px] rounded-xl bg-[#0b1117] border text-sm text-slate-100 placeholder:text-slate-500 ${
                        aiFilledFields.has('facilityName')
                          ? 'border-green-500/70'
                          : 'border-[#233043]'
                      }`}
                    />
                    <datalist id="transfer-station-list">
                      {TRANSFER_STATIONS.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </div>

                  {/* Date & Ticket # */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="field-ticket-date"
                          className="text-xs font-medium text-slate-300"
                        >
                          Date
                        </label>
                        {aiFilledFields.has('date') && (
                          <span className="text-[11px] font-medium text-green-400">
                            Auto-filled
                          </span>
                        )}
                      </div>
                      <input
                        id="field-ticket-date"
                        type="date"
                        value={ticketDate}
                        onChange={(e) => setTicketDate(e.target.value)}
                        className={`w-full px-3 py-2.5 min-h-[44px] rounded-xl bg-[#0b1117] border text-xs font-mono text-slate-100 ${
                          aiFilledFields.has('date')
                            ? 'border-green-500/70'
                            : 'border-[#233043]'
                        }`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="field-docket-no"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Docket # (opt)
                      </label>
                      <input
                        id="field-docket-no"
                        type="text"
                        value={scannedDocketNo ?? ''}
                        onChange={(e) => setScannedDocketNo(e.target.value || null)}
                        placeholder="Auto if blank"
                        className="w-full px-3 py-2.5 min-h-[44px] rounded-xl bg-[#0b1117] border border-[#233043] text-xs font-mono text-slate-100 placeholder:text-slate-500"
                      />
                    </div>
                  </div>

                  {/* Material Type (4 options including Asbestos Waste) */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-slate-300">
                        Material Type
                      </label>
                      {aiFilledFields.has('material') && (
                        <span className="text-[11px] font-medium text-green-400">
                          Auto-filled
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {MATERIAL_OPTIONS.map((opt) => {
                        const selected = material === opt.id;
                        const isAsb = opt.id === 'asbestos_hazmat';
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setMaterial(opt.id);
                              const tons = parseFloat(netTonnes);
                              if (!Number.isNaN(tons) && tons > 0 && !aiFilledFields.has('totalTipFeeAud')) {
                                setTipFeeAud(estimateTipFeeAud(opt.id, tons).toFixed(2));
                              }
                            }}
                            className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors leading-tight ${
                              selected
                                ? isAsb
                                  ? 'bg-red-600 border-red-400 text-white'
                                  : 'bg-amber-500 border-amber-400 text-slate-950'
                                : 'bg-[#0f1722] border-[#233043] text-slate-200 hover:bg-[#182334]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Asbestos Waste Mandatory NSW EPA WasteLocate & Rego Fields */}
                  {isAsbestosLoad && (
                    <div className="rounded-xl bg-[#3f1116]/70 border border-red-500/70 p-3.5 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-bold text-red-200">
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                        <span>Asbestos Waste Tracking Required</span>
                      </div>
                      <div>
                        <label
                          htmlFor="field-wastelocate"
                          className="block text-[11px] font-medium text-red-100 mb-1"
                        >
                          NSW EPA WasteLocate Consignment ID *
                        </label>
                        <input
                          id="field-wastelocate"
                          type="text"
                          required={isAsbestosLoad}
                          maxLength={64}
                          value={wasteLocateId}
                          onChange={(e) => setWasteLocateId(e.target.value)}
                          placeholder="e.g. WL-NSW-884120"
                          className="w-full px-3 py-2 min-h-[42px] rounded-lg bg-[#0b1117] border border-red-500/60 text-xs font-mono text-slate-100 placeholder:text-slate-500"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="field-transporter-rego"
                          className="block text-[11px] font-medium text-red-100 mb-1"
                        >
                          Licensed Transporter Rego Number *
                        </label>
                        <input
                          id="field-transporter-rego"
                          type="text"
                          required={isAsbestosLoad}
                          maxLength={32}
                          value={transporterRego}
                          onChange={(e) => setTransporterRego(e.target.value.toUpperCase())}
                          placeholder="e.g. XN-44-HZ"
                          className="w-full px-3 py-2 min-h-[42px] rounded-lg bg-[#0b1117] border border-red-500/60 text-xs font-mono text-slate-100 placeholder:text-slate-500"
                        />
                      </div>
                    </div>
                  )}

                  {/* Net Tonnes & Total Tip Fee ($ AUD) */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="field-net-tonnes"
                          className="text-xs font-medium text-slate-300"
                        >
                          Net Tonnes
                        </label>
                        {aiFilledFields.has('netTonnes') && (
                          <span className="text-[11px] font-medium text-green-400">
                            Auto-filled
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          id="field-net-tonnes"
                          type="number"
                          min={0.01}
                          step={0.01}
                          value={netTonnes}
                          onChange={(e) => setNetTonnes(e.target.value)}
                          placeholder="0.00"
                          className={`w-full px-3 py-2.5 pr-9 min-h-[44px] rounded-xl bg-[#0b1117] border text-sm font-mono font-bold tabular-nums text-slate-100 ${
                            aiFilledFields.has('netTonnes')
                              ? 'border-green-500/70'
                              : 'border-[#233043]'
                          }`}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                          t
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="field-tip-fee"
                          className="text-xs font-medium text-slate-300"
                        >
                          Tip Fee ($ AUD)
                        </label>
                        {aiFilledFields.has('totalTipFeeAud') && (
                          <span className="text-[11px] font-medium text-green-400">
                            Auto-filled
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                          $
                        </span>
                        <input
                          id="field-tip-fee"
                          type="number"
                          min={0}
                          step={0.01}
                          value={tipFeeAud}
                          onChange={(e) => setTipFeeAud(e.target.value)}
                          placeholder="0.00"
                          className={`w-full pl-6 pr-3 py-2.5 min-h-[44px] rounded-xl bg-[#0b1117] border text-sm font-mono font-bold tabular-nums text-amber-300 ${
                            aiFilledFields.has('totalTipFeeAud')
                              ? 'border-green-500/70'
                              : 'border-[#233043]'
                          }`}
                        />
                      </div>
                    </div>
                  </div>

                  {ticketError && (
                    <p className="text-xs text-red-300 bg-[#3f1116] border border-red-600/60 rounded-lg px-3 py-2">
                      {ticketError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={scanningReceipt}
                    className={`w-full min-h-[48px] rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2 disabled:opacity-60 ${
                      scanResult
                        ? 'bg-green-600 hover:bg-green-500 text-white'
                        : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {scanResult
                      ? `Confirm & Submit (${parseFloat(netTonnes || '0').toFixed(2)} t · ${formatAUD(parseFloat(tipFeeAud || '0'))})`
                      : 'Submit Dump Ticket'}
                  </button>
                </form>
              </section>

              {/* Card 3: Expandable Site Progress Photos Gallery */}
              <section
                className="bg-[#0f1722] border border-[#233043] rounded-2xl overflow-hidden"
                aria-label="Site progress photos"
              >
                <button
                  type="button"
                  onClick={() => setGalleryExpanded((prev) => !prev)}
                  aria-expanded={galleryExpanded}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#131c29] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-green-950/60 border border-green-500/40 text-green-400 flex items-center justify-center shrink-0">
                      <Camera className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h5 className="text-sm font-display font-bold text-slate-100 truncate">
                        3. Site Progress Photos
                      </h5>
                      <p className="text-[11px] text-slate-400 truncate">
                        Tree pruning &amp; demolition daily photo log
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded border ${
                        jobPhotos.length > 0
                          ? 'bg-green-950/60 border-green-500/40 text-green-300'
                          : 'bg-[#131c29] border-[#233043] text-slate-400'
                      }`}
                    >
                      {jobPhotos.length}/{MAX_JOB_PHOTOS}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                        galleryExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {galleryExpanded && (
                  <div className="border-t border-[#1e293b] p-4 space-y-3.5">
                    {/* Stage selector chips */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 block">
                        Progress Stage
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {PHOTO_STAGE_CHIPS.map((stage) => {
                          const selected = photoStage === stage;
                          return (
                            <button
                              key={stage}
                              type="button"
                              onClick={() => setPhotoStage(stage)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                                selected
                                  ? 'bg-green-600/20 border-green-500/70 text-green-300'
                                  : 'bg-[#0b1117] border-[#233043] text-slate-300 hover:border-slate-500'
                              }`}
                            >
                              {stage}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Optional caption input */}
                    <div>
                      <label
                        htmlFor="field-photo-note"
                        className="text-[11px] font-medium text-slate-400 block mb-1"
                      >
                        Caption Note (optional)
                      </label>
                      <input
                        id="field-photo-note"
                        type="text"
                        maxLength={100}
                        value={photoNote}
                        onChange={(e) => setPhotoNote(e.target.value)}
                        placeholder="e.g., East boundary canopy cleared"
                        className="w-full px-3 py-2 min-h-[40px] rounded-xl bg-[#0b1117] border border-[#233043] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-green-500/70"
                      />
                    </div>

                    {/* Hidden inputs for camera capture & multi-file upload */}
                    <input
                      ref={cameraPhotoInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => void handlePhotoFilesSelected(e)}
                      className="hidden"
                      aria-label="Take progress photo with camera"
                    />
                    <input
                      ref={libraryPhotoInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => void handlePhotoFilesSelected(e)}
                      className="hidden"
                      aria-label="Upload progress photos from library"
                    />

                    {/* Capture & Upload buttons */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={uploadingPhotos || jobPhotos.length >= MAX_JOB_PHOTOS}
                        onClick={() => cameraPhotoInputRef.current?.click()}
                        className="min-h-[44px] px-3 py-2 rounded-xl bg-green-600 hover:bg-green-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        {uploadingPhotos ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Camera className="w-4 h-4" />
                        )}
                        Take Photo
                      </button>
                      <button
                        type="button"
                        disabled={uploadingPhotos || jobPhotos.length >= MAX_JOB_PHOTOS}
                        onClick={() => libraryPhotoInputRef.current?.click()}
                        className="min-h-[44px] px-3 py-2 rounded-xl bg-[#131c29] hover:bg-[#1a2636] border border-[#233043] text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <ImagePlus className="w-4 h-4 text-amber-400" />
                        Upload Photos
                      </button>
                    </div>

                    {photoError && (
                      <p className="text-xs text-red-300 bg-[#3f1116] border border-red-600/60 rounded-lg px-3 py-2">
                        {photoError}
                      </p>
                    )}

                    {/* Thumbnail gallery grid */}
                    {jobPhotos.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#2c3b52] bg-[#0b1117]/60 px-4 py-6 text-center">
                        <Camera className="w-6 h-6 text-slate-500 mx-auto mb-2" />
                        <p className="text-xs font-medium text-slate-300">
                          No site photos attached yet
                        </p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          Attach Before, In Progress, or After photos directly to this daily job report.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5">
                        {jobPhotos.map((photo, idx) => (
                          <div
                            key={photo.id}
                            className="group relative rounded-xl overflow-hidden bg-[#0b1117] border border-[#233043] flex flex-col"
                          >
                            <button
                              type="button"
                              onClick={() => setLightboxIndex(idx)}
                              className="relative aspect-[4/3] w-full overflow-hidden bg-black/40 focus:outline-none focus:ring-2 focus:ring-green-500"
                              aria-label={`Open photo: ${photo.caption}`}
                            >
                              <img
                                src={photo.url}
                                alt={photo.caption}
                                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                              />
                            </button>
                            <button
                              type="button"
                              disabled={deletingPhotoId === photo.id}
                              onClick={() => void handleRemovePhoto(photo.id)}
                              aria-label={`Delete photo: ${photo.caption}`}
                              className="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-[#0b1117]/85 hover:bg-red-600/90 border border-[#233043] text-slate-200 hover:text-white flex items-center justify-center transition-colors disabled:opacity-50"
                            >
                              {deletingPhotoId === photo.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <div className="px-2.5 py-2 space-y-0.5">
                              <p className="text-[11px] font-semibold text-slate-100 truncate">
                                {photo.caption}
                              </p>
                              <p className="text-[10px] font-mono text-slate-400 truncate">
                                {formatPhotoTime(photo.timestamp)} · {photo.author}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>

              <p className="px-2 pb-2 text-[11px] text-slate-500 text-center leading-relaxed">
                Digital record-keeping tool only — contractor remains responsible for SafeWork &amp; EPA statutory compliance.
              </p>
            </>
          )}
        </div>
      </div>

      {/* Photo Lightbox Preview Modal */}
      {lightboxIndex !== null && jobPhotos[lightboxIndex] && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Site progress photo preview"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            className="relative w-full max-w-2xl bg-[#0f1722] border border-[#233043] rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#1e293b] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-display font-bold text-slate-100 truncate">
                  {jobPhotos[lightboxIndex].caption}
                </p>
                <p className="text-[11px] font-mono text-slate-400 truncate">
                  Photo {lightboxIndex + 1} of {jobPhotos.length} ·{' '}
                  {formatPhotoTime(jobPhotos[lightboxIndex].timestamp)} ·{' '}
                  {jobPhotos[lightboxIndex].author}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={deletingPhotoId === jobPhotos[lightboxIndex].id}
                  onClick={() => void handleRemovePhoto(jobPhotos[lightboxIndex].id)}
                  className="p-2 rounded-lg bg-[#131c29] hover:bg-red-600/80 border border-[#233043] text-slate-300 hover:text-white transition-colors"
                  aria-label="Delete current photo"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxIndex(null)}
                  className="p-2 rounded-lg bg-[#131c29] hover:bg-[#1e293b] border border-[#233043] text-slate-300 hover:text-white transition-colors"
                  aria-label="Close photo preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="relative bg-black flex items-center justify-center max-h-[70vh]">
              <img
                src={jobPhotos[lightboxIndex].url}
                alt={jobPhotos[lightboxIndex].caption}
                className="w-full max-h-[70vh] object-contain"
              />
              {jobPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex(
                        (lightboxIndex - 1 + jobPhotos.length) % jobPhotos.length
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#0b1117]/80 hover:bg-[#0b1117] border border-[#233043] text-white flex items-center justify-center"
                    aria-label="Previous photo"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex((lightboxIndex + 1) % jobPhotos.length)
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#0b1117]/80 hover:bg-[#0b1117] border border-[#233043] text-white flex items-center justify-center"
                    aria-label="Next photo"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
