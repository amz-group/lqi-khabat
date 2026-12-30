# Security Specification — Membership Form & Admin Dashboard

## 1. Data Invariants
1. **Public Write-Only Intake**: Unauthenticated applicants may submit a new membership form (`/submissions/{submissionId}`) with `status == 'new'` and `createdAt == request.time`, plus atomic compressed photo attachments in `/submissions/{submissionId}/attachments/{attachmentId}` verified via `existsAfter()`.
2. **Strict PII Isolation**: No unauthenticated user or non-admin authenticated user may `get`, `list`, `update`, or `delete` any submission or attachment document (contains full name, national ID, phone number, address, and ID card photos).
3. **Verified Admin RBAC**: Admin dashboard access requires Firebase authentication with `email_verified == true` AND either a bootstrapped owner email (`muhammadbarzan889@gmail.com`, `nawchakhabat@gmail.com`, `t7ramy721@gmail.com`) or a document in `/admins/{uid}`.
4. **Immutable Temporal Audit**: `createdAt` is strictly validated against `request.time` on create and immutable on update; `updatedAt` must equal `request.time`.
5. **Strict Key & Size Bounds**: All string fields enforce explicit `.size()` ceilings matching `firebase-blueprint.json`; shadow fields are rejected via `keys().hasOnly(...)`.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated List Scrape**: `GET /submissions` without auth -> DENIED.
2. **Non-Admin Authenticated PII Read**: `GET /submissions/{id}` as regular verified Google user -> DENIED.
3. **Unverified Admin Email Spoof**: `GET /submissions` with `email == 'muhammadbarzan889@gmail.com'` and `email_verified == false` -> DENIED.
4. **Shadow Field Injection on Create**: Creating submission with extra field `isAdmin: true` -> DENIED.
5. **Status Forgery on Create**: Public create with `status: 'approved'` instead of `'new'` -> DENIED.
6. **Secretariat Field Forgery on Public Create**: Public create attempting to write non-empty `secretariatOffice` -> DENIED (reserved for admin).
7. **Timestamp Spoofing on Create**: Setting `createdAt` to past/future client timestamp instead of `request.time` -> DENIED.
8. **ID Poisoning Attack**: Creating `/submissions/../../bad*id` or >128-char document ID -> DENIED.
9. **Resource Exhaustion (1MB String)**: Submitting `notes` with >1000 chars or `firstName` with >80 chars -> DENIED.
10. **Orphaned Attachment Upload**: Creating `/submissions/fakeId/attachments/att1` without parent submission existing -> DENIED.
11. **Oversized Image Blob**: Creating attachment with `dataUrl.size() > 250000` -> DENIED.
12. **Self-Privilege Escalation**: Non-admin attempting to create `/admins/{uid}` -> DENIED.


## Addendum: Mobile Number Uniqueness Lock (`/phoneLocks/{phoneHash}`)
- **Invariant**: Every normalized mobile number maps deterministically to a 64-char lowercase SHA-256 hex ID in `/phoneLocks/{phoneHash}`.
- **Zero-PII Exact Lookup**: Public `get` is restricted to a valid 64-char SHA-256 hex document ID (`isValidPhoneHash(phoneHash)`) and returns only opaque `{ submissionId, createdAt }` with zero PII; `list` remains strictly `isAdmin()` so locks can never be enumerated.
- **Duplicate Rejection**: `/phoneLocks/{phoneHash}` allows `create` only when `!exists(...)` and denies `update: if false`, making duplicate submissions impossible at the database layer.
- **Submission Binding**: Creating `/submissions/{submissionId}` requires a valid `mobileHash` whose `/phoneLocks/{mobileHash}` exists (pre-existing or created in the same atomic batch) and references the exact same `submissionId`.
- **Admin Cleanup**: Admins can delete `/phoneLocks/{phoneHash}` when deleting a submission so the number is released cleanly.
