# Premium+ Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict PII Isolation**: `/users/{userId}` contains `email`, `displayName`, and `photoURL`. Only the owner (`request.auth.uid == userId`) can read or write it. Collection-wide `list` on `/users` is strictly denied (`false`).
2. **Verified Identity Writes**: All creates, updates, and deletes require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Master Gate Relational Sync**: Every subcollection document under `/users/{userId}/history/{videoId}` and `/users/{userId}/queue/{videoId}` requires the parent `/users/{userId}` document to exist (`exists(...)`), and `ownerId == request.auth.uid`.
4. **Immutable Ownership & Timestamps**: `uid`, `ownerId`, `videoId`, and `createdAt` can never be mutated after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Bounded Sizes & Anti-Shadow Keys**: Every string has an explicit `.size()` bound, every array has a strict max `.size()`, and every document uses `hasAll()` + `hasOnly()` on create and `affectedKeys().hasOnly()` on update.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-User PII Read**: User B calls `get(/users/userA)` -> DENIED.
2. **User Directory Enumeration**: User A calls `list(/users)` -> DENIED.
3. **Unverified Email Write**: Auth token with `email_verified: false` writes `/users/userA` -> DENIED.
4. **Shadow Field Injection**: Create `/users/userA` with extra `{ "isAdmin": true }` -> DENIED (`hasOnly`).
5. **Identity Spoofing**: User A creates `/users/userA` with `{ "uid": "userB" }` -> DENIED.
6. **Immutable Timestamp Tampering**: Update `/users/userA` changing `createdAt` -> DENIED.
7. **Forged Client Timestamp**: Create `/users/userA` with `updatedAt != request.time` -> DENIED.
8. **ID Poisoning**: Create `/users/userA/history/../../evil` or 200-char ID -> DENIED (`isValidId`).
9. **Array Overflow (Denial of Wallet)**: Update `pinnedTopics` with 25 entries (max 8) -> DENIED.
10. **Orphaned Subcollection Write**: Create `/users/userA/history/abc` when `/users/userA` does not exist -> DENIED (Master Gate).
11. **Value Poisoning on Allowed Key**: Update `prefs.volume` to `"loud"` or `9999` -> DENIED (`isValidUserProfile`).
12. **Subcollection Query Spoofing**: Query `/users/userB/queue` as User A -> DENIED (`resource.data.ownerId == request.auth.uid`).
