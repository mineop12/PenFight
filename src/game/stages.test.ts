import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DESK_BOTTOM,
  DESK_LEFT,
  DESK_RIGHT,
  DESK_TOP,
  getInitialPenStates,
  PEN_LENGTH,
  validateOnlineTurnMove,
} from './rules';
import {
  computeKoCallout,
  computeTimeoutNudgeImpulse,
  decodeFriendlyRoomConfig,
  DESK_STAGES,
  encodeFriendlyRoomConfig,
  getDeskStageById,
  getEffectivePenPhysics,
  isConfigReactionTag,
} from './stages';

test('all desk stages keep obstacles strictly inside desk bounds and clear of initial pen spawns', () => {
  const spawns = getInitialPenStates();
  assert.equal(getDeskStageById('classic').obstacles.length, 0);

  for (const stage of DESK_STAGES) {
    for (const obs of stage.obstacles) {
      const halfW = obs.width * 0.5;
      const halfH = obs.height * 0.5;
      assert.ok(obs.x - halfW >= DESK_LEFT + 10, `${stage.id}/${obs.id} inside left edge`);
      assert.ok(obs.x + halfW <= DESK_RIGHT - 10, `${stage.id}/${obs.id} inside right edge`);
      assert.ok(obs.y - halfH >= DESK_TOP + 10, `${stage.id}/${obs.id} inside top edge`);
      assert.ok(obs.y + halfH <= DESK_BOTTOM - 10, `${stage.id}/${obs.id} inside bottom edge`);

      for (const pen of [spawns.p1, spawns.p2]) {
        const dist = Math.hypot(obs.x - pen.x, obs.y - pen.y);
        const minClearance = Math.max(halfW, halfH) + PEN_LENGTH * 0.35;
        assert.ok(
          dist > minClearance,
          `${stage.id}/${obs.id} (${dist.toFixed(1)}px) must not overlap spawn pen`
        );
      }
    }
  }
});

test('friendly room config encodes/decodes cleanly within Firestore 12-char reaction limit', () => {
  for (const stage of DESK_STAGES) {
    for (const penClassesEnabled of [false, true]) {
      const tag = encodeFriendlyRoomConfig({ stageId: stage.id, penClassesEnabled });
      assert.ok(tag.length >= 1 && tag.length <= 12, `tag "${tag}" fits Firestore bounds`);
      assert.equal(isConfigReactionTag(tag), true);
      const decoded = decodeFriendlyRoomConfig(tag);
      assert.deepEqual(decoded, { stageId: stage.id, penClassesEnabled });
    }
  }
  assert.equal(isConfigReactionTag('🔥'), false);
  assert.equal(decodeFriendlyRoomConfig('🔥'), null);
});

test('pen physics classes stay equal when disabled (Ranked) and differentiate when enabled (Friendly)', () => {
  const rankedHeavy = getEffectivePenPhysics('premium_metallic', false);
  const rankedAgile = getEffectivePenPhysics('mechanical_pencil', false);
  assert.equal(rankedHeavy.mass, rankedAgile.mass);
  assert.equal(rankedHeavy.speedMultiplier, 1);
  assert.equal(rankedAgile.speedMultiplier, 1);

  const friendlyHeavy = getEffectivePenPhysics('premium_metallic', true);
  const friendlyAgile = getEffectivePenPhysics('mechanical_pencil', true);
  const friendlyTrick = getEffectivePenPhysics('fountain_pen', true);
  assert.ok(friendlyHeavy.mass > friendlyAgile.mass);
  assert.ok(friendlyAgile.speedMultiplier > friendlyHeavy.speedMultiplier);
  assert.ok(friendlyTrick.spinMultiplier > friendlyHeavy.spinMultiplier);
});

test('Ranked shot clock timeout nudge produces a valid, bounded online impulse', () => {
  const spawns = getInitialPenStates();
  const impulse = computeTimeoutNudgeImpulse(spawns.p1, spawns.p2);
  const check = validateOnlineTurnMove(
    {
      status: 'playing',
      phase: 'aiming',
      turn: 'p1',
      hostId: 'host_u1',
      guestId: 'guest_u2',
      turnSeq: 2,
    },
    'host_u1',
    impulse
  );
  assert.equal(check.valid, true);
  assert.ok(impulse.power > 0 && impulse.power < 0.25);
});

test('computeKoCallout selects sharp style callouts for bank shots, whip spin, smash, double drop, and self-KO', () => {
  assert.equal(
    computeKoCallout({
      knockedOut: 'p2',
      activeTurn: 'p1',
      roundWinner: 'p1',
      winnerName: 'Maya',
      collisionsThisTurn: 1,
      obstacleHitsThisTurn: 1,
      hardestFlickPower: 68,
      absSpin: 0.05,
    })?.headline,
    'BANK SHOT KO!'
  );

  assert.equal(
    computeKoCallout({
      knockedOut: 'p2',
      activeTurn: 'p1',
      roundWinner: 'p1',
      winnerName: 'Maya',
      collisionsThisTurn: 1,
      obstacleHitsThisTurn: 0,
      hardestFlickPower: 70,
      absSpin: 0.24,
    })?.headline,
    'WHIP SPIN KO!'
  );

  assert.equal(
    computeKoCallout({
      knockedOut: 'p2',
      activeTurn: 'p1',
      roundWinner: 'p1',
      winnerName: 'Maya',
      collisionsThisTurn: 1,
      obstacleHitsThisTurn: 0,
      hardestFlickPower: 92,
      absSpin: 0.04,
    })?.headline,
    'POWER SMASH!'
  );

  assert.equal(
    computeKoCallout({
      knockedOut: 'both',
      activeTurn: 'p1',
      roundWinner: 'p2',
      winnerName: 'Leo',
      collisionsThisTurn: 1,
      obstacleHitsThisTurn: 0,
      hardestFlickPower: 90,
      absSpin: 0.05,
    })?.headline,
    'DOUBLE DROP!'
  );

  assert.equal(
    computeKoCallout({
      knockedOut: 'p1',
      activeTurn: 'p1',
      roundWinner: 'p2',
      winnerName: 'Leo',
      collisionsThisTurn: 0,
      obstacleHitsThisTurn: 0,
      hardestFlickPower: 95,
      absSpin: 0,
    })?.headline,
    'OWN GOAL!'
  );
});
