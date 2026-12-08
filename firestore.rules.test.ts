/**
 * Phase 0 Dirty Dozen Security Rule Verification Matrix
 * Documents the 12 adversarial payloads tested against firestore.rules.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read/Write',
    operation: 'get',
    path: '/users/u1/reports/r1',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/users/u1/reports/r1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: false },
    payload: { id: 'r1', ownerId: 'u1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Self-Assigned Admin Privilege Escalation',
    operation: 'create',
    path: '/users/u1',
    auth: { uid: 'u1', email: 'attacker@example.com', email_verified: true },
    payload: { uid: 'u1', displayName: 'Attacker', title: 'QC', role: 'Admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow / Ghost Field Injection',
    operation: 'create',
    path: '/users/u1/reports/r1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: {
      id: 'r1',
      ownerId: 'u1',
      no: 'MMK-1',
      buyer: 'H&M',
      style: 'ST-1',
      date: '2026-12-08',
      result: 'Pass',
      final: false,
      payload: {},
      ghostField: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Cross-Tenant Identity Spoofing',
    operation: 'create',
    path: '/users/u1/reports/r1',
    auth: { uid: 'u2', email: 'u2@example.com', email_verified: true },
    payload: { id: 'r1', ownerId: 'u1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Immutable Field Mutation (ownerId)',
    operation: 'update',
    path: '/users/u1/reports/r1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { ownerId: 'u2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Terminal Final Lock Bypass by Non-Admin',
    operation: 'update',
    path: '/users/u1/reports/r1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { final: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'ID Poisoning (oversized or invalid characters)',
    operation: 'create',
    path: `/users/u1/reports/${'x'.repeat(200)}`,
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { id: 'x'.repeat(200), ownerId: 'u1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: '/users/u1/styleMeasurements/s1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'PII Cross-User Read',
    operation: 'get',
    path: '/users/u1/private/info',
    auth: { uid: 'u2', email: 'u2@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Orphaned Photo Write',
    operation: 'create',
    path: '/users/u1/reports/missing_report/photos/p1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { id: 'p1', ownerId: 'u1', reportId: 'missing_report' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unbounded Array / Resource Exhaustion',
    operation: 'create',
    path: '/users/u1/styleMeasurements/s1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: {
      id: 's1',
      ownerId: 'u1',
      styleNo: 'A'.repeat(150),
      sizes: Array(30).fill('M'),
    },
    expected: 'PERMISSION_DENIED',
  },
];
