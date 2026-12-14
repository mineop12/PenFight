import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DESK_BOTTOM,
  DESK_LEFT,
  DESK_RIGHT,
  DESK_TOP,
  MAX_FLICK_SPEED,
  canExecuteOnlineLocalFlick,
  computeCpuShot,
  computeFlickImpulse,
  generateRoomCode,
  getInitialPenStates,
  getTargetWinsForFormat,
  isPenOffDesk,
  isValidRoomCodeFormat,
  resolveTurnOutcome,
  shouldCommitOnlineTurnSettlement,
  validateOnlineTurnMove,
} from './rules';
import { computeUnlockedPens, getPenById } from './pens';

test('generateRoomCode produces valid 6-character unambiguous uppercase codes', () => {
  for (let i = 0; i < 30; i++) {
    const code = generateRoomCode();
    assert.equal(code.length, 6);
    assert.equal(isValidRoomCodeFormat(code), true);
    assert.equal(/[OI01]/.test(code), false);
  }
});

test('getTargetWinsForFormat maps Best of 6 (bo6) to First to 4', () => {
  assert.equal(getTargetWinsForFormat('bo6'), 4);
});

test('isPenOffDesk detects on-desk pens and completely knocked-off pens', () => {
  const initial = getInitialPenStates();
  assert.equal(isPenOffDesk(initial.p1), false);
  assert.equal(isPenOffDesk(initial.p2), false);

  // Off left, right, top, bottom
  assert.equal(isPenOffDesk({ x: DESK_LEFT - 10, y: DESK_TOP + 200, angle: 0 }), true);
  assert.equal(isPenOffDesk({ x: DESK_RIGHT + 10, y: DESK_TOP + 200, angle: 0 }), true);
  assert.equal(isPenOffDesk({ x: DESK_LEFT + 300, y: DESK_TOP - 12, angle: 0 }), true);
  assert.equal(isPenOffDesk({ x: DESK_LEFT + 300, y: DESK_BOTTOM + 12, angle: 0 }), true);
});

test('computeFlickImpulse cancels tiny drags, launches opposite drag, clamps max speed, and adds spin for off-center flicks', () => {
  const pen = { x: 400, y: 360, angle: Math.PI / 2 };

  // Tiny drag is ignored
  const tiny = computeFlickImpulse({ pen, grabX: 400, grabY: 360, dragX: 395, dragY: 360 });
  assert.equal(tiny, null);

  // Drag left -> launches right
  const rightShot = computeFlickImpulse({ pen, grabX: 400, grabY: 360, dragX: 250, dragY: 360 });
  assert.ok(rightShot);
  assert.ok(rightShot.vx > 0);
  assert.equal(Math.abs(rightShot.vy) < 0.001, true);
  assert.equal(Math.abs(rightShot.spin) < 0.001, true);

  // Extreme drag is clamped at MAX_FLICK_SPEED
  const maxShot = computeFlickImpulse({ pen, grabX: 400, grabY: 360, dragX: -500, dragY: 360 });
  assert.ok(maxShot);
  assert.ok(Math.hypot(maxShot.vx, maxShot.vy) <= MAX_FLICK_SPEED + 0.01);
  assert.equal(maxShot.power, 1);

  // Off-center grab near tip produces nonzero angular spin
  const spinShot = computeFlickImpulse({ pen, grabX: 400, grabY: 430, dragX: 280, dragY: 430 });
  assert.ok(spinShot);
  assert.ok(Math.abs(spinShot.spin) > 0.05);
});

