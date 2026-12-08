# Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be created by the authenticated user matching `userId`, cannot self-assign `role: "Admin"` unless verified against the admin email or `/admins/{uid}`, and `uid` and `createdAt` are immutable.
2. A `UserPrivateInfo` document at `/users/{userId}/private/{docId}` isolates PII (`email`) and is readable/writable strictly by the owner (`request.auth.uid == userId`) or an Admin.
3. An `InspectionReport` at `/users/{userId}/reports/{reportId}` must have `ownerId == request.auth.uid == userId`, valid document IDs (`^[a-zA-Z0-9_\\-]+$`), bounded strings, server timestamps (`request.time`), and once `final == true`, only an Admin can unlock or modify it.
4. A `ReportPhoto` at `/users/{userId}/reports/{reportId}/photos/{photoId}` must belong to an existing parent report (`exists(...)`), match `ownerId == userId == request.auth.uid`, and cap `src` size to prevent 1MB exhaustion.
5. A `StyleMeasurement` at `/users/{userId}/styleMeasurements/{styleId}` must have `ownerId == userId == request.auth.uid`, bounded `sizes` (<= 20) and `pts` (<= 80), and valid `readCols` (1..12).
6. A `ProductionReport` at `/users/{userId}/production/{prodId}` must have `ownerId == userId == request.auth.uid` and bounded `cols` (<= 40) and `rows` (<= 200).
7. A `UserConfig` at `/users/{userId}/config/{configId}` must have `ownerId == userId == request.auth.uid` and `updatedAt == request.time`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading or writing `/users/u1/reports/r1` without `request.auth`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempting to create `/users/u1/reports/r1`.
3. **Self-Assigned Admin Privilege Escalation**: Non-admin user creating `/users/u1` with `{ role: "Admin" }`.
4. **Shadow / Ghost Field Injection**: Creating a report with an extra undeclared field `{ ghostAdmin: true }`.
5. **Cross-Tenant Identity Spoofing**: User `u2` writing to `/users/u1/reports/r1` or setting `ownerId: "u1"`.
6. **Immutable Field Mutation**: Updating `ownerId` or `createdAt` on an existing `InspectionReport`.
7. **Terminal Final Lock Bypass**: Non-admin attempting to edit or unlock a report where `existing().final == true`.
8. **ID Poisoning (1.5KB Document ID)**: Creating `/users/u1/reports/<1500-char-id>` or invalid characters `$bad/id`.
9. **Client Timestamp Forgery**: Creating a report with a forged client `createdAt` instead of `request.time`.
10. **PII Cross-User Read**: User `u2` attempting `get` on `/users/u1/private/info`.
11. **Orphaned Photo Write**: Creating `/users/u1/reports/nonexistent/photos/p1` when parent report does not exist.
12. **Unbounded Array / Resource Exhaustion**: Writing `StyleMeasurement` with `sizes` array length > 20 or `styleNo` > 120 chars.
