# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Default Deny**: All unauthenticated requests to private resources and unmatched paths are denied (`allow read, write: if false`).
2. **Approved Admin RBAC & Guest QR Check-In**: Managing `/admins/{uid}` and approving `/adminRequests/{uid}` is restricted strictly to the verified Super Admin (`nday7887@gmail.com`). Signed-in users without approval may only create/read their own `/adminRequests/{uid}` document (`status == 'pending'`). Session creation, updates, and deletion require an approved Admin (`isApprovedAdmin()`), while all session reads, entries PII (`entries`), and photos (`photos`) remain strictly isolated per owner UID (`ownerId == request.auth.uid`) with zero cross-tenant bypass. Unauthenticated QR participants (`request.auth == null`) may only `get` a public session, `create` an entry with `submittedBy == 'public_qr'` when `isPublicCheckIn == true`, and read/list non-PII `publicEntries` when `allowParticipantViewList == true`.
3. **Session Ownership**: Every `AttendanceSession` must have `ownerId == request.auth.uid` on creation, and `ownerId` and `createdAt` are immutable on updates.
4. **Orphan Prevention & Relational Sync**: Every `AttendanceEntry`, `PublicAttendanceEntry`, and `AppendixPhoto` must reference an existing parent `/sessions/{sessionId}` document via `exists()` / `get()`, match `sessionId` to the path parameter, and match `sessionOwnerId` / `ownerId` to the parent session's `ownerId`.
5. **PII Isolation (Split Collection Strategy)**: `AttendanceEntry` documents contain participant phone numbers (`phone`) and signatures (`signature`). `get` and `list` access on `entries` is strictly restricted to the session owner (`sessionOwnerId == request.auth.uid`) or verified entry submitter (`submittedBy == request.auth.uid`)—never unauthenticated reads, and never `get()` inside `allow list`. Public viewing uses the isolated `publicEntries` subcollection containing only `fullName`, `gender`, `role`, optional `signature`, `isPublicCheckIn`, and `allowParticipantViewList` (never `phone`).
6. **Temporal & Volumetric Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time`. All string fields enforce explicit `.size()` bounds and strict `keys().hasAll(...)` / `keys().hasOnly(...)` schema enforcement.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Session Creation**: `auth = null`, creating `/sessions/room_1` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `auth = { uid: 'u1', token: { email_verified: false } }`, creating `/sessions/room_1` -> `PERMISSION_DENIED`.
3. **Owner Spoofing**: `auth.uid = 'u1'`, creating `/sessions/room_1` with `ownerId: 'u2'` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Session**: Creating `/sessions/room_1` with extra ghost field `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Client Timestamp Forgery**: Creating `/sessions/room_1` with `createdAt: Timestamp(2020-01-01)` instead of `request.time` -> `PERMISSION_DENIED`.
6. **ID Poisoning (1.5KB ID)**: Creating `/sessions/${'a'.repeat(500)}` -> `PERMISSION_DENIED`.
7. **Orphaned Entry Write**: Creating `/sessions/nonexistent/entries/e1` -> `PERMISSION_DENIED`.
8. **Cross-Owner Entry Forgery**: `auth.uid = 'attacker'`, creating `/sessions/room_1/entries/e1` where `room_1.isPublicCheckIn == false` -> `PERMISSION_DENIED`.
9. **Wrong `sessionOwnerId` Injection**: Submitting entry to public session `room_1` (owned by `owner1`) with `sessionOwnerId: 'attacker'` -> `PERMISSION_DENIED`.
10. **PII Blanket Read / Scrape**: `auth.uid = 'other_user'` or `auth = null`, attempting `get` or `list` on `/sessions/room_1/entries` owned by `owner1` -> `PERMISSION_DENIED`.
11. **PII Leak Attempt on `publicEntries`**: Submitting `/sessions/room_1/publicEntries/e1` with `phone` shadow field -> `PERMISSION_DENIED`.
12. **Immutable Field Tampering**: Updating `/sessions/room_1` to change `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
