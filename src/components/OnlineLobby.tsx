import { useState } from 'react';
import {
  ArrowLeft,
  HelpCircle,
  KeyRound,
  Loader2,
  LogIn,
  Plus,
  ShieldCheck,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { isFirebaseConfigured } from '../firebase/config';
import { getActiveTransportName } from '../multiplayer/roomService';
import type { MatchmakingStatusUpdate } from '../multiplayer/rankedService';
import type { MatchFormat, PlayerProfileData } from '../game/types';
import { RankEmblemSvg, RankProgressCard } from './RankBadge';
import { getRankProgress } from '../game/ranks';

interface Props {
  user: User | null;
  authLoading: boolean;
  profile: PlayerProfileData;
  globalRankPosition: number | null;
  selectedFormat: MatchFormat;
  initialRoomCode?: string;
  matchmakingStatus: MatchmakingStatusUpdate | null;
  onSelectFormat: (format: MatchFormat) => void;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onStartRankedMatchmaking: () => Promise<void>;
  onCancelRankedMatchmaking: () => Promise<void>;
  onCreateRoom: () => Promise<void>;
  onJoinRoom: (code: string) => Promise<void>;
  onOpenLeaderboard: () => void;
  onBack: () => void;
  errorMessage: string | null;
  busy: boolean;
}

export function OnlineLobby({
  user,
  authLoading,
  profile,
  globalRankPosition,
  selectedFormat,
  initialRoomCode = '',
  matchmakingStatus,
  onSelectFormat,
  onSignInGoogle,
  onSignOut,
  onStartRankedMatchmaking,
  onCancelRankedMatchmaking,
  onCreateRoom,
  onJoinRoom,
  onOpenLeaderboard,
  onBack,
  errorMessage,
  busy,
}: Props) {
  const [joinCode, setJoinCode] = useState(initialRoomCode.toUpperCase().slice(0, 6));
  const [showSetupInfo, setShowSetupInfo] = useState(false);
  const transportName = getActiveTransportName();
  const isSearching = Boolean(matchmakingStatus);
  const myRank = getRankProgress(profile.rankXp);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim() || busy || isSearching) return;
    await onJoinRoom(joinCode.trim().toUpperCase());
  };

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  return (
    <main className="relative min-h-dvh w-full bg-[#24180f] flex items-center justify-center p-3 sm:p-6 overflow-x-hidden">
      <div className="absolute inset-0 pointer-events-none select-none">
        <img
          src="/src/assets/images/classroom_floor_bg_1797235386039.jpg"
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-bottom opacity-35"
        />
        <div className="absolute inset-0 bg-[#1c120a]/62" />
      </div>
      <div className="relative z-10 notebook-paper w-full max-w-2xl rounded-xl border border-[#d6cab2] shadow-2xl p-5 sm:p-8 pl-11 sm:pl-16 text-[#1f1a16]">
        {/* Header Row */}
        <div className="flex items-center justify-between gap-4 mb-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5a4d41] hover:text-[#1f1a16] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Main Menu</span>
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#92400e] bg-[#fef3c7] hover:bg-[#fde68a] border border-[#f59e0b]/60 px-2.5 py-1 rounded-lg cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Leaderboard</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSetupInfo((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1d4ed8] hover:underline cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{showSetupInfo ? 'Hide Rules' : 'Fair Play Rules'}</span>
            </button>
          </div>
        </div>

        <h1 className="font-hand text-3xl sm:text-4xl font-bold text-[#1e3a8a]">Online Arena &amp; Ranked Lobby</h1>
        <p className="text-sm text-[#5a4d41] mt-1">
          Climb 7 competitive ranks in skill-matched battles or host a friendly private room across Mobile &amp; PC ({transportName}).
        </p>

        {/* Missing Firebase Configuration Guard */}
        {!isFirebaseConfigured && (
          <div className="mt-5 p-4 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-sm">
            <p className="font-bold">Firebase configuration is missing.</p>
            <p className="mt-1">
              Online multiplayer requires a valid Firebase project in{' '}
              <code className="font-mono-code">firebase-applet-config.json</code>.
            </p>
          </div>
        )}

        {/* Collapsible Fair Play & Anti-Cheat Guide */}
        {showSetupInfo && (
          <div className="mt-4 p-4 rounded-lg bg-[#f3ecdc] border border-[#d6cab2] text-xs text-[#3f3429] space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-[#1f1a16]">
              <ShieldCheck className="w-4 h-4 text-[#15803d]" aria-hidden="true" />
              <span>Server-Validated Competitive Anti-Cheat</span>
            </div>
            <p>
              All Rank XP changes (+35 Win +10/KO, small tier-scaled loss deduction) are validated server-side via Firebase Security Rules with one-time match receipts.
            </p>
            <p>
              Only <strong>Ranked Matchmaking</strong> matches affect Competitive Rank. Practice, Local 2P, and Private Friend Rooms never alter Rank XP.
            </p>
          </div>
        )}

        {/* Auth Gate */}
        {isFirebaseConfigured && (
          <div className="mt-5">
            {authLoading ? (
              <div className="py-6 text-sm text-[#5a4d41]">Checking player session…</div>
            ) : !user ? (
              <div className="space-y-4">
                <RankProgressCard
                  xp={profile.rankXp}
                  globalPosition={globalRankPosition}
                  rankedWins={profile.rankedWins}
                  rankedLosses={profile.rankedLosses}
                  rankedKnockouts={profile.rankedKnockouts}
                  compact
                  onOpenLeaderboard={onOpenLeaderboard}
                />
                <div className="p-5 rounded-xl bg-[#f5efe2] border border-[#d9ceb8]">
                  <h2 className="font-bold text-base text-[#1f1a16]">Sign in to Enter Ranked &amp; Online Rooms</h2>
                  <p className="text-xs text-[#5a4d41] mt-1 mb-4">
                    Sign in with Google to save your Competitive Rank permanently, join skill-based Ranked Matchmaking, and compete on Global &amp; Friends Leaderboards.
                  </p>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onSignInGoogle()}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] disabled:opacity-50 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <LogIn className="w-4 h-4" aria-hidden="true" />
                    <span>Sign in with Google</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Signed-in Identity + Competitive Rank Card */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 py-2 px-3.5 rounded-lg bg-[#f3ecdc] border border-[#d8cdb8] text-xs sm:text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: profile.profileColor }}
                      />
                      <span className="font-semibold truncate">{profile.displayName}</span>
                      <span className="text-xs text-[#6b5c4d] truncate">
                        · {user.email || 'Signed In'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isSearching}
                      onClick={() => void onSignOut()}
                      className="text-xs font-semibold text-[#b91c1c] hover:underline disabled:opacity-40 cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>

                  <RankProgressCard
                    xp={profile.rankXp}
                    globalPosition={globalRankPosition}
                    rankedWins={profile.rankedWins}
                    rankedLosses={profile.rankedLosses}
                    rankedKnockouts={profile.rankedKnockouts}
                    onOpenLeaderboard={onOpenLeaderboard}
                  />
                </div>

                {/* Match Format Selector (Shared for Ranked & Private) */}
                <div>
                  <span className="block text-xs font-bold text-[#5a4d41] mb-1.5">Match Format</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {(['classic', 'bo3', 'bo5'] as MatchFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        disabled={isSearching}
                        onClick={() => onSelectFormat(fmt)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                          selectedFormat === fmt
                            ? 'bg-[#1e3a8a] text-white'
                            : 'bg-[#ede5d4] text-[#4a3e33] hover:bg-[#e2d7c2]'
                        }`}
                      >
                        {fmt === 'classic' ? 'Classic (1 pt)' : fmt === 'bo3' ? 'Best of 3' : 'Best of 5'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* PRIMARY: Competitive Ranked Matchmaking */}
                <div className="p-4 rounded-xl bg-white/90 border-2 border-[#1d4ed8]/35 shadow-xs space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-base text-[#1e3a8a] flex items-center gap-2">
                        <Swords className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Ranked Matchmaking</span>
                      </h2>
                      <p className="text-xs text-[#5a4d41] mt-0.5">
                        Prioritizes rivals near your rank ({myRank.fullLabel}). Earn Rank XP for wins &amp; knockouts!
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] font-bold px-2 py-0.5 rounded bg-[#dbeafe] text-[#1e40af] border border-[#93c5fd]">
                      Ranked XP
                    </span>
                  </div>

                  {isSearching && matchmakingStatus ? (
                    <div className="p-3.5 rounded-xl bg-[#eff6ff] border border-[#93c5fd] space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="relative shrink-0">
                            <RankEmblemSvg tier={myRank.tier.id} size={34} />
                            <Loader2
                              className="w-4 h-4 text-[#1d4ed8] animate-spin absolute -bottom-1 -right-1 bg-white rounded-full"
                              aria-hidden="true"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#1e3a8a] truncate">
                              {matchmakingStatus.statusText}
                            </div>
                            <div className="text-xs text-[#475569] tabular-nums">
                              Format: {selectedFormat.toUpperCase()} · Elapsed{' '}
                              <span className="font-mono-code font-bold">
                                {formatTimer(matchmakingStatus.elapsedSeconds)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => void onCancelRankedMatchmaking()}
                          className="shrink-0 px-3 py-1.5 rounded-lg bg-[#fee2e2] hover:bg-[#fecaca] text-[#991b1b] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Cancel</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onStartRankedMatchmaking()}
                      className="w-full py-3.5 px-5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                    >
                      <Swords className="w-4 h-4" aria-hidden="true" />
                      <span>{busy ? 'Entering Queue…' : 'Find Ranked Match'}</span>
                    </button>
                  )}
                </div>

                {/* SECONDARY: Private Friendly Room (Unranked) */}
                <div className="pt-4 border-t border-[#ded4c1] space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-bold text-sm sm:text-base text-[#1f1a16]">
                      Private Room with Friends
                    </h2>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#ede5d4] text-[#5a4d41] border border-[#d6cab2]">
                      Unranked · Friendly
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={busy || isSearching}
                    onClick={() => void onCreateRoom()}
                    className="w-full py-2.5 px-5 rounded-xl bg-[#15803d] hover:bg-[#166534] disabled:opacity-45 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>{busy ? 'Creating Room…' : 'Create Private Friendly Room'}</span>
                  </button>

                  <form onSubmit={(e) => void handleJoinSubmit(e)}>
                    <label htmlFor="room-code-input" className="block font-semibold text-xs text-[#5a4d41] mb-1.5">
                      Or Join with 6-Character Room Code
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <div className="relative flex-1">
                        <KeyRound
                          className="w-4 h-4 text-[#7c6d5c] absolute left-3.5 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                        <input
                          id="room-code-input"
                          type="text"
                          value={joinCode}
                          disabled={isSearching}
                          onChange={(e) =>
                            setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 6))
                          }
                          placeholder="e.g. K7M4P9"
                          maxLength={6}
                          autoComplete="off"
                          className="w-full pl-10 pr-4 py-2 rounded-xl bg-white border border-[#cbbda3] font-mono-code text-base tracking-[0.22em] uppercase text-[#1f1a16] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8] disabled:opacity-50"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy || isSearching || joinCode.length !== 6}
                        className="px-5 py-2 rounded-xl bg-[#475569] hover:bg-[#334155] disabled:opacity-45 text-white font-bold text-sm transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {busy ? 'Joining…' : 'Join Room'}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-5 p-3.5 rounded-lg bg-[#fef2f2] border border-[#fca5a5] text-sm text-[#991b1b]"
          >
            {errorMessage}
          </div>
        )}
      </div>
    </main>
  );
}
