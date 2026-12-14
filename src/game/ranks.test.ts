import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RANK_TIERS,
  buildRankedClaimId,
  calculateRankedMatchXp,
  getMatchmakingXpWindow,
  getRankProgress,
  selectBestRankedOpponent,
} from './ranks';

test('7 competitive ranks have strictly progressive XP thresholds and divisions I-III', () => {
  assert.equal(RANK_TIERS.length, 7);
  assert.deepEqual(
    RANK_TIERS.map((t) => t.name),
    ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master', 'Desk Legend']
  );

  for (let i = 1; i < RANK_TIERS.length; i++) {
    assert.ok(RANK_TIERS[i].minXp > RANK_TIERS[i - 1].minXp);
    assert.ok(RANK_TIERS[i].divisionStep > RANK_TIERS[i - 1].divisionStep);
  }

  assert.equal(getRankProgress(0).fullLabel, 'Bronze I');
  assert.equal(getRankProgress(100).fullLabel, 'Bronze II');
  assert.equal(getRankProgress(250).fullLabel, 'Bronze III');
  assert.equal(getRankProgress(300).fullLabel, 'Silver I');
  assert.equal(getRankProgress(750).fullLabel, 'Gold I');
  assert.equal(getRankProgress(1350).fullLabel, 'Platinum I');
  assert.equal(getRankProgress(2175).fullLabel, 'Diamond I');
  assert.equal(getRankProgress(3225).fullLabel, 'Master I');
  assert.equal(getRankProgress(4575).fullLabel, 'Desk Legend I');
  assert.equal(getRankProgress(5775).fullLabel, 'Desk Legend III');
  assert.equal(getRankProgress(9999).isMaxDivision, true);
});

test('winning ranked matches awards base XP + KO bonuses and detects division & tier promotions', () => {
  // Bronze I -> Bronze II promotion (65 + 55 = 120)
  const promoDiv = calculateRankedMatchXp(65, true, 2);
  assert.equal(promoDiv.totalDelta, 55);
  assert.equal(promoDiv.after.xp, 120);
  assert.equal(promoDiv.after.fullLabel, 'Bronze II');
  assert.equal(promoDiv.outcome, 'promoted');
  assert.equal(promoDiv.tierChanged, false);

  // Bronze III -> Silver I major tier promotion (260 + 65 = 325)
  const promoTier = calculateRankedMatchXp(260, true, 3);
  assert.equal(promoTier.totalDelta, 65);
  assert.equal(promoTier.after.fullLabel, 'Silver I');
  assert.equal(promoTier.outcome, 'promoted');
  assert.equal(promoTier.tierChanged, true);
});

test('losing ranked matches reduces a small amount of XP, floors at 0, and detects demotions', () => {
  // Floors cleanly at 0 XP
  const floorLoss = calculateRankedMatchXp(5, false, 0);
  assert.equal(floorLoss.after.xp, 0);
  assert.equal(floorLoss.totalDelta, -5);
  assert.equal(floorLoss.outcome, 'unchanged');

  // Silver I (305 XP) losing with 0 KOs (-14 XP -> 291 XP, Bronze III demotion)
  const demote = calculateRankedMatchXp(305, false, 0);
  assert.equal(demote.totalDelta, -14);
  assert.equal(demote.after.xp, 291);
  assert.equal(demote.after.fullLabel, 'Bronze III');
  assert.equal(demote.outcome, 'demoted');
  assert.equal(demote.tierChanged, true);

  // Scoring KOs during a loss softens the reduction slightly but stays negative
  const closeLoss = calculateRankedMatchXp(800, false, 2);
  assert.equal(closeLoss.totalDelta, -12); // Gold penalty -18 + 2*3
  assert.equal(closeLoss.after.xp, 788);
});

test('ranked matchmaking prioritizes closest-rank opponents and expands window over time', () => {
  const now = 1_000_000;
  const candidates = [
    { uid: 'self', displayName: 'Me', rankXp: 800, format: 'bo6' as const, heartbeatMs: now - 1000, status: 'searching' as const },
    { uid: 'far', displayName: 'Legend', rankXp: 4800, format: 'bo6' as const, heartbeatMs: now - 2000, status: 'searching' as const },
    { uid: 'close', displayName: 'GoldRival', rankXp: 890, format: 'bo6' as const, heartbeatMs: now - 1500, status: 'searching' as const },
    { uid: 'stale', displayName: 'Ghost', rankXp: 800, format: 'bo6' as const, heartbeatMs: now - 60_000, status: 'searching' as const },
  ];

  // Tight initial window (±250 XP): picks close GoldRival, ignores self/stale/far
  assert.equal(getMatchmakingXpWindow(2), 250);
  const picked = selectBestRankedOpponent('self', 800, 'bo6', candidates, 2, now);
  assert.equal(picked?.uid, 'close');

  // If only far opponent exists, skipped at 2s, matched at 26s open window
  const onlyFar = candidates.filter((c) => c.uid === 'far');
  assert.equal(selectBestRankedOpponent('self', 800, 'bo6', onlyFar, 2, now), null);
  assert.equal(selectBestRankedOpponent('self', 800, 'bo6', onlyFar, 26, now)?.uid, 'far');

  // Best of 6 (4 KOs) ranked win XP: +35 base + 4*10 KO bonus = +75 XP
  const bo6Win = calculateRankedMatchXp(0, true, 4);
  assert.equal(bo6Win.knockouts, 4);
  assert.equal(bo6Win.totalDelta, 75);

  // Deterministic claim ID format
  assert.equal(buildRankedClaimId('K7M4P9', 2, 'user_123'), 'K7M4P9_m2_user_123');
});
