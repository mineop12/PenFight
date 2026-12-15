import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  LogIn,
  RefreshCw,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { RANK_TIERS } from '../game/ranks';
import type { LeaderboardEntry, PlayerProfileData } from '../game/types';
import {
  addFriendByUid,
  fetchFriendsLeaderboard,
  fetchGlobalLeaderboard,
  removeFriendByUid,
} from '../multiplayer/rankedService';
import { verifyActiveAuthUser } from '../multiplayer/roomService';
import { RankBadge, RankEmblemSvg, RankProgressCard } from './RankBadge';

interface Props {
  user: User | null;
  profile: PlayerProfileData;
  myEntry: LeaderboardEntry | null;
  globalPosition: number | null;
  onFriendsUpdated: (friendIds: string[]) => void;
  onSignInGoogle: () => Promise<void>;
  onClose: () => void;
}

type LeaderboardTab = 'global' | 'friends' | 'tiers';

export function LeaderboardModal({
  user,
  profile,
  myEntry,
  globalPosition,
  onFriendsUpdated,
  onSignInGoogle,
  onClose,
}: Props) {
  const [tab, setTab] = useState<LeaderboardTab>('global');
  const [globalEntries, setGlobalEntries] = useState<LeaderboardEntry[]>([]);
  const [friendEntries, setFriendEntries] = useState<LeaderboardEntry[]>([]);
  const [friendIds, setFriendIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [friendInput, setFriendInput] = useState('');
  const [friendStatus, setFriendStatus] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const loadStandings = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const stillActive = await verifyActiveAuthUser(user);
      if (!stillActive) {
        setGlobalEntries([]);
        setFriendEntries([]);
        setFriendIds([]);
        return;
      }
      const [gList, fData] = await Promise.all([
        fetchGlobalLeaderboard(50),
        fetchFriendsLeaderboard(user.uid, myEntry),
      ]);
      setGlobalEntries(gList);
      setFriendEntries(fData.entries);
      setFriendIds(fData.friendIds);
      onFriendsUpdated(fData.friendIds);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [myEntry, onFriendsUpdated, user]);

  useEffect(() => {
    void loadStandings();
  }, [loadStandings]);

  const handleCopyFriendId = async () => {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(user.uid);
    } catch {
      // fallback
    }
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !friendInput.trim() || busyAction) return;
    setBusyAction(true);
    setFriendStatus(null);
    setErrorMsg(null);
    try {
      const added = await addFriendByUid(user.uid, friendInput);
      setFriendInput('');
      setFriendStatus(`Added ${added.displayName} to your Friends Leaderboard!`);
      await loadStandings();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add friend.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRemoveFriend = async (friendUid: string) => {
    if (!user || busyAction) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      await removeFriendByUid(user.uid, friendUid);
      await loadStandings();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove friend.');
    } finally {
      setBusyAction(false);
    }
  };

  const activeList = tab === 'global' ? globalEntries : friendEntries;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#140d07]/82 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-modal-title"
    >
      <div className="notebook-paper w-full max-w-2xl max-h-[90dvh] rounded-xl border border-[#d6cab2] shadow-2xl flex flex-col overflow-hidden text-[#1f1a16]">
        {/* Header */}
        <div className="px-4 sm:px-8 pl-12 sm:pl-14 pt-5 pb-4 border-b border-[#ded4c1] flex items-center justify-between gap-3">
          <div>
            <h2 id="leaderboard-modal-title" className="font-hand text-3xl sm:text-4xl font-bold text-[#1e3a8a] leading-none">
              Competitive Standings
            </h2>
            <p className="text-xs font-medium text-[#6b5c4d] mt-1">
              Permanent Firebase Ranked Progression · Online Ranked Matches Only
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {user && (
              <button
                type="button"
                onClick={() => void loadStandings()}
                disabled={loading}
                title="Refresh standings"
                className="p-2 rounded-lg bg-[#f3ecdc] hover:bg-[#e8dec7] border border-[#d6cab2] text-[#4a3e33] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close leaderboard"
              className="p-2 rounded-lg bg-[#f3ecdc] hover:bg-[#e8dec7] border border-[#d6cab2] text-[#4a3e33] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 pl-12 sm:pl-14 py-4 space-y-4">
          {/* Player Own Rank Summary */}
          <RankProgressCard
            xp={myEntry?.rankXp ?? profile.rankXp}
            globalPosition={globalPosition}
            rankedWins={myEntry?.rankedWins ?? profile.rankedWins}
            rankedLosses={myEntry?.rankedLosses ?? profile.rankedLosses}
            rankedKnockouts={myEntry?.rankedKnockouts ?? profile.rankedKnockouts}
          />

          {/* Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#ede5d4] border border-[#dbd0ba]">
            <button
              type="button"
              onClick={() => setTab('global')}
              className={`py-2 px-1.5 sm:px-2 rounded-md text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'global'
                  ? 'bg-[#fbf8f1] text-[#1e3a8a] shadow-xs border border-[#cbd5e1]'
                  : 'text-[#5a4d41] hover:text-[#1f1a16]'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Global</span>
              <span className="hidden sm:inline">Global Top 50</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('friends')}
              className={`py-2 px-1.5 sm:px-2 rounded-md text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'friends'
                  ? 'bg-[#fbf8f1] text-[#1e3a8a] shadow-xs border border-[#cbd5e1]'
                  : 'text-[#5a4d41] hover:text-[#1f1a16]'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Friends ({friendIds.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('tiers')}
              className={`py-2 px-1.5 sm:px-2 rounded-md text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'tiers'
                  ? 'bg-[#fbf8f1] text-[#1e3a8a] shadow-xs border border-[#cbd5e1]'
                  : 'text-[#5a4d41] hover:text-[#1f1a16]'
              }`}
            >
              <span className="sm:hidden">7 Tiers</span>
              <span className="hidden sm:inline">7 Rank Tiers</span>
            </button>
          </div>

          {tab === 'tiers' ? (
            <div className="space-y-2.5">
              <p className="text-xs text-[#5a4d41]">
                Every competitive rank has Divisions <strong>I</strong>, <strong>II</strong>, and <strong>III</strong>. Win online ranked matches (+35 XP +10 per KO) to climb. Higher ranks require progressively more XP per division.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {RANK_TIERS.map((tier) => (
                  <div
                    key={tier.id}
                    className={`p-3 rounded-xl border flex items-center gap-3 ${
                      tier.id === 'desk_legend' ? 'sm:col-span-2' : ''
                    }`}
                    style={{
                      backgroundColor: tier.badgeBg,
                      borderColor: tier.borderColor,
                      color: tier.textColor,
                    }}
                  >
                    <RankEmblemSvg tier={tier.id} size={36} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-sm leading-tight">{tier.name}</div>
                      <div className="text-[11px] font-semibold opacity-85 tabular-nums mt-0.5">
                        Starts at {tier.minXp.toLocaleString()} XP · {tier.divisionStep} XP / division
                      </div>
                      <div className="text-[10px] opacity-75 tabular-nums">
                        Loss penalty: -{tier.lossPenalty} XP base
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : !user ? (
            <div className="p-5 rounded-xl bg-[#f5efe2] border border-[#d8cdb8] text-center space-y-3">
              <p className="text-sm font-semibold text-[#1f1a16]">
                Sign in with Google to view live Global &amp; Friends Leaderboards and track your competitive Rank XP.
              </p>
              <button
                type="button"
                onClick={() => void onSignInGoogle()}
                className="px-5 py-2.5 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>Sign in with Google</span>
              </button>
            </div>
          ) : (
            <>
              {/* Friends Controls (Share ID + Add Friend) */}
              {tab === 'friends' && (
                <div className="p-3.5 rounded-xl bg-[#f3ecdc] border border-[#d6cab2] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block text-[11px] font-bold text-[#5a4d41]">
                        Your Friend ID (share with classmates)
                      </span>
                      <code className="font-mono-code text-xs text-[#1f1a16] break-all select-all">
                        {user.uid}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyFriendId()}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#faf6ee] border border-[#cbbda3] text-xs font-bold text-[#1f1a16] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {copiedId ? (
                        <Check className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#5a4d41]" aria-hidden="true" />
                      )}
                      <span>{copiedId ? 'Copied ID' : 'Copy ID'}</span>
                    </button>
                  </div>

                  <form onSubmit={(e) => void handleAddFriend(e)} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={friendInput}
                      onChange={(e) => setFriendInput(e.target.value)}
                      placeholder="Paste a friend's Friend ID…"
                      className="flex-1 px-3 py-2 rounded-lg bg-white border border-[#cbbda3] text-xs font-mono-code text-[#1f1a16] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                    />
                    <button
                      type="submit"
                      disabled={busyAction || !friendInput.trim()}
                      className="px-4 py-2 rounded-lg bg-[#15803d] hover:bg-[#166534] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Friend</span>
                    </button>
                  </form>

                  {friendStatus && (
                    <p className="text-xs font-semibold text-[#15803d]">{friendStatus}</p>
                  )}
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-[#fef2f2] border border-[#fca5a5] text-xs font-semibold text-[#991b1b]"
                >
                  {errorMsg}
                </div>
              )}

              {/* Standings List */}
              {loading && activeList.length === 0 ? (
                <div className="py-8 text-center text-sm text-[#6b5c4d]">Loading standings…</div>
              ) : activeList.length === 0 ? (
                <div className="py-8 text-center text-sm text-[#6b5c4d]">
                  {tab === 'friends'
                    ? 'Add classmates by Friend ID or after an online match to compare ranks!'
                    : 'No ranked competitors yet — play an Online Ranked Match to claim #1!'}
                </div>
              ) : (
                <div className="space-y-2">
                  {activeList.map((entry, idx) => {
                    const rankNum = idx + 1;
                    const isMe = entry.uid === user.uid;
                    const medalStyle =
                      rankNum === 1
                        ? 'bg-[#fef3c7] text-[#92400e] border-[#f59e0b]'
                        : rankNum === 2
                          ? 'bg-[#f1f5f9] text-[#334155] border-[#94a3b8]'
                          : rankNum === 3
                            ? 'bg-[#ffedd5] text-[#9a3412] border-[#fb923c]'
                            : 'bg-[#f3ecdc] text-[#5a4d41] border-[#d6cab2]';

                    return (
                      <div
                        key={entry.uid}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-2.5 ${
                          isMe
                            ? 'bg-[#eff6ff] border-[#93c5fd] shadow-xs'
                            : 'bg-white/90 border-[#dfd5c1]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-lg border font-mono-code text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${medalStyle}`}
                          >
                            #{rankNum}
                          </span>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                                style={{ backgroundColor: entry.profileColor }}
                              />
                              <span className="font-bold text-sm text-[#1f1a16] truncate">
                                {entry.displayName}
                              </span>
                              {isMe && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#1d4ed8] text-white shrink-0">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#6b5c4d] tabular-nums mt-0.5">
                              {entry.rankedWins}W · {entry.rankedLosses}L · {entry.rankedKnockouts} KOs
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <RankBadge xp={entry.rankXp} showXp compact />
                          {tab === 'friends' && !isMe && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleRemoveFriend(entry.uid)}
                              title={`Remove ${entry.displayName}`}
                              className="p-1.5 rounded-md text-[#991b1b] hover:bg-[#fee2e2] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
