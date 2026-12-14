import { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Home,
  Loader2,
  RotateCcw,
  Sparkles,
  Trophy,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { GameMode, MatchStats, PlayerSlot } from '../game/types';
import type { RankedSettlementOutcome } from '../multiplayer/rankedService';
import { RankEmblemSvg } from './RankBadge';

interface Props {
  mode: GameMode;
  isRanked?: boolean;
  winner: PlayerSlot;
  localSlot: PlayerSlot;
  p1Name: string;
  p2Name: string;
  scores: { p1: number; p2: number };
  stats: MatchStats;
  rematchVotes?: { p1: boolean; p2: boolean };
  rankedSettlement?: RankedSettlementOutcome | null;
  rankedSettling?: boolean;
  globalRankPosition?: number | null;
  opponentUid?: string | null;
  isFriendWithOpponent?: boolean;
  onAddFriend?: (uid: string) => Promise<void>;
  onOpenLeaderboard?: () => void;
  onRematch: () => void;
  onMainMenu: () => void;
}

export function MatchResultsModal({
  mode,
  isRanked = false,
  winner,
  localSlot,
  p1Name,
  p2Name,
  scores,
  stats,
  rematchVotes,
  rankedSettlement,
  rankedSettling = false,
  globalRankPosition,
  opponentUid,
  isFriendWithOpponent = false,
  onAddFriend,
  onOpenLeaderboard,
  onRematch,
  onMainMenu,
}: Props) {
  const [barPercent, setBarPercent] = useState(0);
  const [addingFriend, setAddingFriend] = useState(false);

  const winnerName = winner === 'p1' ? p1Name : p2Name;
  const localWon = mode === 'local' ? true : winner === localSlot;

  const myVoted = rematchVotes ? rematchVotes[localSlot] : false;
  const oppVoted = rematchVotes ? rematchVotes[localSlot === 'p1' ? 'p2' : 'p1'] : false;

  const calc = rankedSettlement?.calculation ?? null;

  useEffect(() => {
    if (!calc) return;
    const startPct =
      calc.outcome === 'promoted'
        ? 0
        : calc.outcome === 'demoted'
          ? 100
          : Math.round(calc.before.progressRatio * 100);
    setBarPercent(startPct);
    const timer = window.setTimeout(() => {
      setBarPercent(Math.round(calc.after.progressRatio * 100));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [calc]);

  const handleAddOpponent = async () => {
    if (!opponentUid || !onAddFriend || addingFriend) return;
    setAddingFriend(true);
    try {
      await onAddFriend(opponentUid);
    } finally {
      setAddingFriend(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-[#140d07]/82 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-results-title"
    >
      <div className="notebook-paper w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-xl border border-[#d6cab2] shadow-2xl p-5 sm:p-7 pl-11 sm:pl-14 text-[#1f1a16]">
        <div className="flex items-center gap-3 mb-2">
          <div
            className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
              localWon ? 'bg-[#fef3c7] text-[#b45309]' : 'bg-[#fee2e2] text-[#b91c1c]'
            }`}
          >
            <Trophy className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <span className="block text-xs font-bold text-[#6b5c4d]">
              {mode === 'local'
                ? 'Match Complete'
                : isRanked
                  ? localWon
                    ? 'Ranked Victory!'
                    : 'Ranked Defeat'
                  : localWon
                    ? 'Desk Champion!'
                    : 'Knocked Off!'}
            </span>
            <h2 id="match-results-title" className="font-hand text-3xl sm:text-4xl font-bold text-[#1e3a8a] leading-none">
              {winnerName} Wins!
            </h2>
          </div>
        </div>

        {/* Scoreline Plaque */}
        <div className="my-4 py-3 px-4 rounded-xl bg-[#f3ecdc] border border-[#d6cab2] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="block text-xs text-[#6b5c4d] truncate">{p1Name}</span>
            <span className="font-mono-code text-3xl font-bold text-[#1f1a16] tabular-nums">
              {scores.p1}
            </span>
          </div>
          <span className="font-hand text-2xl font-bold text-[#7c6d5c]">vs</span>
          <div className="text-right min-w-0">
            <span className="block text-xs text-[#6b5c4d] truncate">{p2Name}</span>
            <span className="font-mono-code text-3xl font-bold text-[#1f1a16] tabular-nums">
              {scores.p2}
            </span>
          </div>
        </div>

        {/* Competitive Ranked Settlement Panel OR Unranked Notice */}
        {mode === 'online' && isRanked ? (
          <div className="mb-4">
            {rankedSettling && !calc ? (
              <div className="p-3.5 rounded-xl bg-[#eff6ff] border border-[#93c5fd] flex items-center justify-center gap-2 text-xs font-bold text-[#1e3a8a]">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Verifying Competitive Rank XP on server…</span>
              </div>
            ) : calc ? (
              <div
                className={`p-3.5 rounded-xl border space-y-2.5 ${
                  calc.outcome === 'promoted'
                    ? 'animate-rank-promote'
                    : calc.outcome === 'demoted'
                      ? 'animate-rank-demote'
                      : ''
                }`}
                style={{
                  backgroundColor: calc.after.tier.badgeBg,
                  borderColor: calc.after.tier.borderColor,
                  color: calc.after.tier.textColor,
                }}
              >
                {/* Promotion / Demotion Celebration Header */}
                {calc.outcome === 'promoted' && (
                  <div className="px-2.5 py-1.5 rounded-lg bg-[#15803d] text-white text-xs font-bold flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{calc.tierChanged ? 'NEW RANK TIER UNLOCKED!' : 'DIVISION PROMOTED!'}</span>
                    </span>
                    <span className="font-mono-code text-[11px] opacity-95">
                      {calc.before.fullLabel} → {calc.after.fullLabel}
                    </span>
                  </div>
                )}

                {calc.outcome === 'demoted' && (
                  <div className="px-2.5 py-1.5 rounded-lg bg-[#991b1b] text-white text-xs font-bold flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <ArrowDownRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>RANK DEMOTED</span>
                    </span>
                    <span className="font-mono-code text-[11px] opacity-95">
                      {calc.before.fullLabel} → {calc.after.fullLabel}
                    </span>
                  </div>
                )}

                {/* Emblem + New Rank + XP Delta */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <RankEmblemSvg tier={calc.after.tier.id} size={42} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-base leading-tight truncate">
                        {calc.after.fullLabel}
                      </div>
                      <div className="text-[11px] font-semibold opacity-85 tabular-nums">
                        {calc.after.xp.toLocaleString()} Rank XP
                        {typeof globalRankPosition === 'number' && globalRankPosition > 0
                          ? ` · #${globalRankPosition} Global`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`px-2.5 py-1 rounded-lg font-mono-code text-sm font-bold tabular-nums inline-flex items-center gap-0.5 shrink-0 ${
                      calc.totalDelta >= 0
                        ? 'bg-[#dcfce7] text-[#166534] border border-[#86efac]'
                        : 'bg-[#fee2e2] text-[#991b1b] border border-[#fca5a5]'
                    }`}
                  >
                    {calc.totalDelta >= 0 ? (
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{calc.totalDelta >= 0 ? `+${calc.totalDelta}` : calc.totalDelta} XP</span>
                  </div>
                </div>

                {/* Animated Division Progress Bar */}
                <div>
                  <div className="h-2.5 w-full rounded-full bg-black/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-700 ease-out"
                      style={{
                        width: `${barPercent}%`,
                        backgroundColor: calc.after.tier.primaryColor,
                      }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] font-semibold opacity-85 tabular-nums">
                    <span>
                      {calc.won ? `Win +${calc.baseDelta}` : `Match ${calc.baseDelta}`}
                      {calc.knockouts > 0 ? ` · ${calc.knockouts} KO (+${calc.koBonus})` : ''}
                    </span>
                    <span>
                      {calc.after.isMaxDivision
                        ? 'Max Rank'
                        : `${calc.after.xpIntoDivision}/${calc.after.xpNeededForDivision} XP`}
                    </span>
                  </div>
                </div>

                {onOpenLeaderboard && (
                  <button
                    type="button"
                    onClick={onOpenLeaderboard}
                    className="w-full py-1.5 rounded-lg bg-white/85 hover:bg-white border text-xs font-bold cursor-pointer transition-colors"
                    style={{ borderColor: calc.after.tier.borderColor }}
                  >
                    View Competitive Standings
                  </button>
                )}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="mb-4 px-3 py-2 rounded-lg bg-[#f3ecdc] border border-[#d6cab2] text-[11px] font-semibold text-[#5a4d41] text-center">
            Unranked Match · Competitive Rank XP is only earned in Online Ranked Matches.
          </div>
        )}

        {/* Match Statistics */}
        <div className="grid grid-cols-3 gap-2 mb-4 text-center">
          <div className="py-2 px-2 rounded-lg bg-white/85 border border-[#dfd5c1]">
            <span className="block font-mono-code text-lg font-bold text-[#1f1a16] tabular-nums">
              {stats.totalShots}
            </span>
            <span className="block text-[11px] font-medium text-[#6b5c4d]">Flicks</span>
          </div>
          <div className="py-2 px-2 rounded-lg bg-white/85 border border-[#dfd5c1]">
            <span className="block font-mono-code text-lg font-bold text-[#1f1a16] tabular-nums">
              {stats.collisions}
            </span>
            <span className="block text-[11px] font-medium text-[#6b5c4d]">Clashes</span>
          </div>
          <div className="py-2 px-2 rounded-lg bg-white/85 border border-[#dfd5c1]">
            <span className="block font-mono-code text-lg font-bold text-[#1f1a16] tabular-nums">
              {stats.hardestFlick}%
            </span>
            <span className="block text-[11px] font-medium text-[#6b5c4d]">Max Power</span>
          </div>
        </div>

        {/* 1-Click Add Friend for Online Opponent */}
        {mode === 'online' && opponentUid && onAddFriend && (
          <div className="mb-3">
            <button
              type="button"
              disabled={isFriendWithOpponent || addingFriend}
              onClick={() => void handleAddOpponent()}
              className="w-full py-2 px-4 rounded-lg bg-[#f3ecdc] hover:bg-[#e7dcc5] disabled:opacity-70 border border-[#d6cab2] text-xs font-bold text-[#1f1a16] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isFriendWithOpponent ? (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
                  <span>Opponent Added to Friends Leaderboard</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5 text-[#1d4ed8]" aria-hidden="true" />
                  <span>{addingFriend ? 'Adding Friend…' : 'Add Opponent to Friends Leaderboard'}</span>
                </>
              )}
            </button>
          </div>
        )}

        {mode === 'online' && (myVoted || oppVoted) && (
          <p className="text-xs font-semibold text-[#15803d] text-center mb-3">
            {myVoted && !oppVoted
              ? 'Rematch requested — waiting for opponent…'
              : 'Opponent wants a rematch! Click Rematch to start.'}
          </p>
        )}

        <div className="space-y-2">
          <button
            type="button"
            data-start="true"
            disabled={mode === 'online' && myVoted}
            onClick={onRematch}
            className="w-full py-3 px-5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] disabled:opacity-55 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>
              {mode === 'online'
                ? myVoted
                  ? 'Waiting for Opponent…'
                  : oppVoted
                  ? 'Accept Rematch'
                  : 'Request Rematch'
                : 'Play Rematch'}
            </span>
          </button>

          <button
            type="button"
            onClick={onMainMenu}
            className="w-full py-2.5 px-5 rounded-xl bg-[#ede5d4] hover:bg-[#e1d6c0] border border-[#d1c4aa] text-[#1f1a16] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            <span>Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}
