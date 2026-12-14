import type { MatchFormat, RankDivision, RankTier } from './types';

export interface RankTierDefinition {
  id: RankTier;
  index: number;
  name: string;
  shortName: string;
  minXp: number;
  divisionStep: number;
  lossPenalty: number;
  primaryColor: string;
  secondaryColor: string;
  badgeBg: string;
  borderColor: string;
  textColor: string;
}

export const RANK_TIERS: readonly RankTierDefinition[] = [
  {
    id: 'bronze',
    index: 0,
    name: 'Bronze',
    shortName: 'BRZ',
    minXp: 0,
    divisionStep: 100,
    lossPenalty: 10,
    primaryColor: '#b45309',
    secondaryColor: '#f59e0b',
    badgeBg: '#fef3c7',
    borderColor: '#d97706',
    textColor: '#78350f',
  },
  {
    id: 'silver',
    index: 1,
    name: 'Silver',
    shortName: 'SLV',
    minXp: 300,
    divisionStep: 150,
    lossPenalty: 14,
    primaryColor: '#475569',
    secondaryColor: '#cbd5e1',
    badgeBg: '#f1f5f9',
    borderColor: '#94a3b8',
    textColor: '#1e293b',
  },
  {
    id: 'gold',
    index: 2,
    name: 'Gold',
    shortName: 'GLD',
    minXp: 750,
    divisionStep: 200,
    lossPenalty: 18,
    primaryColor: '#ca8a04',
    secondaryColor: '#fde047',
    badgeBg: '#fef9c3',
    borderColor: '#eab308',
    textColor: '#713f12',
  },
  {
    id: 'platinum',
    index: 3,
    name: 'Platinum',
    shortName: 'PLT',
    minXp: 1350,
    divisionStep: 275,
    lossPenalty: 22,
    primaryColor: '#0e7490',
    secondaryColor: '#67e8f9',
    badgeBg: '#ecfeff',
    borderColor: '#06b6d4',
    textColor: '#164e63',
  },
  {
    id: 'diamond',
    index: 4,
    name: 'Diamond',
    shortName: 'DMD',
    minXp: 2175,
    divisionStep: 350,
    lossPenalty: 26,
    primaryColor: '#1d4ed8',
    secondaryColor: '#93c5fd',
    badgeBg: '#eff6ff',
    borderColor: '#3b82f6',
    textColor: '#1e3a8a',
  },
  {
    id: 'master',
    index: 5,
    name: 'Master',
    shortName: 'MST',
    minXp: 3225,
    divisionStep: 450,
    lossPenalty: 30,
    primaryColor: '#9f1239',
    secondaryColor: '#fda4af',
    badgeBg: '#fff1f2',
    borderColor: '#e11d48',
    textColor: '#881337',
  },
  {
    id: 'desk_legend',
    index: 6,
    name: 'Desk Legend',
    shortName: 'LGD',
    minXp: 4575,
    divisionStep: 600,
    lossPenalty: 34,
    primaryColor: '#065f46',
    secondaryColor: '#fde047',
    badgeBg: '#ecfdf5',
    borderColor: '#d97706',
    textColor: '#064e3b',
  },
] as const;

export const MAX_RANK_XP = 1_000_000;
export const WIN_BASE_XP = 35;
export const WIN_KO_BONUS_XP = 10;
export const LOSS_KO_CONSOLATION_XP = 3;

export function divisionToRoman(div: RankDivision): 'I' | 'II' | 'III' {
  if (div === 1) return 'I';
  if (div === 2) return 'II';
  return 'III';
}

export interface RankProgressInfo {
  xp: number;
  tier: RankTierDefinition;
  division: RankDivision;
  divisionRoman: 'I' | 'II' | 'III';
  fullLabel: string;
  /** Monotonic 0..20 index across all 7 tiers x 3 divisions */
  rankStepIndex: number;
  divisionStartXp: number;
  divisionEndXp: number | null;
  xpIntoDivision: number;
  xpNeededForDivision: number;
  progressRatio: number; // 0..1
  isMaxDivision: boolean;
}

export function getRankTierById(id: RankTier): RankTierDefinition {
  return RANK_TIERS.find((t) => t.id === id) ?? RANK_TIERS[0];
}

