import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DESK_BOTTOM,
  DESK_LEFT,
  DESK_RIGHT,
  DESK_TOP,
  MAX_FLICK_SPEED,
  computeCpuShot,
  computeFlickImpulse,
  generateRoomCode,
  getInitialPenStates,
  getTargetWinsForFormat,
  isPenOffDesk,
  isValidRoomCodeFormat,
  resolveTurnOutcome,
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

test('getTargetWinsForFormat maps classic, bo3, and bo5 accurately', () => {
  assert.equal(getTargetWinsForFormat('classic'), 1);
  assert.equal(getTargetWinsForFormat('bo3'), 2);
  assert.equal(getTargetWinsForFormat('bo5'), 3);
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

test('resolveTurnOutcome awards points properly for KO, self-KO, double-KO, and Best-of-3 match completion', () => {
  // No knockout -> switch turn
  const noKo = resolveTurnOutcome({
    p1Off: false,
    p2Off: false,
    activeTurn: 'p1',
    scores: { p1: 0, p2: 0 },
    targetWins: 2,
  });
  assert.equal(noKo.knockedOut, 'none');
  assert.equal(noKo.roundWinner, null);
  assert.equal(noKo.nextTurn, 'p2');
  assert.equal(noKo.matchWinner, null);

  // P1 knocks P2 off -> P1 gets point 1 of 2
  const ko1 = resolveTurnOutcome({
    p1Off: false,
    p2Off: true,
    activeTurn: 'p1',
    scores: { p1: 0, p2: 0 },
    targetWins: 2,
  });
  assert.equal(ko1.roundWinner, 'p1');
  assert.deepEqual(ko1.nextScores, { p1: 1, p2: 0 });
  assert.equal(ko1.matchWinner, null);

  // P1 knocks P2 off again -> P1 wins Bo3 match
  const ko2 = resolveTurnOutcome({
    p1Off: false,
    p2Off: true,
    activeTurn: 'p1',
    scores: { p1: 1, p2: 0 },
    targetWins: 2,
  });
  assert.equal(ko2.matchWinner, 'p1');
  assert.deepEqual(ko2.nextScores, { p1: 2, p2: 0 });

  // Double KO on P1's shot -> P2 wins round (self-sacrifice rule)
  const doubleKo = resolveTurnOutcome({
    p1Off: true,
    p2Off: true,
    activeTurn: 'p1',
    scores: { p1: 0, p2: 0 },
    targetWins: 2,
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
