/**
 * Security rules specification tests for TerraTrack Firestore rules.
 * Run with @firebase/rules-unit-testing against the Firestore emulator.
 */
export interface AdversarialCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Cross-tenant single job read',
    operation: 'get',
    path: '/companies/userA/jobs/job-101',
    auth: { uid: 'userB', email: 'b@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-tenant dump ticket list',
    operation: 'list',
    path: '/companies/userA/dumpTickets',
    auth: { uid: 'userB', email: 'b@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified email company registration',
    operation: 'create',
    path: '/companies/userA',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: false },
    payload: {
      ownerUid: 'userA',
      companyName: 'Unverified Tree Co',
      email: 'a@example.com',
      seededDemo: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Owner UID spoofing on job create',
    operation: 'create',
    path: '/companies/userA/jobs/job-999',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'userB', jobCode: 'TT-999' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow ghost field injection (isAdmin)',
    operation: 'create',
    path: '/companies/userA/jobs/job-998',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'userA', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Immutable ownerUid mutation on ticket update',
    operation: 'update',
    path: '/companies/userA/dumpTickets/tkt-1',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client-forged createdAt timestamp on quote create',
    operation: 'create',
    path: '/companies/userA/quotes/q-bad',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'userA', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Path ID poisoning exceeding 128 chars',
    operation: 'create',
    path: `/companies/userA/jobs/${'x'.repeat(200)}`,
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'userA' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Value poisoning on whitelisted title field',
    operation: 'update',
    path: '/companies/userA/jobs/job-101',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { title: 'A'.repeat(5000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Inverted schedule time window',
    operation: 'create',
    path: '/companies/userA/jobs/job-inv',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'userA', startMinutes: 600, endMinutes: 480 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized receipt photo URL DoS payload',
    operation: 'create',
    path: '/companies/userA/dumpTickets/tkt-dos',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: {
      ownerUid: 'userA',
      receiptPhotoUrl: `data:image/jpeg;base64,${'A'.repeat(500000)}`,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Orphaned subcollection write without parent company doc',
    operation: 'create',
    path: '/companies/userOrphan/jobs/job-orphan',
    auth: { uid: 'userOrphan', email: 'o@example.com', email_verified: true },
    payload: { ownerUid: 'userOrphan' },
    expected: 'PERMISSION_DENIED',
  },
];
