export type NavTab = 'dispatch' | 'quoting' | 'leads' | 'field' | 'compliance' | 'billing' | 'admin';

export type PlanId = 'starter' | 'growth' | 'pro_fleet';
export type BillingInterval = 'monthly' | 'annual';
export type PlanStatus = 'trial' | 'pending_verification' | 'active';
export type PaymentMethod = 'stripe' | 'payid';
export type PayIdPaymentStatus = 'pending_verification' | 'approved' | 'rejected';

export type JobCategory = 'tree' | 'demolition' | 'landscaping';

export type JobStatus = 'scheduled' | 'en_route' | 'on_site' | 'completed';

export type CrewId = 'crew-a' | 'crew-b' | 'crew-c';

export type EquipmentId = 'eq-cat320' | 'eq-vermeer' | 'eq-tipper';

export type AsbestosStatus = 'clear' | 'non_friable' | 'friable';

export type PrimaryTrade =
  | 'tree_service'
  | 'demolition'
  | 'landscaping'
  | 'multi_trade';

export interface OrganizationProfile {
  orgId: string;
  ownerUid: string;
  companyName: string;
  abn?: string;
  email: string;
  primaryTrade: PrimaryTrade;
  planStatus: PlanStatus;
  trialEndsAt: string; // YYYY-MM-DD
  seededDemo: boolean;
  isDemo?: boolean;
  activePlanId?: PlanId;
  activeInterval?: BillingInterval;
  pendingPlanId?: PlanId;
  pendingInterval?: BillingInterval;
  pendingAmountAud?: number;
  payidReference?: string;
  paymentMethod?: PaymentMethod;
  payidSubmittedAt?: string;
}

export interface PayIdPayment {
  id: string;
  orgId: string;
  ownerUid: string;
  companyName: string;
  abn?: string;
  companyEmail: string;
  planId: PlanId;
  planName: string;
  interval: BillingInterval;
  amountAud: number;
  currency: 'AUD';
  reference: string;
  payId: string;
  accountName: string;
  status: PayIdPaymentStatus;
  submittedAtLabel: string;
  reviewedBy?: string;
  reviewedAtLabel?: string;
  reviewNote?: string;
  isDemo?: boolean;
}

export interface ResourceCrew {
  id: CrewId;
  name: string;
  shortName: string;
  specialty: JobCategory;
  lead: string;
  members: number;
  certification: string;
  phone: string;
}

export interface ResourceEquipment {
  id: EquipmentId;
  name: string;
  unitCode: string;
  type: string;
  capacity: string;
  hoursLogged: number;
  nextServiceHours: number;
  status: 'operational' | 'service_due' | 'inspection_expired';
}

export interface SafetyItem {
  id: string;
  label: string;
  category: 'ppe' | 'site' | 'plant' | 'env';
  checked: boolean;
}

export interface FieldPhoto {
  id: string;
  url: string;
  caption: string;
  timestamp: string;
  author: string;
}

export interface FieldNote {
  id: string;
  text: string;
  timestamp: string;
  author: string;
  severity: 'info' | 'hazard';
}

export interface JSASignOff {
  signedBy: string;
  signedAt: string;
  signatureDataUrl: string;
}

export interface DispatchJob {
  id: string;
  jobCode: string;
  title: string;
  clientName: string;
  address: string;
  category: JobCategory;
  date: string; // YYYY-MM-DD
  startMinutes: number; // minutes from midnight (420 = 7:00 AM)
  endMinutes: number; // minutes from midnight (1080 = 6:00 PM)
  crewId: CrewId;
  equipmentId: EquipmentId;
  status: JobStatus;
  estimatedTons: number;
  quoteValue: number;
  notes: string;
  sourceQuoteId?: string;
  checklist: SafetyItem[];
  jsaSignOff?: JSASignOff;
  asbestosStatus?: AsbestosStatus;
  asbestosRegisterUploaded?: boolean;
  asbestosRegisterName?: string;
  safeWorkNotificationNumber?: string;
  fieldNotes: FieldNote[];
  photos: FieldPhoto[];
  clockInAt?: number; // epoch ms when running
  loggedSeconds: number;
}

