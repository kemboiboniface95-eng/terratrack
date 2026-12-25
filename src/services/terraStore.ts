import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadString } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import {
  createInitialCompliance,
  createInitialJobs,
  createInitialQuotes,
  createInitialTickets,
} from '../data/seed';
import type {
  BillingInterval,
  ComplianceRecord,
  DispatchJob,
  DumpTicket,
  FieldPhoto,
  JSASignOff,
  JobCategory,
  JobLead,
  JobStatus,
  LeadStatus,
  LeadTimeline,
  OrganizationProfile,
  PayIdPayment,
  PayIdPaymentStatus,
  PaymentMethod,
  PlanId,
  PlanStatus,
  PrimaryTrade,
  SafetyItem,
  SavedQuote,
  TicketStatus,
} from '../types';
import { PAYID_CONFIG, TRIAL_DAYS } from '../data/billing';

export type { OrganizationProfile };

function getTrialEndDateStr(days = TRIAL_DAYS): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const QUERY_LIMIT = 100;

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}

function clampStr(raw: string | undefined, maxLen: number, fallback = ''): string {
  const str = typeof raw === 'string' ? raw.trim() : fallback;
  return str.slice(0, maxLen);
}

function clampNum(raw: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
  return Math.min(max, Math.max(min, n));
}

