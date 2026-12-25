import type {
  AerialPoint,
  AsbestosStatus,
  ConflictDetail,
  CrewId,
  DispatchJob,
  DumpTicket,
  EquipmentId,
  JobCategory,
  ResourceCrew,
  ResourceEquipment,
  SafetyItem,
  WasteMaterial,
} from '../types';

export const DAY_START_MINUTES = 7 * 60; // 7:00 AM = 420
export const DAY_END_MINUTES = 18 * 60; // 6:00 PM = 1080
export const TOTAL_DAY_MINUTES = DAY_END_MINUTES - DAY_START_MINUTES; // 660 mins = 11 hrs
export const SLOT_STEP = 30; // 30-min scheduling increments

export function getTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function formatDateHeading(dateStr: string): string {
  const today = getTodayStr();
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const label = dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  if (dateStr === today) return `Today · ${label}`;
  if (dateStr === addDays(today, 1)) return `Tomorrow · ${label}`;
  if (dateStr === addDays(today, -1)) return `Yesterday · ${label}`;
  return label;
}

export function formatMinutes12h(minutes: number): string {
  const h24 = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatDuration(startMinutes: number, endMinutes: number): string {
  const diff = Math.max(0, endMinutes - startMinutes);
  const hrs = diff / 60;
  return Number.isInteger(hrs) ? `${hrs}h` : `${hrs.toFixed(1)}h`;
}

export function generateTimeOptions(
  from = DAY_START_MINUTES,
  to = DAY_END_MINUTES,
  step = SLOT_STEP
): number[] {
  const list: number[] = [];
  for (let t = from; t <= to; t += step) {
    list.push(t);
  }
  return list;
}

export function detectConflicts(
  candidate: {
    date: string;
    startMinutes: number;
    endMinutes: number;
    crewId: CrewId;
    equipmentId: EquipmentId;
  },
  jobs: DispatchJob[],
  crews: ResourceCrew[],
  equipment: ResourceEquipment[],
  excludeJobId?: string
): ConflictDetail[] {
  const conflicts: ConflictDetail[] = [];

  for (const job of jobs) {
    if (excludeJobId && job.id === excludeJobId) continue;
    if (job.date !== candidate.date) continue;

    const overlapStart = Math.max(candidate.startMinutes, job.startMinutes);
    const overlapEnd = Math.min(candidate.endMinutes, job.endMinutes);
    if (overlapStart >= overlapEnd) continue;

    if (job.crewId === candidate.crewId) {
      const crew = crews.find((c) => c.id === candidate.crewId);
      conflicts.push({
        resourceType: 'crew',
        resourceId: candidate.crewId,
        resourceName: crew?.name ?? candidate.crewId,
        conflictingJob: job,
        overlapStart,
        overlapEnd,
      });
    }

    if (job.equipmentId === candidate.equipmentId) {
      const eq = equipment.find((e) => e.id === candidate.equipmentId);
      conflicts.push({
        resourceType: 'equipment',
        resourceId: candidate.equipmentId,
        resourceName: eq?.name ?? candidate.equipmentId,
        conflictingJob: job,
        overlapStart,
        overlapEnd,
      });
    }
  }

  return conflicts;
}

export function findNextAvailableSlot(
  date: string,
  durationMinutes: number,
  crewId: CrewId,
  equipmentId: EquipmentId,
  jobs: DispatchJob[],
  crews: ResourceCrew[],
  equipment: ResourceEquipment[],
  excludeJobId?: string
): { startMinutes: number; endMinutes: number } | null {
  for (
    let start = DAY_START_MINUTES;
    start + durationMinutes <= DAY_END_MINUTES;
    start += SLOT_STEP
  ) {
    const end = start + durationMinutes;
    const found = detectConflicts(
      { date, startMinutes: start, endMinutes: end, crewId, equipmentId },
      jobs,
      crews,
      equipment,
      excludeJobId
    );
    if (found.length === 0) {
      return { startMinutes: start, endMinutes: end };
    }
  }
  return null;
}

export function getFreeCrewOptions(
  date: string,
  startMinutes: number,
  endMinutes: number,
  jobs: DispatchJob[],
  crews: ResourceCrew[],
  excludeJobId?: string
): ResourceCrew[] {
  return crews.filter((c) => {
    return !jobs.some(
      (j) =>
        j.id !== excludeJobId &&
        j.date === date &&
        j.crewId === c.id &&
        Math.max(startMinutes, j.startMinutes) < Math.min(endMinutes, j.endMinutes)
    );
  });
}

export function getFreeEquipmentOptions(
  date: string,
  startMinutes: number,
  endMinutes: number,
  jobs: DispatchJob[],
  equipment: ResourceEquipment[],
  excludeJobId?: string
): ResourceEquipment[] {
  return equipment.filter((e) => {
    return !jobs.some(
      (j) =>
        j.id !== excludeJobId &&
        j.date === date &&
        j.equipmentId === e.id &&
        Math.max(startMinutes, j.startMinutes) < Math.min(endMinutes, j.endMinutes)
    );
  });
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCurrencyExact(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatAUD(amount: number): string {
  return new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function getCategoryLabel(cat: JobCategory): string {
  switch (cat) {
    case 'tree':
      return 'Tree Service';
    case 'demolition':
      return 'Demolition';
    case 'landscaping':
      return 'Landscaping';
  }
}

export function getStatusLabel(status: DispatchJob['status']): string {
  switch (status) {
    case 'scheduled':
      return 'Scheduled';
    case 'en_route':
      return 'En Route';
    case 'on_site':
      return 'On Site';
    case 'completed':
      return 'Completed';
  }
}

export function getMaterialLabel(mat: WasteMaterial): string {
  switch (mat) {
    case 'green_waste':
      return 'Green Waste';
    case 'concrete_rubble':
      return 'Concrete/Brick';
    case 'mixed_demo':
      return 'Mixed Demo';
    case 'asbestos_hazmat':
      return 'Asbestos Waste';
    case 'soil_fill':
      return 'Soil & Clean Fill';
  }
}

export function getAsbestosStatusLabel(status?: AsbestosStatus): string {
  switch (status) {
    case 'non_friable':
      return 'Non-Friable Bonded';
    case 'friable':
      return 'Friable - Licensed Only';
    case 'clear':
    default:
      return 'Clear / No Asbestos';
  }
}

export function buildDefaultChecklist(_category: JobCategory): SafetyItem[] {
  return [
    { id: 'jsa-power', label: 'Overhead Powerlines Checked', category: 'env', checked: false },
    { id: 'jsa-zone', label: 'Exclusion Zone Coned Off', category: 'site', checked: false },
    { id: 'jsa-ppe', label: 'PPE Verified', category: 'ppe', checked: false },
    { id: 'jsa-dbyd', label: 'Dial-Before-You-Dig Checked', category: 'site', checked: false },
  ];
}

// Compute real-world polygon area in sq ft from percentage coordinates
export function calculatePolygonAreaSqFt(
  points: AerialPoint[],
  scaleFeetWidth: number,
  aspectRatio = 16 / 9
): number {
  if (points.length < 3) return 0;
  const scaleFeetHeight = scaleFeetWidth / aspectRatio;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const x1 = (p1.x / 100) * scaleFeetWidth;
    const y1 = (p1.y / 100) * scaleFeetHeight;
    const x2 = (p2.x / 100) * scaleFeetWidth;
    const y2 = (p2.y / 100) * scaleFeetHeight;
    sum += x1 * y2 - x2 * y1;
  }
  return Math.round(Math.abs(sum) / 2);
}

// Compute real-world polyline length in linear feet from percentage coordinates
export function calculateLineLengthFt(
  points: AerialPoint[],
  scaleFeetWidth: number,
  aspectRatio = 16 / 9
): number {
  if (points.length < 2) return 0;
  const scaleFeetHeight = scaleFeetWidth / aspectRatio;
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const dx = ((points[i + 1].x - points[i].x) / 100) * scaleFeetWidth;
    const dy = ((points[i + 1].y - points[i].y) / 100) * scaleFeetHeight;
    total += Math.sqrt(dx * dx + dy * dy);
  }
  return Math.round(total);
}

export function getPolygonCentroid(points: AerialPoint[]): AerialPoint {
  if (points.length === 0) return { x: 50, y: 50 };
  const sum = points.reduce(
    (acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }),
    { x: 0, y: 0 }
  );
  return { x: sum.x / points.length, y: sum.y / points.length };
}

export function exportTicketsToCSV(tickets: DumpTicket[]): void {
  const headers = [
    'Ticket #',
    'Date',
    'Time',
    'Job',
    'Material',
    'Facility',
    'Driver',
    'Gross (t)',
    'Tare (t)',
    'Net (t)',
    'Tipping Fee ($)',
    'Manifest ID',
    'Status',
  ];
  const rows = tickets.map((t) => [
    t.ticketNumber,
    t.date,
    t.time,
    `"${t.jobTitle.replace(/"/g, '""')}"`,
    `"${getMaterialLabel(t.material)}"`,
    `"${t.facilityName.replace(/"/g, '""')}"`,
    `"${t.driverName.replace(/"/g, '""')}"`,
    t.grossTons.toFixed(2),
    t.tareTons.toFixed(2),
    t.netTons.toFixed(2),
    t.tippingFee.toFixed(2),
    t.manifestCode,
    t.status,
  ]);
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `terratrack-dump-tickets-${getTodayStr()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
