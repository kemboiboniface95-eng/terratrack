# TerraTrack Firestore Security Specification

## 1. Data Invariants (Master Source of Truth: `/companies/{companyId}`)
1. **Strict Tenant Isolation**: Every contracting company is scoped to `/companies/{companyId}` where `companyId == request.auth.uid`. A user cannot read, list, create, update, or delete any document belonging to another company.
2. **Email Verification Gate**: All authenticated read/write operations on company data require `request.auth.token.email_verified == true`.
3. **Immutable Ownership & Timestamps**: `ownerUid` and `createdAt` must equal `request.auth.uid` and `request.time` at creation and can never change on update. `updatedAt` must always equal `request.time`.
4. **Master Gate Parent Check**: Subcollection writes (`jobs`, `quotes`, `dumpTickets`, `compliance`) verify that the parent `/companies/{companyId}` document exists and its `ownerUid` equals `request.auth.uid`.
5. **Strict Key Allowlists & Size Bounds**: Every `create` enforces `hasAll` and `hasOnly`. Every `update` validates the full incoming document via `isValid[Entity](incoming())` AND restricts changed keys with `affectedKeys().hasOnly(...)`. Every string and list enforces `.size()` limits.
6. **PII Isolation**: Company `email` is stored inside `/companies/{companyId}` and readable only by the verified owner (`companyId == request.auth.uid`). No blanket `isSignedIn()` reads exist anywhere.
7. **List Query Enforcement**: Every `allow list` verifies `resource.data.ownerUid == request.auth.uid` alongside `companyId == request.auth.uid` (no delegation to client).
8. **Path ID Poisoning Guard**: Every single-document operation (`get`, `create`, `update`, `delete`) validates document IDs via `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read**: User B attempts `get(/companies/userA/jobs/job-1)`. Expected: `PERMISSION_DENIED`.
2. **Cross-Tenant List**: User B attempts `list(/companies/userA/dumpTickets)`. Expected: `PERMISSION_DENIED`.
3. **Unverified Email Write**: User A with `email_verified: false` creates `/companies/userA`. Expected: `PERMISSION_DENIED`.
4. **Owner Spoofing**: User A creates `/companies/userA/jobs/job-9` with `ownerUid: "userB"`. Expected: `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: User A creates `/companies/userA/jobs/job-9` adding `isAdmin: true`. Expected: `PERMISSION_DENIED`.
6. **Immutable Field Tampering**: User A updates `ownerUid` or `createdAt` on an existing `DumpTicket`. Expected: `PERMISSION_DENIED`.
7. **Timestamp Forgery**: User A creates a `SavedQuote` with `createdAt: "1999-01-01T00:00:00Z"` instead of `serverTimestamp()`. Expected: `PERMISSION_DENIED`.
8. **ID Poisoning**: User A creates `/companies/userA/jobs/` with a 200-char or invalid-char ID (`"../evil$"`). Expected: `PERMISSION_DENIED`.
9. **Value Poisoning on Update**: User A updates a valid whitelisted field (`title`) with a 5,000-character string or integer. Expected: `PERMISSION_DENIED`.
10. **Inverted Schedule Window**: User A creates a `DispatchJob` where `endMinutes <= startMinutes`. Expected: `PERMISSION_DENIED`.
11. **Unbounded Array / Payload DoS**: User A creates a `SavedQuote` with 50 `polygons` or a `DumpTicket` with a 1MB `receiptPhotoUrl`. Expected: `PERMISSION_DENIED`.
12. **Orphaned Subcollection Write**: User A creates `/companies/userA/jobs/job-orphan` before `/companies/userA` exists. Expected: `PERMISSION_DENIED`.