function safeDateStr(raw: string | undefined): string {
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function safeTimeStr(raw: string | undefined): string {
  if (typeof raw === 'string' && /^\d{2}:\d{2}$/.test(raw)) return raw;
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function compactJsaSignOff(signOff: JSASignOff): JSASignOff {
  return {
    signedBy: clampStr(signOff.signedBy, 120, 'Crew Lead') || 'Crew Lead',
    signedAt: clampStr(signOff.signedAt, 64, new Date().toISOString()) || new Date().toISOString(),
    signatureDataUrl: signOff.signatureDataUrl.slice(0, 120000),
  };
}

function serializeJobCreate(ownerUid: string, job: DispatchJob) {
  const startMinutes = clampNum(job.startMinutes, 0, 1439, 480);
  const endMinutes = clampNum(job.endMinutes, startMinutes + 1, 1440, Math.min(1440, startMinutes + 60));

  const payload: Record<string, unknown> = {
    ownerUid,
    jobCode: sanitizeId(job.jobCode, 'TT'),
    title: clampStr(job.title, 140, 'Untitled Job') || 'Untitled Job',
    clientName: clampStr(job.clientName, 120, 'Walk-in Client') || 'Walk-in Client',
    address: clampStr(job.address, 240, 'Pending address') || 'Pending address',
    category: job.category,
    date: safeDateStr(job.date),
    startMinutes,
    endMinutes,
    crewId: job.crewId,
    equipmentId: job.equipmentId,
    status: job.status,
    estimatedTons: clampNum(job.estimatedTons, 0, 10000, 0),
    quoteValue: clampNum(job.quoteValue, 0, 10000000, 0),
    notes: clampStr(job.notes, 2000, ''),
    checklist: job.checklist.slice(0, 12).map((item) => ({
      id: sanitizeId(item.id, 'jsa'),
      label: clampStr(item.label, 160, 'Safety check'),
      category: item.category,
      checked: Boolean(item.checked),
    })),
    loggedSeconds: clampNum(job.loggedSeconds, 0, 10000000, 0),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (job.sourceQuoteId) {
    payload.sourceQuoteId = sanitizeId(job.sourceQuoteId, 'qt');
  }
  if (job.jsaSignOff?.signatureDataUrl) {
    payload.jsaSignOff = compactJsaSignOff(job.jsaSignOff);
  }
  if (job.asbestosStatus) {
    payload.asbestosStatus = job.asbestosStatus;
  }
  if (typeof job.asbestosRegisterUploaded === 'boolean') {
    payload.asbestosRegisterUploaded = job.asbestosRegisterUploaded;
  }
  if (job.asbestosRegisterName) {
    payload.asbestosRegisterName = clampStr(job.asbestosRegisterName, 160, '');
  }
  if (job.safeWorkNotificationNumber) {
    payload.safeWorkNotificationNumber = clampStr(job.safeWorkNotificationNumber, 64, '');
  }
  if (Array.isArray(job.photos) && job.photos.length > 0) {
    payload.photos = job.photos.slice(0, 12).map((p) => ({
      id: sanitizeId(p.id, 'photo'),
      url: String(p.url ?? '').slice(0, 65000),
      caption: clampStr(p.caption, 140, 'Site progress photo'),
      timestamp: clampStr(p.timestamp, 40, new Date().toISOString()),
      author: clampStr(p.author, 80, 'Crew Lead'),
    }));
  }
  return payload;
}

function serializeQuoteCreate(ownerUid: string, quote: SavedQuote) {
  const payload: Record<string, unknown> = {
    ownerUid,
    quoteCode: sanitizeId(quote.quoteCode, 'QT'),
    presetId: clampStr(quote.presetId, 128, 'satellite-map'),
    clientName: clampStr(quote.clientName, 120, 'Prospect') || 'Prospect',
    address: clampStr(quote.address, 240, 'Satellite site') || 'Satellite site',
    title: clampStr(quote.title, 140, 'Site Quote') || 'Site Quote',
    category: quote.category,
    subtotal: clampNum(quote.subtotal, 0, 50000000, 0),
    mobilizationFee: clampNum(quote.mobilizationFee, 0, 1000000, 0),
    tippingFee: clampNum(quote.tippingFee, 0, 1000000, 0),
    marginPercent: clampNum(quote.marginPercent, 0, 100, 0),
    total: clampNum(quote.total, 0, 50000000, 0),
    estimatedTons: clampNum(quote.estimatedTons, 0, 10000, 0),
    status: quote.status,
    createdAtLabel: clampStr(quote.createdAt, 32, safeDateStr(undefined)),
    notes: clampStr(quote.notes, 2000, ''),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (typeof quote.areaSqM === 'number') {
    payload.areaSqM = clampNum(quote.areaSqM, 0, 10000000, 0);
  }
  if (typeof quote.ratePerSqM === 'number') {
    payload.ratePerSqM = clampNum(quote.ratePerSqM, 0, 100000, 0);
  }
  if (typeof quote.gstAmount === 'number') {
    payload.gstAmount = clampNum(quote.gstAmount, 0, 10000000, 0);
  }
  if (quote.currency === 'AUD' || quote.currency === 'USD') {
    payload.currency = quote.currency;
  }
  if (Array.isArray(quote.addOns)) {
    payload.addOns = quote.addOns.slice(0, 10).map((a) => ({
      key: a.key,
      label: clampStr(a.label, 80, a.key),
      price: clampNum(a.price, 0, 1000000, 0),
      selected: Boolean(a.selected),
    }));
  }
  if (Array.isArray(quote.polygons)) {
    payload.polygons = quote.polygons.slice(0, 20).map((p) => ({
      id: sanitizeId(p.id, 'poly'),
      label: clampStr(p.label, 80, 'Zone'),
      areaSqM: clampNum(p.areaSqM, 0, 10000000, 0),
      vertexCount: clampNum(p.vertexCount, 0, 500, 0),
      path: Array.isArray(p.path)
        ? p.path.slice(0, 100).map((pt) => ({ lat: pt.lat, lng: pt.lng }))
        : [],
    }));
  }

  return payload;
}

function serializeTicketCreate(
  ownerUid: string,
  ticket: DumpTicket,
  receiptPhotoUrl?: string,
  receiptStoragePath?: string
) {
  const payload: Record<string, unknown> = {
    ownerUid,
    ticketNumber: sanitizeId(ticket.ticketNumber, 'WB'),
    jobTitle: clampStr(ticket.jobTitle, 160, 'General Disposal') || 'General Disposal',
    date: safeDateStr(ticket.date),
    time: safeTimeStr(ticket.time),
    material: ticket.material,
    facilityName: clampStr(ticket.facilityName, 140, 'Transfer Station') || 'Transfer Station',
    vehicleId: ticket.vehicleId,
    driverName: clampStr(ticket.driverName, 100, 'Crew Lead') || 'Crew Lead',
    grossTons: clampNum(ticket.grossTons, 0, 500, 0),
    tareTons: clampNum(ticket.tareTons, 0, 500, 0),
    netTons: clampNum(ticket.netTons, 0, 500, 0),
    tippingFee: clampNum(ticket.tippingFee, 0, 100000, 0),
    manifestCode: clampStr(ticket.manifestCode, 64, ''),
    status: ticket.status,
    notes: clampStr(ticket.notes, 1000, ''),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (ticket.jobId) {
    payload.jobId = sanitizeId(ticket.jobId, 'job');
  }
  if (typeof ticket.submittedFromField === 'boolean') {
    payload.submittedFromField = ticket.submittedFromField;
  }
  const finalPhoto = receiptPhotoUrl ?? ticket.receiptPhotoUrl;
  if (finalPhoto && finalPhoto.length <= 350000) {
    payload.receiptPhotoUrl = finalPhoto;
  }
  if (receiptStoragePath) {
    payload.receiptStoragePath = clampStr(receiptStoragePath, 256, '');
  }
  if (ticket.wasteLocateConsignmentId) {
    payload.wasteLocateConsignmentId = clampStr(ticket.wasteLocateConsignmentId, 64, '');
  }
  if (ticket.transporterRego) {
    payload.transporterRego = clampStr(ticket.transporterRego, 32, '');
  }
  return payload;
}

function serializeComplianceCreate(ownerUid: string, record: ComplianceRecord) {
  return {
    ownerUid,
    assetName: clampStr(record.assetName, 140, 'Asset') || 'Asset',
    assetType: record.assetType,
    identifier: clampStr(record.identifier, 80, 'N/A') || 'N/A',
    holder: clampStr(record.holder, 120, 'Operations') || 'Operations',
    lastVerified: safeDateStr(record.lastVerified),
    expiryDate: safeDateStr(record.expiryDate),
    status: record.status,
    notes: clampStr(record.notes, 1000, ''),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

// ---------------------------------------------------------------------------
// Organization Account Operations (organizations/{orgId})
// ---------------------------------------------------------------------------
function mapOrganizationDoc(uid: string, data: Record<string, unknown>): OrganizationProfile {
  const rawStatus = String(data.planStatus ?? 'trial');
  const planStatus: PlanStatus =
    rawStatus === 'active'
      ? 'active'
      : rawStatus === 'pending_verification'
      ? 'pending_verification'
      : 'trial';
  const validPlan = (val: unknown): PlanId | undefined =>
    val === 'starter' || val === 'growth' || val === 'pro_fleet' ? val : undefined;
  const validInterval = (val: unknown): BillingInterval | undefined =>
    val === 'monthly' || val === 'annual' ? val : undefined;
  const validMethod = (val: unknown): PaymentMethod | undefined =>
    val === 'stripe' || val === 'payid' ? val : undefined;

  return {
    orgId: uid,
    ownerUid: String(data.ownerUid ?? uid),
    companyName: String(data.companyName ?? 'TerraTrack Contractor'),
    abn: data.abn ? String(data.abn) : undefined,
    email: String(data.email ?? ''),
    primaryTrade: (data.primaryTrade ?? 'multi_trade') as PrimaryTrade,
    planStatus,
    trialEndsAt: String(data.trialEndsAt ?? getTrialEndDateStr(TRIAL_DAYS)),
    seededDemo: Boolean(data.seededDemo),
    isDemo: false,
    activePlanId: validPlan(data.activePlanId),
    activeInterval: validInterval(data.activeInterval),
    pendingPlanId: validPlan(data.pendingPlanId),
    pendingInterval: validInterval(data.pendingInterval),
    pendingAmountAud:
      typeof data.pendingAmountAud === 'number' ? data.pendingAmountAud : undefined,
    payidReference: data.payidReference ? String(data.payidReference) : undefined,
    paymentMethod: validMethod(data.paymentMethod),
    payidSubmittedAt: data.payidSubmittedAt ? String(data.payidSubmittedAt) : undefined,
  };
}

export async function fetchOrganizationProfile(
  uid: string
): Promise<OrganizationProfile | null> {
  const path = `organizations/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'organizations', uid));
    if (!snap.exists()) return null;
    return mapOrganizationDoc(uid, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeOrganizationProfile(
  uid: string,
  onProfile: (profile: OrganizationProfile) => void
): Unsubscribe {
  const path = `organizations/${uid}`;
  return onSnapshot(
    doc(db, 'organizations', uid),
    (snap) => {
      if (snap.exists()) {
        onProfile(mapOrganizationDoc(uid, snap.data() as Record<string, unknown>));
      }
    },
    (error) => {
      console.warn('Org profile subscription warning:', path, error);
    }
  );
}

export async function createOrganizationProfile(params: {
  uid: string;
  email: string;
  companyName: string;
  abn?: string;
  primaryTrade: PrimaryTrade;
}): Promise<OrganizationProfile> {
  const { uid, email, companyName, abn, primaryTrade } = params;
  const path = `organizations/${uid}`;
  const cleanName =
    clampStr(companyName, 120, 'My Contracting Co') || 'My Contracting Co';
  const cleanAbn = clampStr(abn, 24, '');
  const trialEndsAt = getTrialEndDateStr(TRIAL_DAYS);
  const cleanEmail = clampStr(email, 180, '');

  const payload: Record<string, unknown> = {
    ownerUid: uid,
    companyName: cleanName,
    email: cleanEmail,
    primaryTrade,
    planStatus: 'trial',
    trialEndsAt,
    seededDemo: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanAbn) {
    payload.abn = cleanAbn;
  }

  try {
    await setDoc(doc(db, 'organizations', uid), payload);
    return {
      orgId: uid,
      ownerUid: uid,
      companyName: cleanName,
      abn: cleanAbn || undefined,
      email: cleanEmail,
      primaryTrade,
      planStatus: 'trial',
      trialEndsAt,
      seededDemo: false,
      isDemo: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// Explicit, one-time sample contractor data loader (10 docs max in a single batch).
export async function loadSampleOrganizationData(orgId: string): Promise<void> {
  const batchPath = `organizations/${orgId}`;
  try {
    const batch = writeBatch(db);

    const sampleJobs = createInitialJobs().slice(0, 4);
    for (const job of sampleJobs) {
      const refDoc = doc(db, 'organizations', orgId, 'jobs', sanitizeId(job.id, 'job'));
      batch.set(refDoc, serializeJobCreate(orgId, job));
    }

    const sampleQuotes = createInitialQuotes().slice(0, 1);
    for (const quote of sampleQuotes) {
      const refDoc = doc(db, 'organizations', orgId, 'quotes', sanitizeId(quote.id, 'qt'));
      batch.set(refDoc, serializeQuoteCreate(orgId, quote));
    }

    const sampleTickets = createInitialTickets().slice(0, 3);
    for (const ticket of sampleTickets) {
      const refDoc = doc(
        db,
        'organizations',
        orgId,
        'dumpTickets',
        sanitizeId(ticket.id, 'dt')
      );
      batch.set(refDoc, serializeTicketCreate(orgId, ticket));
    }

    const sampleCompliance = createInitialCompliance().slice(0, 2);
    for (const rec of sampleCompliance) {
      const refDoc = doc(
        db,
        'organizations',
        orgId,
        'compliance',
        sanitizeId(rec.id, 'comp')
      );
      batch.set(refDoc, serializeComplianceCreate(orgId, rec));
    }

    batch.update(doc(db, 'organizations', orgId), {
      seededDemo: true,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, batchPath);
  }
}

// ---------------------------------------------------------------------------
// Live Organization-Scoped Subscriptions (Strictly filtered + bounded)
// ---------------------------------------------------------------------------
export function subscribeOrganizationData(
  orgId: string,
  callbacks: {
    onJobs: (jobs: DispatchJob[]) => void;
    onQuotes: (quotes: SavedQuote[]) => void;
    onTickets: (tickets: DumpTicket[]) => void;
    onCompliance: (records: ComplianceRecord[]) => void;
  }
): Unsubscribe {
  const jobsPath = `organizations/${orgId}/jobs`;
  const quotesPath = `organizations/${orgId}/quotes`;
  const ticketsPath = `organizations/${orgId}/dumpTickets`;
  const compliancePath = `organizations/${orgId}/compliance`;

  const unsubJobs = onSnapshot(
    query(collection(db, jobsPath), where('ownerUid', '==', orgId), limit(QUERY_LIMIT)),
    (snap) => {
      const items: DispatchJob[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          jobCode: String(data.jobCode ?? d.id),
          title: String(data.title ?? ''),
          clientName: String(data.clientName ?? ''),
          address: String(data.address ?? ''),
          category: (data.category ?? 'tree') as DispatchJob['category'],
          date: String(data.date ?? safeDateStr(undefined)),
          startMinutes: Number(data.startMinutes ?? 480),
          endMinutes: Number(data.endMinutes ?? 600),
          crewId: (data.crewId ?? 'crew-a') as DispatchJob['crewId'],
          equipmentId: (data.equipmentId ?? 'eq-vermeer') as DispatchJob['equipmentId'],
          status: (data.status ?? 'scheduled') as JobStatus,
          estimatedTons: Number(data.estimatedTons ?? 0),
          quoteValue: Number(data.quoteValue ?? 0),
          notes: String(data.notes ?? ''),
          sourceQuoteId: data.sourceQuoteId ? String(data.sourceQuoteId) : undefined,
          checklist: Array.isArray(data.checklist) ? (data.checklist as SafetyItem[]) : [],
          jsaSignOff: data.jsaSignOff ? (data.jsaSignOff as JSASignOff) : undefined,
          asbestosStatus: data.asbestosStatus
            ? (data.asbestosStatus as DispatchJob['asbestosStatus'])
            : undefined,
          asbestosRegisterUploaded:
            typeof data.asbestosRegisterUploaded === 'boolean'
              ? data.asbestosRegisterUploaded
              : undefined,
          asbestosRegisterName: data.asbestosRegisterName
            ? String(data.asbestosRegisterName)
            : undefined,
          safeWorkNotificationNumber: data.safeWorkNotificationNumber
            ? String(data.safeWorkNotificationNumber)
            : undefined,
          fieldNotes: [],
          photos: Array.isArray(data.photos)
            ? (data.photos as FieldPhoto[]).filter(
                (p) => p && typeof p.id === 'string' && typeof p.url === 'string' && p.url.length > 0
              )
            : [],
          loggedSeconds: Number(data.loggedSeconds ?? 0),
        };
      });
      items.sort((a, b) => a.date.localeCompare(b.date) || a.startMinutes - b.startMinutes);
      callbacks.onJobs(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, jobsPath)
  );

  const unsubQuotes = onSnapshot(
    query(collection(db, quotesPath), where('ownerUid', '==', orgId), limit(QUERY_LIMIT)),
    (snap) => {
      const items: SavedQuote[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          quoteCode: String(data.quoteCode ?? d.id),
          presetId: String(data.presetId ?? 'satellite-map'),
          clientName: String(data.clientName ?? ''),
          address: String(data.address ?? ''),
          title: String(data.title ?? ''),
          category: (data.category ?? 'tree') as SavedQuote['category'],
          shapes: [],
          subtotal: Number(data.subtotal ?? 0),
          mobilizationFee: Number(data.mobilizationFee ?? 0),
          tippingFee: Number(data.tippingFee ?? 0),
          marginPercent: Number(data.marginPercent ?? 0),
          total: Number(data.total ?? 0),
          estimatedTons: Number(data.estimatedTons ?? 0),
          status: (data.status ?? 'draft') as SavedQuote['status'],
          createdAt: String(data.createdAtLabel ?? safeDateStr(undefined)),
          notes: String(data.notes ?? ''),
          areaSqM: typeof data.areaSqM === 'number' ? data.areaSqM : undefined,
          ratePerSqM: typeof data.ratePerSqM === 'number' ? data.ratePerSqM : undefined,
          gstAmount: typeof data.gstAmount === 'number' ? data.gstAmount : undefined,
          currency: data.currency === 'USD' ? 'USD' : 'AUD',
          addOns: Array.isArray(data.addOns) ? (data.addOns as SavedQuote['addOns']) : undefined,
          polygons: Array.isArray(data.polygons)
            ? (data.polygons as SavedQuote['polygons'])
            : undefined,
        };
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.quoteCode.localeCompare(a.quoteCode));
      callbacks.onQuotes(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, quotesPath)
  );

  const unsubTickets = onSnapshot(
    query(collection(db, ticketsPath), where('ownerUid', '==', orgId), limit(QUERY_LIMIT)),
    (snap) => {
      const items: DumpTicket[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ticketNumber: String(data.ticketNumber ?? d.id),
          jobId: data.jobId ? String(data.jobId) : undefined,
          jobTitle: String(data.jobTitle ?? ''),
          date: String(data.date ?? safeDateStr(undefined)),
          time: String(data.time ?? '00:00'),
          material: (data.material ?? 'green_waste') as DumpTicket['material'],
          facilityName: String(data.facilityName ?? ''),
          vehicleId: (data.vehicleId ?? 'eq-tipper') as DumpTicket['vehicleId'],
          driverName: String(data.driverName ?? ''),
          grossTons: Number(data.grossTons ?? 0),
          tareTons: Number(data.tareTons ?? 0),
          netTons: Number(data.netTons ?? 0),
          tippingFee: Number(data.tippingFee ?? 0),
          manifestCode: String(data.manifestCode ?? ''),
          status: (data.status ?? 'pending_manifest') as TicketStatus,
          notes: String(data.notes ?? ''),
          receiptPhotoUrl: data.receiptPhotoUrl ? String(data.receiptPhotoUrl) : undefined,
          submittedFromField: Boolean(data.submittedFromField),
          wasteLocateConsignmentId: data.wasteLocateConsignmentId
            ? String(data.wasteLocateConsignmentId)
            : undefined,
          transporterRego: data.transporterRego ? String(data.transporterRego) : undefined,
        };
      });
      items.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
      callbacks.onTickets(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, ticketsPath)
  );

  const unsubCompliance = onSnapshot(
    query(collection(db, compliancePath), where('ownerUid', '==', orgId), limit(QUERY_LIMIT)),
    (snap) => {
      const items: ComplianceRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          assetName: String(data.assetName ?? ''),
          assetType: (data.assetType ?? 'equipment') as ComplianceRecord['assetType'],
          identifier: String(data.identifier ?? ''),
          holder: String(data.holder ?? ''),
          lastVerified: String(data.lastVerified ?? safeDateStr(undefined)),
          expiryDate: String(data.expiryDate ?? safeDateStr(undefined)),
          status: (data.status ?? 'valid') as ComplianceRecord['status'],
          notes: String(data.notes ?? ''),
        };
      });
      items.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
      callbacks.onCompliance(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, compliancePath)
  );

  return () => {
    unsubJobs();
    unsubQuotes();
    unsubTickets();
    unsubCompliance();
  };
}

// ---------------------------------------------------------------------------
// Firebase Storage Upload with Safe Compressed Fallback
// ---------------------------------------------------------------------------
function recompressDataUrl(dataUrl: string, maxBytes = 120000): Promise<string> {
  if (dataUrl.length <= maxBytes) return Promise.resolve(dataUrl);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxDim = 640;
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * ratio));
      canvas.height = Math.max(1, Math.round(img.height * ratio));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl.slice(0, maxBytes));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const out = canvas.toDataURL('image/jpeg', 0.58);
      resolve(out.length <= 340000 ? out : out.slice(0, 340000));
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

export async function uploadReceiptPhoto(
  orgId: string,
  ticketNumber: string,
  dataUrl: string
): Promise<{ url: string; storagePath: string; usedStorage: boolean }> {
  const safeName = sanitizeId(ticketNumber, 'receipt');
  const storagePath = `organizations/${orgId}/receipts/${safeName}-${Date.now()}.jpg`;
  try {
    const storageRef = ref(storage, storagePath);
    await uploadString(storageRef, dataUrl, 'data_url');
    const url = await getDownloadURL(storageRef);
    return { url, storagePath, usedStorage: true };
  } catch (err) {
    console.warn('Firebase Storage upload unavailable, falling back to compact receipt copy:', err);
    const compact = await recompressDataUrl(dataUrl);
    return { url: compact, storagePath: '', usedStorage: false };
  }
}

function recompressSitePhoto(dataUrl: string, maxBytes = 58000): Promise<string> {
  if (dataUrl.length <= maxBytes) return Promise.resolve(dataUrl);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxDim = 480;
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * ratio));
      canvas.height = Math.max(1, Math.round(img.height * ratio));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve('');
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let out = canvas.toDataURL('image/jpeg', 0.56);
      if (out.length > maxBytes) {
        out = canvas.toDataURL('image/jpeg', 0.4);
      }
      resolve(out.length <= maxBytes ? out : '');
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

export async function uploadJobProgressPhoto(
  orgId: string,
  jobId: string,
  dataUrl: string
): Promise<{ url: string; usedStorage: boolean }> {
  const safeJobId = sanitizeId(jobId, 'job');
  const rand = Math.random().toString(36).slice(2, 6);
  const storagePath = `organizations/${orgId}/job-photos/${safeJobId}/photo-${Date.now()}-${rand}.jpg`;
  try {
    const storageRef = ref(storage, storagePath);
    await uploadString(storageRef, dataUrl, 'data_url');
    const url = await getDownloadURL(storageRef);
    return { url, usedStorage: true };
  } catch (err) {
    console.warn('Firebase Storage unavailable for job photo, using compact fallback:', err);
    const compact = await recompressSitePhoto(dataUrl);
    return { url: compact, usedStorage: false };
  }
}

// ---------------------------------------------------------------------------
// CRUD Mutations (Every failure routed through handleFirestoreError)
// ---------------------------------------------------------------------------
export async function saveJobDoc(orgId: string, job: DispatchJob): Promise<void> {
  const id = sanitizeId(job.id, 'job');
  const path = `organizations/${orgId}/jobs/${id}`;
  try {
    await setDoc(doc(db, 'organizations', orgId, 'jobs', id), serializeJobCreate(orgId, job));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateJobFields(
  orgId: string,
  jobId: string,
  fields: Partial<
    Pick<
      DispatchJob,
      | 'title'
      | 'clientName'
      | 'address'
      | 'category'
      | 'date'
      | 'startMinutes'
      | 'endMinutes'
      | 'crewId'
      | 'equipmentId'
      | 'status'
      | 'estimatedTons'
      | 'quoteValue'
      | 'notes'
      | 'asbestosStatus'
      | 'asbestosRegisterUploaded'
      | 'asbestosRegisterName'
      | 'safeWorkNotificationNumber'
    >
  >
): Promise<void> {
  const id = sanitizeId(jobId, 'job');
  const path = `organizations/${orgId}/jobs/${id}`;
  const updatePayload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (fields.title !== undefined) updatePayload.title = clampStr(fields.title, 140, 'Untitled Job');
  if (fields.clientName !== undefined) updatePayload.clientName = clampStr(fields.clientName, 120, 'Client');
  if (fields.address !== undefined) updatePayload.address = clampStr(fields.address, 240, 'Pending');
  if (fields.category !== undefined) updatePayload.category = fields.category;
  if (fields.date !== undefined) updatePayload.date = safeDateStr(fields.date);
  if (fields.startMinutes !== undefined) updatePayload.startMinutes = clampNum(fields.startMinutes, 0, 1439, 480);
  if (fields.endMinutes !== undefined) updatePayload.endMinutes = clampNum(fields.endMinutes, 1, 1440, 540);
  if (fields.crewId !== undefined) updatePayload.crewId = fields.crewId;
  if (fields.equipmentId !== undefined) updatePayload.equipmentId = fields.equipmentId;
  if (fields.status !== undefined) updatePayload.status = fields.status;
  if (fields.estimatedTons !== undefined) updatePayload.estimatedTons = clampNum(fields.estimatedTons, 0, 10000, 0);
  if (fields.quoteValue !== undefined) updatePayload.quoteValue = clampNum(fields.quoteValue, 0, 10000000, 0);
  if (fields.notes !== undefined) updatePayload.notes = clampStr(fields.notes, 2000, '');
  if (fields.asbestosStatus !== undefined) updatePayload.asbestosStatus = fields.asbestosStatus;
  if (fields.asbestosRegisterUploaded !== undefined) {
    updatePayload.asbestosRegisterUploaded = Boolean(fields.asbestosRegisterUploaded);
  }
  if (fields.asbestosRegisterName !== undefined) {
    updatePayload.asbestosRegisterName = clampStr(fields.asbestosRegisterName, 160, '');
  }
  if (fields.safeWorkNotificationNumber !== undefined) {
    updatePayload.safeWorkNotificationNumber = clampStr(fields.safeWorkNotificationNumber, 64, '');
  }

  try {
    await updateDoc(doc(db, 'organizations', orgId, 'jobs', id), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateJobChecklist(
  orgId: string,
  jobId: string,
  checklist: SafetyItem[]
): Promise<void> {
  const id = sanitizeId(jobId, 'job');
  const path = `organizations/${orgId}/jobs/${id}`;
  try {
    await updateDoc(doc(db, 'organizations', orgId, 'jobs', id), {
      checklist: checklist.slice(0, 12).map((item) => ({
        id: sanitizeId(item.id, 'jsa'),
        label: clampStr(item.label, 160, 'Safety check'),
        category: item.category,
        checked: Boolean(item.checked),
      })),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateJobJSASignOff(
  orgId: string,
  jobId: string,
  signOff: JSASignOff | null
): Promise<void> {
  const id = sanitizeId(jobId, 'job');
  const path = `organizations/${orgId}/jobs/${id}`;
  try {
    await updateDoc(doc(db, 'organizations', orgId, 'jobs', id), {
      jsaSignOff: signOff ? compactJsaSignOff(signOff) : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateJobPhotos(
  orgId: string,
  jobId: string,
  photos: FieldPhoto[]
): Promise<void> {
  const id = sanitizeId(jobId, 'job');
  const path = `organizations/${orgId}/jobs/${id}`;
  const sanitized = photos
    .filter((p) => p && typeof p.url === 'string' && p.url.length > 0)
    .slice(0, 12)
    .map((p) => ({
      id: sanitizeId(p.id, 'photo'),
      url: p.url.slice(0, 65000),
      caption: clampStr(p.caption, 140, 'Site progress photo'),
      timestamp: clampStr(p.timestamp, 40, new Date().toISOString()),
      author: clampStr(p.author, 80, 'Crew Lead'),
    }));
  try {
    await updateDoc(doc(db, 'organizations', orgId, 'jobs', id), {
      photos: sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteJobDoc(orgId: string, jobId: string): Promise<void> {
  const id = sanitizeId(jobId, 'job');
  const path = `organizations/${orgId}/jobs/${id}`;
  try {
    await deleteDoc(doc(db, 'organizations', orgId, 'jobs', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveQuoteDoc(orgId: string, quote: SavedQuote): Promise<void> {
  const id = sanitizeId(quote.id, 'qt');
  const path = `organizations/${orgId}/quotes/${id}`;
  try {
    await setDoc(doc(db, 'organizations', orgId, 'quotes', id), serializeQuoteCreate(orgId, quote));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateQuoteStatusDoc(
  orgId: string,
  quoteId: string,
  status: SavedQuote['status']
): Promise<void> {
  const id = sanitizeId(quoteId, 'qt');
  const path = `organizations/${orgId}/quotes/${id}`;
  try {
    await updateDoc(doc(db, 'organizations', orgId, 'quotes', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteQuoteDoc(orgId: string, quoteId: string): Promise<void> {
  const id = sanitizeId(quoteId, 'qt');
  const path = `organizations/${orgId}/quotes/${id}`;
  try {
    await deleteDoc(doc(db, 'organizations', orgId, 'quotes', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveDumpTicketDoc(
  orgId: string,
  ticket: DumpTicket
): Promise<{ usedStorage: boolean; hadPhoto: boolean }> {
  const id = sanitizeId(ticket.id, 'dt');
  const path = `organizations/${orgId}/dumpTickets/${id}`;

  let receiptPhotoUrl: string | undefined;
  let receiptStoragePath: string | undefined;
  let usedStorage = false;
  const hadPhoto = Boolean(ticket.receiptPhotoUrl);

  if (ticket.receiptPhotoUrl && ticket.receiptPhotoUrl.startsWith('data:')) {
    const uploaded = await uploadReceiptPhoto(
      orgId,
      ticket.ticketNumber,
      ticket.receiptPhotoUrl
    );
    receiptPhotoUrl = uploaded.url || undefined;
    receiptStoragePath = uploaded.storagePath || undefined;
    usedStorage = uploaded.usedStorage;
  } else if (ticket.receiptPhotoUrl) {
    receiptPhotoUrl = ticket.receiptPhotoUrl;
  }

  try {
    await setDoc(
      doc(db, 'organizations', orgId, 'dumpTickets', id),
      serializeTicketCreate(orgId, ticket, receiptPhotoUrl, receiptStoragePath)
    );
    return { usedStorage, hadPhoto };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDumpTicketStatusDoc(
  orgId: string,
  ticketId: string,
  status: TicketStatus
): Promise<void> {
  const id = sanitizeId(ticketId, 'dt');
  const path = `organizations/${orgId}/dumpTickets/${id}`;
  try {
    await updateDoc(doc(db, 'organizations', orgId, 'dumpTickets', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDumpTicketDoc(orgId: string, ticketId: string): Promise<void> {
  const id = sanitizeId(ticketId, 'dt');
  const path = `organizations/${orgId}/dumpTickets/${id}`;
  try {
    await deleteDoc(doc(db, 'organizations', orgId, 'dumpTickets', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function verifyComplianceDoc(
  orgId: string,
  recordId: string,
  todayStr: string
): Promise<void> {
  const id = sanitizeId(recordId, 'comp');
  const path = `organizations/${orgId}/compliance/${id}`;
  try {
    await updateDoc(doc(db, 'organizations', orgId, 'compliance', id), {
      status: 'valid',
      lastVerified: safeDateStr(todayStr),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Public Homeowner Job Request Portal (job_leads/{leadId})
// ---------------------------------------------------------------------------
export interface NewJobLeadInput {
  serviceType: JobCategory;
  title?: string;
  suburb?: string;
  address: string;
  description: string;
  timeline: LeadTimeline;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
}

export async function submitJobLead(input: NewJobLeadInput): Promise<JobLead> {
  const suffix = Math.floor(1000 + Math.random() * 8999);
  const rand = Math.random().toString(36).slice(2, 6);
  const leadId = sanitizeId(`lead-${Date.now()}-${rand}`, 'lead');
  const leadCode = sanitizeId(`LEAD-${suffix}`, 'LEAD');
  const path = `job_leads/${leadId}`;

  const defaultTitle =
    input.serviceType === 'tree'
      ? 'Tree Service Request'
      : input.serviceType === 'demolition'
      ? 'Demolition Request'
      : 'Landscaping Request';

  const cleanTitle = clampStr(input.title, 140, defaultTitle) || defaultTitle;
  const cleanSuburb = clampStr(input.suburb, 100, '');
  const cleanAddress = clampStr(input.address, 240, '');
  const cleanDescription = clampStr(input.description, 1500, '');
  const cleanName = clampStr(input.contactName, 120, '');
  const cleanPhone = clampStr(input.contactPhone, 40, '');
  const cleanEmail = clampStr(input.contactEmail, 180, '');

  const payload: Record<string, unknown> = {
    leadCode,
    serviceType: input.serviceType,
    title: cleanTitle,
    address: cleanAddress,
    description: cleanDescription,
    timeline: input.timeline,
    contactName: cleanName,
    contactPhone: cleanPhone,
    contactEmail: cleanEmail,
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanSuburb) {
    payload.suburb = cleanSuburb;
  }

  try {
    await setDoc(doc(db, 'job_leads', leadId), payload);
    return {
      id: leadId,
      leadCode,
      serviceType: input.serviceType,
      title: cleanTitle,
      suburb: cleanSuburb || undefined,
      address: cleanAddress,
      description: cleanDescription,
      timeline: input.timeline,
      contactName: cleanName,
      contactPhone: cleanPhone,
      contactEmail: cleanEmail,
      status: 'open',
      createdAtLabel: safeDateStr(undefined),
      isDemo: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeJobLeads(
  onLeads: (leads: JobLead[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const leadsPath = 'job_leads';
  const q = query(
    collection(db, leadsPath),
    where('status', 'in', ['open', 'quoted']),
    limit(50)
  );

  return onSnapshot(
    q,
    (snap) => {
      const items: JobLead[] = snap.docs.map((d) => {
        const data = d.data();
        const createdTs = data.createdAt;
        let createdAtLabel = safeDateStr(undefined);
        if (createdTs && typeof createdTs.toDate === 'function') {
          const dt: Date = createdTs.toDate();
          const y = dt.getFullYear();
          const m = String(dt.getMonth() + 1).padStart(2, '0');
          const day = String(dt.getDate()).padStart(2, '0');
          createdAtLabel = `${y}-${m}-${day}`;
        }
        return {
          id: d.id,
          leadCode: String(data.leadCode ?? d.id),
          serviceType: (data.serviceType ?? 'tree') as JobCategory,
          title: String(data.title ?? 'Homeowner Job Request'),
          suburb: data.suburb ? String(data.suburb) : undefined,
          address: String(data.address ?? ''),
          description: String(data.description ?? ''),
          timeline: (data.timeline === 'urgent' ? 'urgent' : 'standard') as LeadTimeline,
          contactName: String(data.contactName ?? ''),
          contactPhone: String(data.contactPhone ?? ''),
          contactEmail: String(data.contactEmail ?? ''),
          status: (data.status ?? 'open') as LeadStatus,
          createdAtLabel,
          isDemo: false,
        };
      });

      items.sort((a, b) => {
        if (a.timeline !== b.timeline) return a.timeline === 'urgent' ? -1 : 1;
        return b.createdAtLabel.localeCompare(a.createdAtLabel) || b.leadCode.localeCompare(a.leadCode);
      });
      onLeads(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, leadsPath);
      }
    }
  );
}

export async function markJobLeadQuoted(leadId: string): Promise<void> {
  const id = sanitizeId(leadId, 'lead');
  const path = `job_leads/${id}`;
  try {
    await updateDoc(doc(db, 'job_leads', id), {
      status: 'quoted',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Australian PayID Transfers & Super Admin Verification (payid_payments)
// ---------------------------------------------------------------------------
function mapPayIdDoc(id: string, data: Record<string, unknown>): PayIdPayment {
  const rawStatus = String(data.status ?? 'pending_verification');
  const status: PayIdPaymentStatus =
    rawStatus === 'approved'
      ? 'approved'
      : rawStatus === 'rejected'
      ? 'rejected'
      : 'pending_verification';

  return {
    id,
    orgId: String(data.orgId ?? ''),
    ownerUid: String(data.ownerUid ?? ''),
    companyName: String(data.companyName ?? 'Contractor'),
    abn: data.abn ? String(data.abn) : undefined,
    companyEmail: String(data.companyEmail ?? ''),
    planId: (data.planId === 'starter' || data.planId === 'pro_fleet'
      ? data.planId
      : 'growth') as PlanId,
    planName: String(data.planName ?? 'TerraTrack'),
    interval: data.interval === 'annual' ? 'annual' : 'monthly',
    amountAud: Number(data.amountAud ?? 0),
    currency: 'AUD',
    reference: String(data.reference ?? ''),
    payId: String(data.payId ?? PAYID_CONFIG.payId),
    accountName: String(data.accountName ?? PAYID_CONFIG.accountName),
    status,
    submittedAtLabel: String(data.submittedAtLabel ?? safeDateStr(undefined)),
    reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
    reviewedAtLabel: data.reviewedAtLabel ? String(data.reviewedAtLabel) : undefined,
    reviewNote: data.reviewNote ? String(data.reviewNote) : undefined,
    isDemo: false,
  };
}

export async function submitPayIdTransfer(params: {
  orgProfile: OrganizationProfile;
  planId: PlanId;
  planName: string;
  interval: BillingInterval;
  amountAud: number;
  reference: string;
}): Promise<PayIdPayment> {
  const { orgProfile, planId, planName, interval, amountAud, reference } = params;
  const rand = Math.random().toString(36).slice(2, 6);
  const paymentId = sanitizeId(`payid-${Date.now()}-${rand}`, 'payid');
  const submittedAtLabel = safeDateStr(undefined);
  const cleanRef = reference.toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 48);
  const cleanCompany = clampStr(orgProfile.companyName, 120, 'Contractor') || 'Contractor';
  const cleanEmail = clampStr(orgProfile.email, 180, 'billing@example.com');
  const cleanAbn = clampStr(orgProfile.abn, 24, '');
  const cleanPlanName = clampStr(planName, 64, 'TerraTrack Plan');

  const paymentPayload: Record<string, unknown> = {
    orgId: orgProfile.orgId,
    ownerUid: orgProfile.ownerUid,
    companyName: cleanCompany,
    companyEmail: cleanEmail,
    planId,
    planName: cleanPlanName,
    interval,
    amountAud: Number(amountAud.toFixed(2)),
    currency: 'AUD',
    reference: cleanRef,
    payId: PAYID_CONFIG.payId,
    accountName: PAYID_CONFIG.accountName,
    status: 'pending_verification',
    submittedAtLabel,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanAbn) {
    paymentPayload.abn = cleanAbn;
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'payid_payments', paymentId), paymentPayload);
    batch.update(doc(db, 'organizations', orgProfile.orgId), {
      planStatus: 'pending_verification',
      pendingPlanId: planId,
      pendingInterval: interval,
      pendingAmountAud: Number(amountAud.toFixed(2)),
      payidReference: cleanRef,
      paymentMethod: 'payid',
      payidSubmittedAt: submittedAtLabel,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      id: paymentId,
      orgId: orgProfile.orgId,
      ownerUid: orgProfile.ownerUid,
      companyName: cleanCompany,
      abn: cleanAbn || undefined,
      companyEmail: cleanEmail,
      planId,
      planName: cleanPlanName,
      interval,
      amountAud: Number(amountAud.toFixed(2)),
      currency: 'AUD',
      reference: cleanRef,
      payId: PAYID_CONFIG.payId,
      accountName: PAYID_CONFIG.accountName,
      status: 'pending_verification',
      submittedAtLabel,
      isDemo: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payid_payments/${paymentId}`);
  }
}

export function subscribeMyPayIdPayments(
  orgId: string,
  onPayments: (payments: PayIdPayment[]) => void
): Unsubscribe {
  const path = 'payid_payments';
  const q = query(collection(db, path), where('orgId', '==', orgId), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) =>
        mapPayIdDoc(d.id, d.data() as Record<string, unknown>)
      );
      items.sort((a, b) => b.submittedAtLabel.localeCompare(a.submittedAtLabel) || b.id.localeCompare(a.id));
      onPayments(items);
    },
    (error) => {
      console.warn('Could not subscribe to org payid_payments:', error);
    }
  );
}

export function subscribeAllPayIdPayments(
  onPayments: (payments: PayIdPayment[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'payid_payments';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) =>
        mapPayIdDoc(d.id, d.data() as Record<string, unknown>)
      );
      items.sort((a, b) => {
        if (a.status !== b.status) {
          if (a.status === 'pending_verification') return -1;
          if (b.status === 'pending_verification') return 1;
        }
        return b.submittedAtLabel.localeCompare(a.submittedAtLabel) || b.id.localeCompare(a.id);
      });
      onPayments(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export function subscribeAllOrganizations(
  onOrgs: (orgs: OrganizationProfile[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'organizations';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) =>
        mapOrganizationDoc(d.id, d.data() as Record<string, unknown>)
      );
      items.sort((a, b) => {
        const rank = (s: PlanStatus) =>
          s === 'pending_verification' ? 0 : s === 'active' ? 1 : 2;
        if (rank(a.planStatus) !== rank(b.planStatus)) {
          return rank(a.planStatus) - rank(b.planStatus);
        }
        return a.companyName.localeCompare(b.companyName);
      });
      onOrgs(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export async function approvePayIdPayment(params: {
  paymentId: string;
  orgId: string;
  planId: PlanId;
  interval: BillingInterval;
  reviewerEmail: string;
}): Promise<void> {
  const { paymentId, orgId, planId, interval, reviewerEmail } = params;
  const pId = sanitizeId(paymentId, 'payid');
  const oId = sanitizeId(orgId, 'org');
  const today = safeDateStr(undefined);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'payid_payments', pId), {
      status: 'approved',
      reviewedBy: clampStr(reviewerEmail, 180, ''),
      reviewedAtLabel: today,
      reviewNote: 'Verified bank transfer and activated workspace.',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'organizations', oId), {
      planStatus: 'active',
      activePlanId: planId,
      activeInterval: interval,
      paymentMethod: 'payid',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `payid_payments/${pId}`);
  }
}

export async function rejectPayIdPayment(params: {
  paymentId: string;
  orgId: string;
  reviewerEmail: string;
  reviewNote?: string;
}): Promise<void> {
  const { paymentId, orgId, reviewerEmail, reviewNote } = params;
  const pId = sanitizeId(paymentId, 'payid');
  const oId = sanitizeId(orgId, 'org');
  const today = safeDateStr(undefined);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'payid_payments', pId), {
      status: 'rejected',
      reviewedBy: clampStr(reviewerEmail, 180, ''),
      reviewedAtLabel: today,
      reviewNote: clampStr(
        reviewNote,
        300,
        'Transfer not yet matched — please double-check reference and resubmit.'
      ),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'organizations', oId), {
      planStatus: 'trial',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `payid_payments/${pId}`);
  }
}

export async function activateOrganizationPlan(params: {
  orgId: string;
  planId: PlanId;
  interval: BillingInterval;
  paymentMethod: PaymentMethod;
}): Promise<void> {
  const { orgId, planId, interval, paymentMethod } = params;
  const oId = sanitizeId(orgId, 'org');
  const path = `organizations/${oId}`;
  try {
    await updateDoc(doc(db, 'organizations', oId), {
      planStatus: 'active',
      activePlanId: planId,
      activeInterval: interval,
      paymentMethod,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resetOrganizationToTrial(orgId: string): Promise<void> {
  const oId = sanitizeId(orgId, 'org');
  const path = `organizations/${oId}`;
  try {
    await updateDoc(doc(db, 'organizations', oId), {
      planStatus: 'trial',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