export function getRankProgress(rawXp: number): RankProgressInfo {
  const xp = Math.max(0, Math.min(MAX_RANK_XP, Math.floor(Number.isFinite(rawXp) ? rawXp : 0)));

  let tier = RANK_TIERS[0];
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (xp >= RANK_TIERS[i].minXp) {
      tier = RANK_TIERS[i];
      break;
    }
  }

  const offsetInTier = xp - tier.minXp;
  const rawDiv = Math.floor(offsetInTier / tier.divisionStep) + 1;
  const division: RankDivision = rawDiv <= 1 ? 1 : rawDiv === 2 ? 2 : 3;
  const divisionRoman = divisionToRoman(division);
  const rankStepIndex = tier.index * 3 + (division - 1);

  const isMaxDivision = tier.id === 'desk_legend' && division === 3;
  const divisionStartXp = tier.minXp + (division - 1) * tier.divisionStep;
  const divisionEndXp = isMaxDivision ? null : divisionStartXp + tier.divisionStep;
  const xpIntoDivision = xp - divisionStartXp;
  const xpNeededForDivision = isMaxDivision ? tier.divisionStep : tier.divisionStep;
  const progressRatio = isMaxDivision
    ? 1
    : Math.max(0, Math.min(1, xpIntoDivision / xpNeededForDivision));

  return {
    xp,
    tier,
    division,
    divisionRoman,
    fullLabel: `${tier.name} ${divisionRoman}`,
    rankStepIndex,
    divisionStartXp,
    divisionEndXp,
    xpIntoDivision,
    xpNeededForDivision,
    progressRatio,
    isMaxDivision,
  };
}

export interface RankedMatchCalculation {
  before: RankProgressInfo;
  after: RankProgressInfo;
  won: boolean;
  knockouts: number;
  baseDelta: number;
  koBonus: number;
  totalDelta: number;
  outcome: 'promoted' | 'demoted' | 'unchanged';
  tierChanged: boolean;
}

/**
 * Pure deterministic Rank XP settlement formula.
 * Mirrored 1-to-1 inside `firestore.rules` for server-side anti-cheat verification.
 */
export function calculateRankedMatchXp(
  currentXp: number,
  won: boolean,
  knockouts: number
): RankedMatchCalculation {
  const before = getRankProgress(currentXp);
  const safeKos = Math.max(0, Math.min(3, Math.floor(Number.isFinite(knockouts) ? knockouts : 0)));

  let baseDelta: number;
  let koBonus: number;
  let rawDelta: number;

  if (won) {
    baseDelta = WIN_BASE_XP;
    koBonus = safeKos * WIN_KO_BONUS_XP;
    rawDelta = baseDelta + koBonus;
  } else {
    baseDelta = -before.tier.lossPenalty;
    koBonus = safeKos * LOSS_KO_CONSOLATION_XP;
    rawDelta = baseDelta + koBonus;
    if (rawDelta >= 0) {
      rawDelta = -4;
    }
  }

  const nextXp = Math.max(0, Math.min(MAX_RANK_XP, before.xp + rawDelta));
  const after = getRankProgress(nextXp);
  const actualDelta = after.xp - before.xp;

  const outcome: 'promoted' | 'demoted' | 'unchanged' =
    after.rankStepIndex > before.rankStepIndex
      ? 'promoted'
      : after.rankStepIndex < before.rankStepIndex
        ? 'demoted'
        : 'unchanged';

  return {
    before,
    after,
    won,
    knockouts: safeKos,
    baseDelta,
    koBonus,
    totalDelta: actualDelta,
    outcome,
    tierChanged: after.tier.id !== before.tier.id,
  };
}

export interface MatchmakingCandidate {
  uid: string;
  displayName: string;
  rankXp: number;
  format: MatchFormat;
  heartbeatMs: number;
  status: 'searching' | 'matched';
}

/**
 * Expanding skill-window for ranked matchmaking:
 * Starts tight (±250 XP) to prioritize similarly ranked players, then widens gracefully
 * so players are never stuck indefinitely in low-concurrency queues.
 */
export function getMatchmakingXpWindow(elapsedSeconds: number): number | null {
  if (elapsedSeconds < 6) return 250;
  if (elapsedSeconds < 14) return 550;
  if (elapsedSeconds < 24) return 1100;
  return null; // Open range fallback
}

export function selectBestRankedOpponent(
  myUid: string,
  myRankXp: number,
  format: MatchFormat,
  candidates: readonly MatchmakingCandidate[],
  elapsedSeconds: number,
  nowMs: number = Date.now(),
  maxStaleMs: number = 35_000
): MatchmakingCandidate | null {
  const maxDiff = getMatchmakingXpWindow(elapsedSeconds);
  let best: MatchmakingCandidate | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (const c of candidates) {
    if (c.uid === myUid) continue;
    if (c.status !== 'searching') continue;
    if (c.format !== format) continue;
    if (nowMs - c.heartbeatMs > maxStaleMs) continue;

    const diff = Math.abs(c.rankXp - myRankXp);
    if (maxDiff !== null && diff > maxDiff) continue;

    if (
      diff < bestDiff ||
      (diff === bestDiff && best && c.heartbeatMs < best.heartbeatMs)
    ) {
      best = c;
      bestDiff = diff;
    }
  }

  return best;
}

export function buildRankedClaimId(roomCode: string, matchNumber: number, uid: string): string {
  return `${roomCode}_m${matchNumber}_${uid}`;
}
