/**
 * Firestore Security Rules TDD Suite (Phase 0)
 * Verifies the "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.
 * Designed to execute against the Firebase Firestore Emulator via @firebase/rules-unit-testing.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface AdversarialCase {
  id: string;
  title: string;
  actor: {
    uid: string;
    email: string;
    email_verified: boolean;
  };
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  targetPath: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 'DD-01',
    title: 'Self-admin registration on /users/{uid}',
    actor: { uid: 'svc_1', email: 'svc1@happymart.in', email_verified: true },
    operation: 'create',
    targetPath: 'users/svc_1',
    payload: { uid: 'svc_1', role: 'admin', email: 'svc1@happymart.in', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    title: 'Role escalation via update on /users/{uid}',
    actor: { uid: 'svc_1', email: 'svc1@happymart.in', email_verified: true },
    operation: 'update',
    targetPath: 'users/svc_1',
    payload: { role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    title: 'Shadow/ghost field on order creation',
    actor: { uid: 'svc_1', email: 'svc1@happymart.in', email_verified: true },
    operation: 'create',
    targetPath: 'orders/ord_shadow',
    payload: { orderNumber: 'ORD-9999', isApproved: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    title: 'Unverified bootstrap admin email spoof',
    actor: { uid: 'spoof_1', email: 'polikanda25@gmail.com', email_verified: false },
    operation: 'get',
    targetPath: 'products/prod_oil/costing/main',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    title: 'Cross-user PII read on /users/{otherUid}',
    actor: { uid: 'svc_1', email: 'svc1@happymart.in', email_verified: true },
    operation: 'get',
    targetPath: 'users/svc_2',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    title: 'Service staff reads admin-only product costing',
    actor: { uid: 'svc_1', email: 'svc1@happymart.in', email_verified: true },
    operation: 'get',
    targetPath: 'products/prod_oil/costing/main',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    title: 'Service staff self-approves a credit return',
    actor: { uid: 'svc_1', email: 'svc1@happymart.in', email_verified: true },
    operation: 'update',
    targetPath: 'returns/ret_1',
    payload: { status: 'Approved', reviewedBy: 'svc_1', reviewedByName: 'Svc 1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    title: 'Service staff creates pre-approved return',
    actor: { uid: 'svc_1', email: 'svc1@happymart.in', email_verified: true },
    operation: 'create',
    targetPath: 'returns/ret_2',
    payload: { status: 'Approved', requestedBy: 'svc_1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    title: 'Identity spoofing createdBy on new order',
    actor: { uid: 'svc_1', email: 'svc1@happymart.in', email_verified: true },
    operation: 'create',
    targetPath: 'orders/ord_spoof',
    payload: { createdBy: 'svc_2', status: 'Pending' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    title: 'Orphaned order referencing nonexistent client',
    actor: { uid: 'svc_1', email: 'svc1@happymart.in', email_verified: true },
    operation: 'create',
    targetPath: 'orders/ord_orphan',
    payload: { clientId: 'nonexistent_client', createdBy: 'svc_1', status: 'Pending' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    title: 'Client-spoofed historical createdAt timestamp',
    actor: { uid: 'svc_1', email: 'svc1@happymart.in', email_verified: true },
    operation: 'create',
    targetPath: 'orders/ord_time',
    payload: { createdAt: '2020-01-01T00:00:00Z', createdBy: 'svc_1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    title: 'ID poisoning & unpaired stock decrement without atomic order',
    actor: { uid: 'svc_1', email: 'svc1@happymart.in', email_verified: true },
    operation: 'update',
    targetPath: 'products/prod_oil',
    payload: { stock: 0, lastOrderId: 'does_not_exist' },
    expected: 'PERMISSION_DENIED',
  },
];

export function loadRulesSource(): string {
  const prodPath = path.resolve(process.cwd(), 'firestore.rules');
  const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
  return fs.readFileSync(fs.existsSync(prodPath) ? prodPath : draftPath, 'utf8');
}

export function assertRulesCoverAllCollections(): void {
  const src = loadRulesSource();
  const requiredMatches = [
    'match /{document=**}',
    'match /admins/{adminId}',
    'match /users/{userId}',
    'match /products/{productId}',
    'match /costing/{docId}',
    'match /restocks/{restockId}',
    'match /clients/{clientId}',
    'match /orders/{orderId}',
    'match /items/{itemId}',
    'match /returns/{returnId}',
    'match /settings/{settingId}',
    'match /meta/{metaId}',
  ];
  for (const snippet of requiredMatches) {
    if (!src.includes(snippet)) {
      throw new Error(`Missing rules block: ${snippet}`);
    }
  }
}
