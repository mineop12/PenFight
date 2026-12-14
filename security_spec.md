# PEN FIGHT Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Owner-Only Profiles (`/users/{userId}`)**: Only the authenticated user whose `request.auth.uid == userId` may read, create, or update their profile. No blanket `list` queries are permitted.
2. **Private 6-Char Room Access (`/rooms/{roomId}`)**: Rooms are addressed by their 6-character code (`^[A-Z2-9]{6}$`). No `list` scraping of rooms is allowed; players can only `get` a specific room by code.
3. **Immutable Host Ownership**: `hostId`, `roomCode`, and `createdAt` can never be mutated after room creation.
4. **Two-Player Capacity**: A guest can only join when `existing().status == 'waiting'` and `existing().guestId == ''`, and must set `incoming().guestId == request.auth.uid`.
5. **Strict Turn Ownership (Anti-Cheat)**:
   - A shot action (`submitShot`) is ONLY allowed when `existing().status == 'playing'`, `existing().phase == 'aiming'`, and:
     - `existing().turn == 'p1'` AND `request.auth.uid == existing().hostId`, OR
     - `existing().turn == 'p2'` AND `request.auth.uid == existing().guestId`.
   - `incoming().turnSeq` MUST equal `existing().turnSeq + 1`.
   - `incoming().lastShot.by` MUST match `existing().turn`.
6. **Immutable Move Subcollection (`/rooms/{roomId}/moves/{moveId}`)**: Only the active turn's player (verified via parent room `get()`) may create a move record, and moves can never be updated or deleted.
7. **Server Timestamps**: All `createdAt` and `updatedAt` timestamps must match `request.time`.
8. **Bounded Strings & Arrays**: Display names <= 24 chars, emojis <= 8 chars, unlockedPens <= 16 entries, and shot velocities clamped within physical bounds.

## 2. The "Dirty Dozen" Attack Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Room Create**: `auth == null` creates `/rooms/AB23CD`.
2. **Spoofed Host ID**: User A creates `/rooms/AB23CD` with `hostId: 'user_B'`.
3. **Invalid Room Code Poisoning**: User A creates `/rooms/../../../evil` or 1.5KB room ID.
4. **Shadow Field Injection**: User A updates `/rooms/AB23CD` adding `{ isAdmin: true }`.
5. **Turn Hijack (Out-of-Turn Shot)**: Guest (`p2`) submits shot while `existing().turn == 'p1'`.
6. **Turn Sequence Replay**: Host submits shot with `turnSeq: existing().turnSeq` (not `+1`).
7. **Third-Party Intrusion**: User C (neither `hostId` nor `guestId`) attempts to update a full room.
8. **Host Takeover on Join**: Guest attempts to overwrite `hostId` while joining a waiting room.
9. **Score Tampering During Waiting**: Host tries to set `scores.p1 = 99` while `status == 'waiting'`.
10. **Velocity Exploit**: Player submits shot with `vx: 99999` exceeding physical cap `<= 60`.
11. **Profile PII / Other User Read**: User A attempts to `get` or `list` `/users/user_B`.
12. **Client Timestamp Forgery**: User A writes `updatedAt` with a spoofed past timestamp instead of `request.time`.
