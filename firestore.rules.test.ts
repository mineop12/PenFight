import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isValidRoomCodeFormat, validateOnlineTurnMove } from './src/game/rules';

const rulesText = fs.readFileSync('firestore.rules', 'utf8');

test('Dirty Dozen #1-3: Default deny, auth gates, and roomCode regex hardening exist in firestore.rules', () => {
  assert.ok(rulesText.includes('allow read, write: if false;'));
  assert.ok(rulesText.includes("code.matches('^[A-Z2-9]{6}$')"));
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
  assert.equal(isValidRoomCodeFormat('../../../evil'), false);
  assert.equal(isValidRoomCodeFormat('A'.repeat(1500)), false);
  assert.equal(isValidRoomCodeFormat('AB23CD'), true);
});

test('Dirty Dozen #4, #10, #12: Shadow fields, velocity bounds, and server timestamps are strictly guarded', () => {
  assert.ok(rulesText.includes('data.keys().hasOnly(['));
  assert.ok(rulesText.includes('shot.vx >= -60 && shot.vx <= 60'));
  assert.ok(rulesText.includes('data.updatedAt == request.time'));
  assert.ok(rulesText.includes('incoming().createdAt == request.time'));
});

test('Dirty Dozen #5-9: Turn ownership, sequence monotonicity, immutability, and terminal locking are enforced', () => {
  assert.ok(rulesText.includes("existing().turn == 'p1' && isRoomHost()"));
  assert.ok(rulesText.includes("existing().turn == 'p2' && isRoomGuest()"));
  assert.ok(rulesText.includes('incoming().turnSeq == existing().turnSeq + 1'));
  assert.ok(rulesText.includes('incoming().hostId == existing().hostId'));
  assert.ok(rulesText.includes('incoming().isRanked == existing().isRanked'));
  assert.ok(rulesText.includes("existing().status == 'finished'"));

  const hijack = validateOnlineTurnMove(
    { status: 'playing', phase: 'aiming', turn: 'p1', hostId: 'u1', guestId: 'u2', turnSeq: 1 },
    'u2',
    { vx: 10, vy: 0, spin: 0, hitX: 0, hitY: 0, power: 0.4 }
  );
  assert.equal(hijack.valid, false);
});

test('Dirty Dozen #11: User profiles & friends forbid scraping and restrict access to owner', () => {
  assert.ok(rulesText.includes('match /users/{userId}'));
  assert.ok(rulesText.includes('allow list: if false;'));
  assert.ok(rulesText.includes('request.auth.uid == userId'));
  assert.ok(rulesText.includes('match /friends/{friendUid}'));
  assert.ok(rulesText.includes('resource.data.ownerUid == request.auth.uid'));
});

test('Competitive Rank Anti-Cheat: Server-side XP formula, atomic claims, and matchmaking rank verification exist in firestore.rules', () => {
  assert.ok(rulesText.includes('match /leaderboard/{userId}'));
  assert.ok(rulesText.includes('incoming().rankXp == 0'));
  assert.ok(rulesText.includes('expectedNextRankXp('));
  assert.ok(rulesText.includes('existsAfter(/databases/$(database)/documents/rankedClaims/$(incoming().lastClaimId))'));
  assert.ok(rulesText.includes('!exists(/databases/$(database)/documents/rankedClaims/$(incoming().lastClaimId))'));
  assert.ok(rulesText.includes('match /rankedClaims/{claimId}'));
  assert.ok(rulesText.includes('room.isRanked == true'));
  assert.ok(rulesText.includes('room.hostId != room.guestId'));
  assert.ok(rulesText.includes('match /matchmakingQueue/{userId}'));
  assert.ok(rulesText.includes('incoming().rankXp == get(/databases/$(database)/documents/leaderboard/$(request.auth.uid)).data.rankXp'));
  assert.ok(rulesText.includes("data.format == 'bo6'"));
  assert.ok(rulesText.includes('data.targetWins == 4'));
  assert.ok(rulesText.includes('data.knockouts <= 4'));
});
