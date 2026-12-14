# Pen Fight Competitive Rank & Multiplayer Security Specification

## Data Invariants
1. **Owner-Only Profile & Friends**: `/users/{userId}` and `/users/{userId}/friends/{friendUid}` are readable and writable only by `request.auth.uid == userId`. Zero list scraping on `/users`.
2. **PII-Free Public Leaderboard**: `/leaderboard/{userId}` stores only public competitive fields (`displayName`, `profileColor`, `selectedPenId`, `rankXp`, `rankTier`, `rankDivision`, W/L/KOs). Initial creation MUST start at `rankXp == 0` (`bronze`, division `1`).
3. **Server-Side Validated Rank XP**: Clients CANNOT arbitrarily edit `rankXp`, `rankTier`, or `rankDivision`. Every ranked XP update on `/leaderboard/{userId}` MUST occur atomically in a Firestore batch alongside creating an immutable `/rankedClaims/{claimId}` document where `firestore.rules` verifies:
   - The referenced `/rooms/{roomCode}` exists, has `isRanked == true`, `status == 'finished'`, `winner in ['p1', 'p2']`, `matchNumber == claim.matchNumber`, and `hostId != guestId`.
   - The caller is strictly `hostId` (`p1`) or `guestId` (`p2`).
   - `won` and `knockouts` match the authoritative room `winner` and `scores`.
   - `incoming().rankXp`, `rankTier`, and `rankDivision` match the exact deterministic server-side XP formula.
   - `claimId` has never been used before (`!exists`) and is immutable forever (`allow update, delete: if false`).
4. **Practice & Casual Rooms Isolated**: Practice vs CPU, Local 2P, and unranked Private Rooms (`isRanked == false`) can never satisfy the ranked claim rules and can never alter competitive rank.
5. **Skill-Based Matchmaking Integrity**: `/matchmakingQueue/{userId}` tickets MUST match the caller's verified `rankXp` from `/leaderboard/{userId}` on creation and can only transition to `matched` by another verified player pointing to a real open `isRanked == true` room they host.

## Dirty Dozen + Competitive Anti-Cheat Payloads
1. Unauthenticated read/write to any collection -> `PERMISSION_DENIED`.
2. Invalid roomCode path traversal (`../../../evil`) or oversized ID -> `PERMISSION_DENIED`.
3. Creating `/leaderboard/{uid}` with forged starting `rankXp: 5000` (`desk_legend`) -> `PERMISSION_DENIED`.
4. Updating `/leaderboard/{uid}` directly to boost `rankXp` without an atomic `/rankedClaims/{claimId}` -> `PERMISSION_DENIED`.
5. Claiming XP from a casual private room (`isRanked: false`) -> `PERMISSION_DENIED`.
6. Claiming XP from an unfinished room (`status: 'playing'`) -> `PERMISSION_DENIED`.
7. Double-claiming the same finished match (`claimId` already exists) -> `PERMISSION_DENIED`.
8. Forging `won: true` or inflated `knockouts: 3` when `room.winner` / `room.scores` disagree -> `PERMISSION_DENIED`.
9. Forging `rankXp` that differs from the server-side deterministic XP formula -> `PERMISSION_DENIED`.
10. Spoofing `rankXp` in `/matchmakingQueue/{uid}` to smurf against lower ranks -> `PERMISSION_DENIED`.
11. Out-of-turn shot hijack or velocity > 60 in `/rooms/{roomId}` -> `PERMISSION_DENIED`.
12. Shadow field injection (`isAdmin: true`) on any collection -> `PERMISSION_DENIED`.
