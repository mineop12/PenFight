import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getInitialPenStates, getTargetWinsForFormat, isValidRoomCodeFormat, validateOnlineTurnMove } from './src/game/rules';
import { DEFAULT_CUSTOM_COLORS, PEN_CATALOG } from './src/game/pens';

const rulesText = fs.readFileSync('firestore.rules', 'utf8');

test('Dirty Dozen #1-3: Default deny, auth gates, and clean RE2 roomCode/ID hardening exist in firestore.rules', () => {
  assert.ok(rulesText.includes('allow read, write: if false;'));
  assert.ok(rulesText.includes("code.matches('^[A-Z2-9]{6}$')"));
  assert.ok(rulesText.includes("id.matches('^[a-zA-Z0-9_-]+$')"));
  assert.ok(!rulesText.includes('\\\\-'), 'Avoid double-escaped hyphens in RE2 character classes');
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
  assert.equal(isValidRoomCodeFormat('../../../evil'), false);
  assert.equal(isValidRoomCodeFormat('A'.repeat(1500)), false);
  assert.equal(isValidRoomCodeFormat('AB23CD'), true);
});

test('Dirty Dozen #4, #10, #12: Shadow fields, velocity bounds, and server timestamps are strictly guarded', () => {
  assert.ok(rulesText.includes('keys.size() == 23'));
  assert.ok(rulesText.includes('keys.hasOnly(['));
  assert.ok(rulesText.includes('shot.vx >= -60 && shot.vx <= 60'));
  assert.ok(rulesText.includes('isServerTime(data.updatedAt)'));
  assert.ok(rulesText.includes('isServerTime(data.createdAt)'));
  assert.ok(rulesText.includes('ts == request.time'));
});

test('Dirty Dozen #5-9: Turn ownership, sequence monotonicity, immutability, and terminal locking are enforced', () => {
  assert.ok(rulesText.includes("prev.turn == 'p1' && isHost"));
  assert.ok(rulesText.includes("prev.turn == 'p2' && isGuest"));
  assert.ok(rulesText.includes('data.turnSeq == prev.turnSeq + 1'));
  assert.ok(rulesText.includes('data.hostId == prev.hostId'));
  assert.ok(rulesText.includes('data.isRanked == prev.isRanked'));
  assert.ok(rulesText.includes("prev.status == 'finished'"));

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
  assert.ok(rulesText.includes("(data.format == 'bo6' && data.targetWins == 4)"));
  assert.ok(rulesText.includes('data.knockouts <= 4'));
});

test('Private Room Create Payload matches every firestore.rules key, allowlist, and bound', () => {
  const uid = 'IlljCLz9EAei3Y9iNvopeXnBdiu1';
  const roomCode = 'RRWQRD';
  const initialPens = getInitialPenStates();
  const payload = {
    roomCode,
    hostId: uid,
    guestId: '',
    isRanked: false,
    matchNumber: 1,
    status: 'waiting',
    format: 'bo6' as const,
    targetWins: getTargetWinsForFormat('bo6'),
    turn: 'p1',
    turnSeq: 0,
    phase: 'aiming',
    roundNumber: 1,
    scores: { p1: 0, p2: 0 },
    hostProfile: {
      uid,
      displayName: 'Desk Champ',
      profileColor: '#2563EB',
      penId: 'classic_blue',
      customPenColors: { ...DEFAULT_CUSTOM_COLORS },
      rankXp: 0,
      ready: true,
      connected: true,
      lastSeen: Date.now(),
    },
    guestProfile: null,
    penStates: initialPens,
    lastShot: null,
    lastReaction: null,
    winner: null,
    rematchVotes: { p1: false, p2: false },
    stats: { totalShots: 0, collisions: 0, hardestFlick: 0 },
    createdAt: 'SERVER_TIMESTAMP',
    updatedAt: 'SERVER_TIMESTAMP',
  };

  const expectedRoomKeys = [
    'roomCode', 'hostId', 'guestId', 'isRanked', 'matchNumber',
    'status', 'format', 'targetWins',
    'turn', 'turnSeq', 'phase', 'roundNumber', 'scores',
    'hostProfile', 'guestProfile', 'penStates', 'lastShot', 'lastReaction',
    'winner', 'rematchVotes', 'stats', 'createdAt', 'updatedAt',
  ];
  assert.equal(Object.keys(payload).length, 23);
  assert.deepEqual(Object.keys(payload).sort(), [...expectedRoomKeys].sort());
  assert.equal(isValidRoomCodeFormat(payload.roomCode), true);
  assert.equal(/^[a-zA-Z0-9_-]+$/.test(payload.hostId), true);
  assert.equal(payload.targetWins, 4);
  assert.equal(Object.keys(payload.hostProfile).length, 9);
  assert.equal(Object.keys(payload.hostProfile.customPenColors).length, 3);
  assert.ok(payload.penStates.p1.x >= -600 && payload.penStates.p1.x <= 1600);
  assert.ok(payload.penStates.p1.y >= -600 && payload.penStates.p1.y <= 1200);
  assert.ok(payload.penStates.p2.x >= -600 && payload.penStates.p2.x <= 1600);
  assert.ok(payload.penStates.p2.y >= -600 && payload.penStates.p2.y <= 1200);

  // Every catalog pen ID must be allowlisted in firestore.rules
  for (const pen of PEN_CATALOG) {
    assert.ok(rulesText.includes(`'${pen.id}'`), `Pen ID ${pen.id} missing from firestore.rules allowlist`);
  }
});