test('resolveTurnOutcome awards points properly for KO, self-KO, double-KO, and Best-of-6 match completion', () => {
  // No knockout -> switch turn
  const noKo = resolveTurnOutcome({
    p1Off: false,
    p2Off: false,
    activeTurn: 'p1',
    scores: { p1: 0, p2: 0 },
    targetWins: 4,
  });
  assert.equal(noKo.knockedOut, 'none');
  assert.equal(noKo.roundWinner, null);
  assert.equal(noKo.nextTurn, 'p2');
  assert.equal(noKo.matchWinner, null);

  // P1 knocks P2 off -> P1 gets point 1 of 4
  const ko1 = resolveTurnOutcome({
    p1Off: false,
    p2Off: true,
    activeTurn: 'p1',
    scores: { p1: 0, p2: 0 },
    targetWins: 4,
  });
  assert.equal(ko1.roundWinner, 'p1');
  assert.deepEqual(ko1.nextScores, { p1: 1, p2: 0 });
  assert.equal(ko1.matchWinner, null);

  // P1 knocks P2 off for 4th point -> P1 wins Best of 6 match
  const ko4 = resolveTurnOutcome({
    p1Off: false,
    p2Off: true,
    activeTurn: 'p1',
    scores: { p1: 3, p2: 2 },
    targetWins: 4,
  });
  assert.equal(ko4.matchWinner, 'p1');
  assert.deepEqual(ko4.nextScores, { p1: 4, p2: 2 });

  // Double KO on P1's shot -> P2 wins round (self-sacrifice rule)
  const doubleKo = resolveTurnOutcome({
    p1Off: true,
    p2Off: true,
    activeTurn: 'p1',
    scores: { p1: 0, p2: 0 },
    targetWins: 4,
  });
  assert.equal(doubleKo.knockedOut, 'both');
  assert.equal(doubleKo.roundWinner, 'p2');
});

test('validateOnlineTurnMove blocks out-of-turn players and cheated velocities', () => {
  const baseRoom = {
    status: 'playing' as const,
    phase: 'aiming' as const,
    turn: 'p1' as const,
    hostId: 'uid_host',
    guestId: 'uid_guest',
    turnSeq: 2,
  };
  const validShot = { vx: 18, vy: -4, spin: 0.1, hitX: 0, hitY: 0, power: 0.6 };

  assert.equal(validateOnlineTurnMove(baseRoom, 'uid_host', validShot).valid, true);
  assert.equal(validateOnlineTurnMove(baseRoom, 'uid_guest', validShot).valid, false);
  assert.equal(validateOnlineTurnMove(baseRoom, 'uid_stranger', validShot).valid, false);
  assert.equal(
    validateOnlineTurnMove(baseRoom, 'uid_host', { ...validShot, vx: 999 }).valid,
    false
  );
});

test('computeCpuShot aims strategically toward the player pen within physical limits', () => {
  const { p1, p2 } = getInitialPenStates();
  assert.notEqual(p1.y, p2.y, 'Opening stance should be diagonally staggered');

  const shot = computeCpuShot(p2, p1, () => 0.5);
  assert.ok(shot.vx < 0, 'CPU on right side should launch leftward toward P1');
  assert.ok(shot.vy > 0, 'CPU above P1 should angle downward toward staggered P1');
  assert.ok(Math.hypot(shot.vx, shot.vy) <= MAX_FLICK_SPEED + 0.01);
});

test('pen unlock progression unlocks pens cleanly based on wins and knockouts', () => {
  const starter = computeUnlockedPens({ wins: 0, knockouts: 0, unlockedPens: ['classic_blue'] });
  assert.ok(starter.includes('classic_blue'));
  assert.ok(starter.includes('red_ballpoint'));
  assert.ok(starter.includes('black_gel'));
  assert.equal(starter.includes('golden_chalk'), false);

  const champ = computeUnlockedPens({ wins: 5, knockouts: 4, unlockedPens: ['classic_blue'] });
  assert.ok(champ.includes('fountain_pen'));
  assert.ok(champ.includes('mechanical_pencil'));
  assert.ok(champ.includes('premium_metallic'));
  assert.ok(champ.includes('custom_colorful'));
  assert.ok(champ.includes('golden_chalk'));

  const custom = getPenById('custom_colorful', {
    barrel: '#112233',
    cap: '#445566',
    trim: '#778899',
  });
  assert.equal(custom.barrelColor, '#112233');
  assert.equal(custom.capColor, '#445566');
});