export interface ConflictDetail {
  resourceType: 'crew' | 'equipment';
  resourceId: string;
  resourceName: string;
  conflictingJob: DispatchJob;
  overlapStart: number;
  overlapEnd: number;
}

export interface AerialPoint {
  x: number; // percentage 0..100
  y: number; // percentage 0..100
}

export interface AerialShape {
  id: string;
  type: 'polygon' | 'line' | 'pin';
  label: string;
  serviceKey: string;
  points: AerialPoint[];
  value: number; // sq ft for polygon, linear ft for line, 1 for pin
}

export interface AerialPreset {
  id: string;
  name: string;
  address: string;
  clientName: string;
  category: JobCategory;
  imageUrl: string;
  scaleFeetWidth: number; // real-world width represented by the full aerial frame (feet)
  defaultNotes: string;
  initialShapes: AerialShape[];
}

export interface ServiceRate {
  key: string;
  label: string;
  unit: 'sqft' | 'linft' | 'each';
  rate: number;
  color: string;
  category: JobCategory;
}

export interface QuoteAddOn {
  key: 'stump_grinding' | 'asbestos_clearance' | 'soil_mulch';
  label: string;
  price: number;
  selected: boolean;
}

export interface DrawnPolygonSummary {
  id: string;
  label: string;
  areaSqM: number;
  vertexCount: number;
  path: { lat: number; lng: number }[];
}

export interface SavedQuote {
  id: string;
  quoteCode: string;
  presetId: string;
  clientName: string;
  address: string;
  title: string;
  category: JobCategory;
  shapes: AerialShape[];
  subtotal: number;
  mobilizationFee: number;
  tippingFee: number;
  marginPercent: number;
  total: number;
  estimatedTons: number;
  status: 'draft' | 'sent' | 'approved';
  createdAt: string;
  notes: string;
  areaSqM?: number;
  ratePerSqM?: number;
  addOns?: QuoteAddOn[];
  gstAmount?: number;
  currency?: 'AUD' | 'USD';
  polygons?: DrawnPolygonSummary[];
}

export type WasteMaterial =
  | 'green_waste'
  | 'concrete_rubble'
  | 'mixed_demo'
  | 'asbestos_hazmat'
  | 'soil_fill';

export type TicketStatus = 'verified' | 'pending_manifest' | 'flagged';

export interface DumpTicket {
  id: string;
  ticketNumber: string;
  jobId?: string;
  jobTitle: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  material: WasteMaterial;
  facilityName: string;
  vehicleId: EquipmentId;
  driverName: string;
  grossTons: number;
  tareTons: number;
  netTons: number;
  tippingFee: number;
  manifestCode: string;
  status: TicketStatus;
  notes: string;
  receiptPhotoUrl?: string;
  submittedFromField?: boolean;
  wasteLocateConsignmentId?: string;
  transporterRego?: string;
}

export interface ComplianceRecord {
  id: string;
  assetName: string;
  assetType: 'equipment' | 'license' | 'insurance';
  identifier: string;
  holder: string;
  lastVerified: string;
  expiryDate: string; // YYYY-MM-DD
  status: 'valid' | 'expiring_soon' | 'expired';
  notes: string;
}

export type LeadTimeline = 'standard' | 'urgent';

export type LeadStatus = 'open' | 'quoted' | 'closed';

export interface JobLead {
  id: string;
  leadCode: string;
  serviceType: JobCategory;
  title: string;
  suburb?: string;
  address: string;
  description: string;
  timeline: LeadTimeline;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  status: LeadStatus;
  createdAtLabel: string;
  isDemo?: boolean;
}

export interface LeadQuotePrefill {
  leadId: string;
  leadCode: string;
  address: string;
  clientName: string;
  title: string;
  category: JobCategory;
  notes: string;
  nonce: number;
}
