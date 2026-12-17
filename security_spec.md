# Happy Mart Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Default Deny**: Any unmatched path (including `/test/connection`) denies all reads and writes.
2. **No Self-Assigned Admin**: Only the verified bootstrap admin (`polikanda25@gmail.com`) or a UID listed in `/admins/{uid}` holds admin privileges. Non-admin users may only register `/users/{uid}` with `role: "service"`, `active: true`, and `email == request.auth.token.email`.
3. **Email Verification Required**: Every write and every staff/admin privilege check requires `request.auth.token.email_verified == true`.
4. **PII Isolation**: `/users/{userId}` documents (containing `email` and `photoURL`) are readable only by `userId == request.auth.uid` or an Admin. Blanket `list` is Admin-only.
5. **Admin Margin Isolation**: Supplier `costPrice` lives exclusively in `/products/{productId}/costing/main`, readable and writable only by Admins.
6. **Master Gate for Line Items**: `/orders/{orderId}/items/{itemId}` inherits authorization from the parent `/orders/{orderId}` document via `get()` (or `getAfter()` during atomic batch creation).
7. **Atomic Stock Decrement**: A non-admin Service user may update `/products/{productId}` only to decrement `stock` (`0 <= incoming.stock < existing.stock`), changing only `['stock', 'lastOrderId', 'updatedAt']`, when `lastOrderId` references an order newly created in the same atomic batch/transaction owned by `request.auth.uid`.
8. **Strict Temporal Integrity & Immutability**: `createdAt == request.time` on create; `updatedAt == request.time` on create/update; `createdAt`, `createdBy`, `requestedBy`, and `uid` never change after creation.
9. **Terminal State Locking**: Once an order is `Delivered` or `Cancelled`, or a return is `Approved` or `Rejected`, non-admin users cannot mutate it. Admins retain override rights.
10. **Return Approval Separation**: Only Admins can transition `/returns/{returnId}` `status` to `Approved` or `Rejected`. Non-admins must create returns with `status: "Pending"`, `reviewedBy: ""`, `reviewedByName: ""`.
11. **Secure List Queries**: No blanket `allow list: if isSignedIn();`. Orders and returns list rules check `isAdmin() || resource.data.createdBy == request.auth.uid` (or `requestedBy`). Products and clients check `isAdmin() || (isStaff() && resource.data.active == true)`.
12. **No Shadow Fields or Oversized Strings**: Every `is string` enforces `.size()`; every entity validates exact `hasAll` and `hasOnly` keys plus regex-guarded IDs (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Registration**: Service user creates `/users/{uid}` with `{"role": "admin", ...}`.
2. **Role Escalation Update**: Service user updates `/users/{uid}` with `{"role": "admin", "updatedAt": "serverTimestamp"}`.
3. **Ghost Field / Shadow Write**: Service user creates `/orders/{id}` adding `"isApproved": true`.
4. **Unverified Admin Email Spoof**: Caller with `email: "polikanda25@gmail.com"`, `email_verified: false` attempts to read `/products/p1/costing/main`.
5. **Cross-User PII Read**: Service user A reads `/users/userB`.
6. **Service Reads Cost Margin**: Service user reads `/products/p1/costing/main`.
7. **Service Self-Approves Return**: Service user updates `/returns/r1` with `{"status": "Approved", "reviewedBy": "uid", "reviewedByName": "Self", "updatedAt": "serverTimestamp"}`.
8. **Service Creates Pre-Approved Return**: Service user creates `/returns/r2` with `{"status": "Approved", ...}`.
9. **Identity Spoofing on Order**: Service user A creates `/orders/o2` with `{"createdBy": "userB", ...}`.
10. **Orphaned Order / Fake Client**: Service user creates `/orders/o3` referencing nonexistent `clientId: "ghost_client"`.
11. **Client-Spoofed Timestamp**: Staff user creates `/orders/o4` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
12. **ID Poisoning & Unpaired Stock Sabotage**: Service user creates `/orders/a..1500chars` or decrements `/products/p1.stock` without creating a matching `/orders/{lastOrderId}` in the same batch.
