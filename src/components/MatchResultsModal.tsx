import { Home, RotateCcw, Trophy } from 'lucide-react';
import type { GameMode, MatchStats, PlayerSlot } from '../game/types';

interface Props {
  mode: GameMode;
  winner: PlayerSlot;
  localSlot: PlayerSlot;
  p1Name: string;
  p2Name: string;
  scores: { p1: number; p2: number };
  stats: MatchStats;
  rematchVotes?: { p1: boolean; p2: boolean };
  onRematch: () => void;
  onMainMenu: () => void;
}

export function MatchResultsModal({
  mode,
  winner,
  localSlot,
  p1Name,
  p2Name,
  scores,
  stats,
  rematchVotes,
  onRematch,
  onMainMenu,
}: Props) {
  const winnerName = winner === 'p1' ? p1Name : p2Name;
  const localWon = mode === 'local' ? true : winner === localSlot;

  const myVoted = rematchVotes ? rematchVotes[localSlot] : false;
  const oppVoted = rematchVotes ? rematchVotes[localSlot === 'p1' ? 'p2' : 'p1'] : false;

  return (
    <div
      className="fixed inset-0 z-40 bg-[#140d07]/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-results-title"
    >
      <div className="notebook-paper w-full max-w-md rounded-xl border border-[#d6cab2] shadow-2xl p-6 sm:p-8 pl-12 sm:pl-14 text-[#1f1a16]">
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
              {mode === 'local' ? 'Match Complete' : localWon ? 'Desk Champion!' : 'Knocked Off!'}
            </span>
            <h2 id="match-results-title" className="font-hand text-4xl font-bold text-[#1e3a8a] leading-none">
              {winnerName} Wins!
            </h2>
          </div>
        </div>

        {/* Scoreline Plaque */}
        <div className="my-5 py-3.5 px-4 rounded-xl bg-[#f3ecdc] border border-[#d6cab2] flex items-center justify-between gap-2">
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

        {/* Match Statistics */}
        <div className="grid grid-cols-3 gap-2.5 mb-6 text-center">
          <div className="py-2.5 px-2 rounded-lg bg-white/85 border border-[#dfd5c1]">
            <span className="block font-mono-code text-lg font-bold text-[#1f1a16] tabular-nums">
              {stats.totalShots}
            </span>
            <span className="block text-[11px] font-medium text-[#6b5c4d]">Flicks</span>
          </div>
          <div className="py-2.5 px-2 rounded-lg bg-white/85 border border-[#dfd5c1]">
            <span className="block font-mono-code text-lg font-bold text-[#1f1a16] tabular-nums">
              {stats.collisions}
            </span>
            <span className="block text-[11px] font-medium text-[#6b5c4d]">Clashes</span>
          </div>
          <div className="py-2.5 px-2 rounded-lg bg-white/85 border border-[#dfd5c1]">
            <span className="block font-mono-code text-lg font-bold text-[#1f1a16] tabular-nums">
              {stats.hardestFlick}%
            </span>
            <span className="block text-[11px] font-medium text-[#6b5c4d]">Max Power</span>
          </div>
        </div>

        {mode === 'online' && (myVoted || oppVoted) && (
          <p className="text-xs font-semibold text-[#15803d] text-center mb-3">
            {myVoted && !oppVoted
              ? 'Rematch requested — waiting for opponent…'
              : 'Opponent wants a rematch! Click Rematch to start.'}
          </p>
        )}

        <div className="space-y-2.5">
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