test('canExecuteOnlineLocalFlick prevents double-flicks while locked, resolving, or out of turn', () => {
  const aimingP1 = {
    status: 'playing' as const,
    phase: 'aiming' as const,
    turn: 'p1' as const,
  };

  assert.equal(
    canExecuteOnlineLocalFlick({ room: aimingP1, localSlot: 'p1', flickSlot: 'p1', actionLocked: false }),
    true
  );
  // Locked while previous shot/commit is still in flight
  assert.equal(
    canExecuteOnlineLocalFlick({ room: aimingP1, localSlot: 'p1', flickSlot: 'p1', actionLocked: true }),
    false
  );
  // Wrong phase (resolving / round_over)
  assert.equal(
    canExecuteOnlineLocalFlick({
      room: { ...aimingP1, phase: 'resolving' },
      localSlot: 'p1',
      flickSlot: 'p1',
      actionLocked: false,
    }),
    false
  );
  assert.equal(
    canExecuteOnlineLocalFlick({
      room: { ...aimingP1, phase: 'round_over' },
      localSlot: 'p1',
      flickSlot: 'p1',
      actionLocked: false,
    }),
    false
  );
  // Out of turn
  assert.equal(
    canExecuteOnlineLocalFlick({ room: aimingP1, localSlot: 'p2', flickSlot: 'p2', actionLocked: false }),
    false
  );
});

test('shouldCommitOnlineTurnSettlement prevents stale remote replays from flipping the turn back', () => {
  const p1ResolvingRoom = {
    status: 'playing' as const,
    phase: 'resolving' as const,
    turn: 'p1' as const,
    turnSeq: 1,
    lastShot: { vx: 12, vy: 0, spin: 0, hitX: 0, hitY: 0, power: 0.5, seq: 1, by: 'p1' as const },
  };

  // Active shooter P1 settles shot 1 -> allowed to commit
  assert.equal(
    shouldCommitOnlineTurnSettlement({
      room: p1ResolvingRoom,
      localSlot: 'p1',
      settledShotSlot: 'p1',
      settledShotSeq: 1,
      lastCommittedSeq: 0,
    }),
    true
  );

  // Duplicate settlement for the same turnSeq=1 -> blocked
  assert.equal(
    shouldCommitOnlineTurnSettlement({
      room: p1ResolvingRoom,
      localSlot: 'p1',
      settledShotSlot: 'p1',
      settledShotSeq: 1,
      lastCommittedSeq: 1,
    }),
    false
  );

  // Receiver P2 settles P1's shot AFTER Firestore already flipped room to P2 aiming -> blocked!
  const p2AimingAfterCommit = {
    status: 'playing' as const,
    phase: 'aiming' as const,
    turn: 'p2' as const,
    turnSeq: 1,
    lastShot: p1ResolvingRoom.lastShot,
  };
  assert.equal(
    shouldCommitOnlineTurnSettlement({
      room: p2AimingAfterCommit,
      localSlot: 'p2',
      settledShotSlot: 'p1',
      settledShotSeq: 1,
      lastCommittedSeq: 0,
    }),
    false
  );

  // Even if P2 somehow enters resolving on turnSeq=2, stale replay of P1's shot (shotSlot='p1', seq=1) -> blocked!
  const p2ResolvingShot2 = {
    status: 'playing' as const,
    phase: 'resolving' as const,
    turn: 'p2' as const,
    turnSeq: 2,
    lastShot: { vx: -10, vy: 2, spin: 0, hitX: 0, hitY: 0, power: 0.4, seq: 2, by: 'p2' as const },
  };
  assert.equal(
    shouldCommitOnlineTurnSettlement({
      room: p2ResolvingShot2,
      localSlot: 'p2',
      settledShotSlot: 'p1',
      settledShotSeq: 1,
      lastCommittedSeq: 0,
    }),
    false
  );

  // Confirmed fast local shot whose physics settled just before Firestore snapshot echo arrived -> allowed
  assert.equal(
    shouldCommitOnlineTurnSettlement({
      room: {
        status: 'playing',
        phase: 'aiming',
        turn: 'p1',
        turnSeq: 0,
        lastShot: null,
      },
      localSlot: 'p1',
      settledShotSlot: 'p1',
      settledShotSeq: 1,
      lastCommittedSeq: 0,
      confirmedLocalShotSeq: 1,
    }),
    true
  );
});

