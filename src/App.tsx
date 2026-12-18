import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MainMenu } from './components/MainMenu';
import { OnlineLobby } from './components/OnlineLobby';
import { WaitingRoom } from './components/WaitingRoom';
import { GameArena, type ActiveEmojiBubble } from './components/GameArena';
import { PenCollectionModal } from './components/PenCollectionModal';
import { SettingsModal } from './components/SettingsModal';
import { MatchResultsModal } from './components/MatchResultsModal';
import { PauseModal } from './components/PauseModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { computeUnlockedPens, getPenById } from './game/pens';
import {
  canExecuteOnlineLocalFlick,
  computeCpuShot,
  getInitialPenStates,
  getTargetWinsForFormat,
  isValidRoomCodeFormat,
  resolveTurnOutcome,
  shouldCommitOnlineTurnSettlement,
} from './game/rules';
import {
  computeKoCallout,
  computeTimeoutNudgeImpulse,
  decodeFriendlyRoomConfig,
  DEFAULT_FRIENDLY_CONFIG,
  getDeskStageById,
  isConfigReactionTag,
  isValidDeskStageId,
  RANKED_TURN_SHOT_CLOCK_SECONDS,
} from './game/stages';
import { soundEngine } from './game/sound';
import type { PenFight3DScene, RoundLoadConfig, SceneCallbacks } from './game/PenFight3DScene';
import type {
  CustomPenColors,
  DeskStageId,
  FlickImpulse,
  FriendlyMatchConfig,
  GameMode,
  GameShellState,
  KoCallout,
  LeaderboardEntry,
  MatchFormat,
  MatchStats,
  PenId,
  PlayerProfileData,
  PlayerSlot,
  RoomState,
  RoundPhase,
  SettingsState,
} from './game/types';
import {
  advanceOnlineNextRound,
  commitOnlineTurnResult,
  completePendingRedirectSignIn,
  createPrivateRoom,
  joinPrivateRoom,
  leaveOnlineRoom,
  loadCloudProfile,
  saveCloudProfile,
  sendOnlineReaction,
  sendPresenceHeartbeat,
  signInWithGoogleAccount,
  signOutAccount,
  startOnlineMatch,
  submitOnlineShot,
  subscribeAuth,
  subscribeToRoom,
  updateParticipantReady,
  verifyActiveAuthUser,
  voteOnlineRematch,
} from './multiplayer/roomService';
import {
  addFriendByUid,
  ensureLeaderboardEntry,
  fetchFriendIds,
  fetchPlayerLeaderboardPosition,
  settleRankedMatch,
  startRankedMatchmaking,
  syncLeaderboardCosmetics,
  type MatchmakingStatusUpdate,
  type RankedMatchmakingHandle,
  type RankedSettlementOutcome,
} from './multiplayer/rankedService';
import {
  clearLocalProfile,
  createDefaultProfile,
  loadLocalProfile,
  loadLocalSettings,
  saveLocalProfile,
  saveLocalSettings,
} from './utils/storage';

interface LocalMatchState {
  mode: 'practice' | 'local';
  format: MatchFormat;
  targetWins: number;
  stageId: DeskStageId;
  penClassesEnabled: boolean;
  scores: { p1: number; p2: number };
  roundNumber: number;
  activeTurn: PlayerSlot;
  phase: RoundPhase;
  winner: PlayerSlot | null;
  stats: MatchStats;
  p2PenId: PenId;
  p2Name: string;
  p2Color: string;
}

export default function App() {
  const [profile, setProfile] = useState<PlayerProfileData>(() => loadLocalProfile());
  const [settings, setSettings] = useState<SettingsState>(() => loadLocalSettings());
  const selectedFormat: MatchFormat = 'bo6';
  const [shellState, setShellState] = useState<GameShellState>('title');
  const [friendlyConfig, setFriendlyConfig] = useState<FriendlyMatchConfig>(DEFAULT_FRIENDLY_CONFIG);
  const [onlineFriendlyConfig, setOnlineFriendlyConfig] =
    useState<FriendlyMatchConfig>(DEFAULT_FRIENDLY_CONFIG);

  // Modals
  const [showCollection, setShowCollection] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);

  // Firebase Auth, Competitive Rank & Online Room state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [leaderboardEntry, setLeaderboardEntry] = useState<LeaderboardEntry | null>(null);
  const [globalRankPosition, setGlobalRankPosition] = useState<number | null>(null);
  const [friendIds, setFriendIds] = useState<string[]>([]);
  const [matchmakingStatus, setMatchmakingStatus] = useState<MatchmakingStatusUpdate | null>(null);
  const [rankedSettlement, setRankedSettlement] = useState<RankedSettlementOutcome | null>(null);
  const [rankedSettling, setRankedSettling] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [lobbyBusy, setLobbyBusy] = useState(false);
  const [inviteCodeFromUrl, setInviteCodeFromUrl] = useState<string>('');
  const [onlineRoom, setOnlineRoom] = useState<RoomState | null>(null);
  const [onlineSlot, setOnlineSlot] = useState<PlayerSlot>('p1');
  const [opponentDisconnected, setOpponentDisconnected] = useState(false);
  const [shotClockSeconds, setShotClockSeconds] = useState<number | null>(null);
  const [shotClockNotice, setShotClockNotice] = useState<string | null>(null);

  // Offline Match state (Practice vs CPU or Local 2P)
  const [localMatch, setLocalMatch] = useState<LocalMatchState | null>(null);
  const [matchSessionKey, setMatchSessionKey] = useState(0);
  const [koCallout, setKoCallout] = useState<KoCallout | null>(null);
  const [emojiBubble, setEmojiBubble] = useState<ActiveEmojiBubble | null>(null);

  // Three.js 3D arena imperative refs
  const sceneRef = useRef<PenFight3DScene | null>(null);
  const lastAppliedOnlineShotSeqRef = useRef<number>(0);
  const lastSettledOnlineShotSeqRef = useRef<number>(0);
  const lastSyncedAimKeyRef = useRef<string>('');
  const onlineActionLockedRef = useRef<boolean>(false);
  const pendingOnlineShotRef = useRef<{
    seq: number;
    slot: PlayerSlot;
    promise: Promise<boolean>;
  } | null>(null);
  const lastSeenReactionSeqRef = useRef<number>(0);
  const shotClockFiredKeyRef = useRef<string>('');
  const matchmakingHandleRef = useRef<RankedMatchmakingHandle | null>(null);
  const settledClaimKeyRef = useRef<string>('');
  const autoStartedRankedRoomRef = useRef<string>('');
  const onlineRoomRef = useRef<RoomState | null>(null);
  const localMatchRef = useRef<LocalMatchState | null>(null);
  const profileRef = useRef<PlayerProfileData>(profile);
  const shellStateRef = useRef<GameShellState>(shellState);
  const friendlyConfigRef = useRef<FriendlyMatchConfig>(friendlyConfig);

  onlineRoomRef.current = onlineRoom;
  localMatchRef.current = localMatch;
  profileRef.current = profile;
  shellStateRef.current = shellState;
  friendlyConfigRef.current = friendlyConfig;

  // Mirror state machine to document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = shellState;
  }, [shellState]);

  // Keep sound engine synced with settings
  useEffect(() => {
    soundEngine.updateSettings(settings);
    saveLocalSettings(settings);
  }, [settings]);

  // Subscribe to Firebase Auth & complete any mobile redirect sign-in
  useEffect(() => {
    void completePendingRedirectSignIn();
    let authEventSeq = 0;
    const unsub = subscribeAuth((user) => {
      const seq = ++authEventSeq;
      if (user) {
        void (async () => {
          const isValid = await verifyActiveAuthUser(user);
          if (seq !== authEventSeq) return;
          if (!isValid) {
            clearLocalProfile();
            setProfile(createDefaultProfile());
            setAuthUser(null);
            setAuthLoading(false);
            setLeaderboardEntry(null);
            setGlobalRankPosition(null);
            setFriendIds([]);
            return;
          }

          setAuthUser(user);
          setAuthLoading(false);

          let syncedProfile = profileRef.current;
          try {
            const cloud = await loadCloudProfile(user.uid);
            if (seq !== authEventSeq) return;
            if (cloud) {
              const merged: PlayerProfileData = {
                ...profileRef.current,
                ...cloud,
                uid: user.uid,
                unlockedPens: computeUnlockedPens({
                  wins: Math.max(profileRef.current.wins, cloud.wins),
                  knockouts: Math.max(profileRef.current.knockouts, cloud.knockouts),
                  unlockedPens: [...profileRef.current.unlockedPens, ...cloud.unlockedPens],
                }),
              };
              syncedProfile = merged;
              setProfile(merged);
              saveLocalProfile(merged);
            } else {
              const existingLocalName = profileRef.current.displayName.trim().slice(0, 24);
              const hasCustomLocalName = Boolean(
                existingLocalName && existingLocalName !== 'Desk Champ'
              );
              const fallbackName = hasCustomLocalName
                ? existingLocalName
                : user.displayName?.trim().slice(0, 24) || 'Desk Champ';
              const next: PlayerProfileData = {
                ...profileRef.current,
                uid: user.uid,
                displayName: fallbackName,
              };
              syncedProfile = next;
              setProfile(next);
              saveLocalProfile(next);
              void saveCloudProfile(next).catch(() => {});
            }
          } catch {
            // Continue even if profile doc hasn't been created yet
          }

          // Sync server-authoritative Competitive Rank from /leaderboard/{uid}
          try {
            const entry = await ensureLeaderboardEntry(syncedProfile);
            if (seq !== authEventSeq) return;
            if (entry) {
              setLeaderboardEntry(entry);
              setProfile((prev) => {
                const withRank: PlayerProfileData = {
                  ...prev,
                  uid: user.uid,
                  rankXp: entry.rankXp,
                  rankedWins: entry.rankedWins,
                  rankedLosses: entry.rankedLosses,
                  rankedKnockouts: entry.rankedKnockouts,
                };
                saveLocalProfile(withRank);
                return withRank;
              });
              const [pos, fIds] = await Promise.all([
                fetchPlayerLeaderboardPosition(entry.rankXp),
                fetchFriendIds(user.uid).catch(() => []),
              ]);
              if (seq !== authEventSeq) return;
              setGlobalRankPosition(pos);
              setFriendIds(fIds);
            }
          } catch {
            // Non-fatal on offline / restricted view
          }
        })();
      } else {
        setAuthUser(null);
        setAuthLoading(false);
        setLeaderboardEntry(null);
        setGlobalRankPosition(null);
        setFriendIds([]);
        setProfile((prev) => {
          if (prev.uid === 'local_player') return prev;
          const reset = createDefaultProfile();
          clearLocalProfile();
          return reset;
        });
        if (matchmakingHandleRef.current) {
          void matchmakingHandleRef.current.cancel();
          matchmakingHandleRef.current = null;
          setMatchmakingStatus(null);
        }
      }
    });
    return unsub;
  }, []);

  // Ensure any active ranked matchmaking ticket is cleaned up on unmount
  useEffect(() => {
    return () => {
      if (matchmakingHandleRef.current) {
        void matchmakingHandleRef.current.cancel();
        matchmakingHandleRef.current = null;
      }
    };
  }, []);

  const persistProfile = useCallback(
    (updater: (prev: PlayerProfileData) => PlayerProfileData) => {
      setProfile((prev) => {
        const nextRaw = updater(prev);
        const cleanedName = nextRaw.displayName.trim().slice(0, 24) || prev.displayName || 'Desk Champ';
        const next: PlayerProfileData = {
          ...nextRaw,
          displayName: cleanedName,
          unlockedPens: computeUnlockedPens(nextRaw),
        };
        saveLocalProfile(next);
        if (authUser) {
          const withUid = { ...next, uid: authUser.uid };
          void saveCloudProfile(withUid).catch(() => {});
          void syncLeaderboardCosmetics(withUid);
        }
        return next;
      });
    },
    [authUser]
  );

  const handleSaveUsername = useCallback(
    (rawName: string) => {
      const cleaned = rawName.trim().slice(0, 24);
      if (!cleaned) return;
      persistProfile((prev) => ({ ...prev, displayName: cleaned }));
      setLeaderboardEntry((cur) => (cur ? { ...cur, displayName: cleaned } : cur));
    },
    [persistProfile]
  );

  const showFloatingEmoji = useCallback((slot: PlayerSlot, emoji: string) => {
    soundEngine.playEmojiPop();
    const id = Date.now() + Math.random();
    setEmojiBubble({ slot, emoji, id });
    window.setTimeout(() => {
      setEmojiBubble((cur) => (cur && cur.id === id ? null : cur));
    }, 2400);
  }, []);

  // Start offline match (Practice vs CPU or Local 2-Player)
  const startOfflineMatch = useCallback(
    (
      mode: 'practice' | 'local',
      format: MatchFormat = selectedFormat,
      overrideConfig?: FriendlyMatchConfig
    ) => {
      soundEngine.startAmbience();
      const targetWins = getTargetWinsForFormat(format);
      const cfg = overrideConfig ?? friendlyConfigRef.current;
      const p2PenId: PenId =
        profileRef.current.selectedPenId === 'red_ballpoint' ? 'classic_blue' : 'red_ballpoint';

      setOnlineRoom(null);
      setKoCallout(null);
      setShotClockSeconds(null);
      setShotClockNotice(null);
      setLocalMatch({
        mode,
        format,
        targetWins,
        stageId: cfg.stageId,
        penClassesEnabled: cfg.penClassesEnabled,
        scores: { p1: 0, p2: 0 },
        roundNumber: 1,
        activeTurn: 'p1',
        phase: 'aiming',
        winner: null,
        stats: { totalShots: 0, collisions: 0, hardestFlick: 0 },
        p2PenId,
        p2Name: mode === 'practice' ? 'Desk Bot' : 'Player 2',
        p2Color: profileRef.current.profileColor === '#DC2626' ? '#2563EB' : '#DC2626',
      });
      setMatchSessionKey((k) => k + 1);
      setShellState('playing');
    },
    [selectedFormat]
  );

  // Handle query params on boot (?autostart=1, ?stage=..., ?classes=1, or ?room=XXXXXX) & preserve room across mobile OAuth redirect
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart');
    const urlStageParam = params.get('stage');
    const urlClassesParam = params.get('classes');
    const parsedUrlConfig: FriendlyMatchConfig = {
      stageId: isValidDeskStageId(urlStageParam) ? urlStageParam : 'classic',
      penClassesEnabled: urlClassesParam === '1' || urlClassesParam === 'true',
    };
    if (isValidDeskStageId(urlStageParam) || urlClassesParam === '1' || urlClassesParam === 'true') {
      setFriendlyConfig(parsedUrlConfig);
      setOnlineFriendlyConfig(parsedUrlConfig);
    }

    const urlRoomParam = params.get('room')?.toUpperCase().trim() ?? '';
    let storedRoom = '';
    try {
      storedRoom = window.sessionStorage.getItem('penfight_pending_room') ?? '';
    } catch {
      // ignore restricted storage
    }
    const roomParam = urlRoomParam || storedRoom;

    if (roomParam && isValidRoomCodeFormat(roomParam)) {
      setInviteCodeFromUrl(roomParam);
      setShellState('lobby');
      try {
        window.sessionStorage.setItem('penfight_pending_room', roomParam);
      } catch {
        // ignore
      }
      return;
    }

    if (autostart === '1') {
      startOfflineMatch('practice', 'bo6', parsedUrlConfig);
    }
  }, [startOfflineMatch]);

  // Global keyboard shortcuts (Enter/Space on title, Esc/P for pause, M for mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (shellStateRef.current === 'title' && !showCollection && !showSettings && !showLeaderboard) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          startOfflineMatch('practice', selectedFormat);
        }
        return;
      }

      if (shellStateRef.current === 'playing' || shellStateRef.current === 'paused') {
        if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
          e.preventDefault();
          if (showSettings) {
            setShowSettings(false);
          } else if (showLeaderboard) {
            setShowLeaderboard(false);
          } else {
            setShellState((s) => (s === 'playing' ? 'paused' : 'playing'));
          }
        } else if (e.key.toLowerCase() === 'm') {
          e.preventDefault();
          setSettings((prev) => ({ ...prev, muted: !prev.muted }));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedFormat, showCollection, showLeaderboard, showSettings, startOfflineMatch]);

  // CPU turn automation for Practice mode (obstacle-aware on themed desk stages)
  useEffect(() => {
    if (shellState !== 'playing' || !localMatch) return;
    if (localMatch.mode !== 'practice') return;
    if (localMatch.phase !== 'aiming' || localMatch.activeTurn !== 'p2') return;

    const timer = window.setTimeout(() => {
      const scene = sceneRef.current;
      const cur = localMatchRef.current;
      if (!scene || !cur || cur.phase !== 'aiming' || cur.activeTurn !== 'p2') return;

      const states = scene.getCurrentPenStates();
      const stageObstacles = getDeskStageById(cur.stageId).obstacles;
      const impulse = computeCpuShot(states.p2, states.p1, Math.random, stageObstacles);
      setLocalMatch((prev) =>
        prev
          ? {
              ...prev,
              phase: 'resolving',
              stats: {
                ...prev.stats,
                totalShots: prev.stats.totalShots + 1,
                hardestFlick: Math.max(prev.stats.hardestFlick, Math.round(impulse.power * 100)),
              },
            }
          : prev
      );
      scene.executeShot('p2', impulse);
    }, 780);

    return () => window.clearTimeout(timer);
  }, [localMatch, shellState]);

  // Competitive Ranked 20-second turn shot clock to prevent stalling
  const rankedClockTurnKey =
    shellState === 'playing' &&
    onlineRoom &&
    onlineRoom.isRanked &&
    onlineRoom.status === 'playing' &&
    onlineRoom.phase === 'aiming'
      ? `${onlineRoom.roomCode}_m${onlineRoom.matchNumber || 1}_r${onlineRoom.roundNumber}_s${onlineRoom.turnSeq}_${onlineRoom.turn}`
      : null;

  useEffect(() => {
    if (!rankedClockTurnKey) {
      setShotClockSeconds(null);
      return;
    }

    let remaining = RANKED_TURN_SHOT_CLOCK_SECONDS;
    setShotClockSeconds(remaining);

    const interval = window.setInterval(() => {
      remaining -= 1;
      const clamped = Math.max(0, remaining);
      setShotClockSeconds(clamped);

      const curRoom = onlineRoomRef.current;
      if (!curRoom || curRoom.status !== 'playing' || curRoom.phase !== 'aiming') return;
      const isLocalActive = curRoom.turn === onlineSlot;

      if (isLocalActive && clamped > 0 && clamped <= 5) {
        soundEngine.playShotClockTick(clamped <= 3);
      }

      if (remaining === 0 && isLocalActive && shotClockFiredKeyRef.current !== rankedClockTurnKey) {
        shotClockFiredKeyRef.current = rankedClockTurnKey;
        const scene = sceneRef.current;
        const states = scene ? scene.getCurrentPenStates() : curRoom.penStates;
        const activePen = onlineSlot === 'p1' ? states.p1 : states.p2;
        const opponentPen = onlineSlot === 'p1' ? states.p2 : states.p1;
        const nudge = computeTimeoutNudgeImpulse(activePen, opponentPen);
        setShotClockNotice('Shot clock expired — Auto-nudge!');
        window.setTimeout(() => setShotClockNotice(null), 2200);
        sceneCallbacksRef.current.onLocalFlick(onlineSlot, nudge);
      } else if (remaining === -6 && !isLocalActive) {
        setShotClockNotice('Opponent shot clock expired — waiting for sync…');
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
    };
  }, [onlineSlot, rankedClockTurnKey]);

  // Real-time subscription to active Firebase Online Room
  const activeRoomCode = onlineRoom?.roomCode ?? null;
  useEffect(() => {
    if (!activeRoomCode) return;

    const unsub = subscribeToRoom(
      activeRoomCode,
      (room) => {
        if (!room) {
          // Host closed room
          setOnlineRoom(null);
          setShellState('lobby');
          setLobbyError('The room was closed by the host.');
          return;
        }

        setOnlineRoom(room);

        // Opponent connection health check
        const opp = onlineSlot === 'p1' ? room.guestProfile : room.hostProfile;
        if (opp && room.status === 'playing') {
          setOpponentDisconnected(!opp.connected || Date.now() - opp.lastSeen > 45000);
        } else {
          setOpponentDisconnected(false);
        }

        // Sync Friendly room stage & pen class preset (Ranked ALWAYS stays Classic + Equal)
        if (room.isRanked) {
          setOnlineFriendlyConfig(DEFAULT_FRIENDLY_CONFIG);
        } else if (room.lastReaction && isConfigReactionTag(room.lastReaction.emoji)) {
          const decoded = decodeFriendlyRoomConfig(room.lastReaction.emoji);
          if (decoded) {
            setOnlineFriendlyConfig(decoded);
          }
        }

        // Reaction popups (skip reserved Friendly config sync tags)
        if (room.lastReaction && room.lastReaction.seq > lastSeenReactionSeqRef.current) {
          lastSeenReactionSeqRef.current = room.lastReaction.seq;
          if (!isConfigReactionTag(room.lastReaction.emoji)) {
            showFloatingEmoji(room.lastReaction.by, room.lastReaction.emoji);
          }
        }

        // State transitions driven by real-time cloud room
        if (room.status === 'waiting') {
          lastAppliedOnlineShotSeqRef.current = 0;
          lastSettledOnlineShotSeqRef.current = 0;
          lastSyncedAimKeyRef.current = '';
          onlineActionLockedRef.current = false;
          pendingOnlineShotRef.current = null;
          if (shellStateRef.current !== 'waiting') {
            setShellState('waiting');
          }
          // Auto-start skill-matched Ranked Rooms once guest connects
          const autoKey = `${room.roomCode}_m${room.matchNumber || 1}`;
          if (
            room.isRanked &&
            room.guestId &&
            onlineSlot === 'p1' &&
            autoStartedRankedRoomRef.current !== autoKey
          ) {
            autoStartedRankedRoomRef.current = autoKey;
            void startOnlineMatch(room).catch(() => {
              autoStartedRankedRoomRef.current = '';
            });
          }
          return;
        }

        if (room.status === 'playing') {
          const isEnteringMatch =
            shellStateRef.current !== 'playing' && shellStateRef.current !== 'paused';
          const isRematchReset =
            room.turnSeq === 0 &&
            (lastSettledOnlineShotSeqRef.current > 0 || lastAppliedOnlineShotSeqRef.current > 0);

          if (isEnteringMatch || isRematchReset) {
            if (isEnteringMatch) {
              soundEngine.startAmbience();
              setRankedSettlement(null);
              setRankedSettling(false);
              setMatchSessionKey((k) => k + 1);
              setShellState('playing');
            }
            lastAppliedOnlineShotSeqRef.current = room.lastShot?.seq ?? 0;
            lastSettledOnlineShotSeqRef.current = 0;
            lastSyncedAimKeyRef.current = '';
            onlineActionLockedRef.current = false;
            pendingOnlineShotRef.current = null;
            setKoCallout(null);
            setShotClockNotice(null);
          }

          const scene = sceneRef.current;
          if (scene) {
            const allowControls = room.phase === 'aiming' && !onlineActionLockedRef.current;
            scene.setTurnAndPermissions(
              room.turn,
              allowControls && onlineSlot === 'p1',
              allowControls && onlineSlot === 'p2'
            );

            // Apply incoming shot from opponent (or own confirmed shot) exactly once per turnSeq
            if (
              room.phase === 'resolving' &&
              room.lastShot &&
              room.lastShot.seq > lastAppliedOnlineShotSeqRef.current
            ) {
              lastSyncedAimKeyRef.current = '';
              lastAppliedOnlineShotSeqRef.current = room.lastShot.seq;
              scene.executeShot(room.lastShot.by, room.lastShot, room.lastShot.seq);
            } else if (room.phase === 'aiming') {
              // Sync canonical settled positions once per aiming turn/round (ignore heartbeats & emojis)
              const aimKey = `${room.matchNumber || 1}_${room.roundNumber}_${room.turnSeq}_${room.turn}`;
              if (lastSyncedAimKeyRef.current !== aimKey) {
                lastSyncedAimKeyRef.current = aimKey;
                scene.syncPenStates(room.penStates);
              }
            } else {
              lastSyncedAimKeyRef.current = '';
            }
          }
          return;
        }

        if (room.status === 'finished' && room.winner) {
          onlineActionLockedRef.current = false;
          pendingOnlineShotRef.current = null;
          lastSyncedAimKeyRef.current = '';
          if (shellStateRef.current !== 'gameover') {
            const won = room.winner === onlineSlot;
            if (won) soundEngine.playVictoryBell();
            else soundEngine.playDefeatSting();
            persistProfile((prev) => ({
              ...prev,
              wins: prev.wins + (won ? 1 : 0),
              losses: prev.losses + (won ? 0 : 1),
              knockouts: prev.knockouts + room.scores[onlineSlot],
            }));
            setShellState('gameover');

            // ONLY online ranked matches affect Competitive Rank XP (server-validated via firestore.rules)
            if (room.isRanked) {
              const claimKey = `${room.roomCode}_m${room.matchNumber || 1}`;
              if (settledClaimKeyRef.current !== claimKey) {
                settledClaimKeyRef.current = claimKey;
                setRankedSettling(true);
                void settleRankedMatch(room, onlineSlot, profileRef.current)
                  .then(async (outcome) => {
                    if (!outcome) return;
                    setRankedSettlement(outcome);
                    setLeaderboardEntry(outcome.entry);
                    persistProfile((prev) => ({
                      ...prev,
                      rankXp: outcome.entry.rankXp,
                      rankedWins: outcome.entry.rankedWins,
                      rankedLosses: outcome.entry.rankedLosses,
                      rankedKnockouts: outcome.entry.rankedKnockouts,
                    }));
                    const pos = await fetchPlayerLeaderboardPosition(outcome.entry.rankXp);
                    setGlobalRankPosition(pos);

                    if (!outcome.alreadyClaimed) {
                      if (outcome.calculation.outcome === 'promoted') {
                        window.setTimeout(() => {
                          soundEngine.playRankPromotion(outcome.calculation.tierChanged);
                        }, 380);
                      } else if (outcome.calculation.outcome === 'demoted') {
                        window.setTimeout(() => {
                          soundEngine.playRankDemotion();
                        }, 380);
                      }
                    }
                  })
                  .catch((err) => {
                    console.error('Ranked settlement failed:', err);
                  })
                  .finally(() => {
                    setRankedSettling(false);
                  });
              }
            }
          }
        }
      },
      (err) => {
        setLobbyError(err.message);
      }
    );

    return unsub;
  }, [activeRoomCode, onlineSlot, persistProfile, showFloatingEmoji]);

  // Periodic presence heartbeat + mobile app-switch / reconnection sync
  useEffect(() => {
    if (!activeRoomCode) return;
    const ping = (connected: boolean) => {
      const r = onlineRoomRef.current;
      if (r && r.status !== 'finished') {
        void sendPresenceHeartbeat(r, onlineSlot, connected);
      }
    };
    const interval = window.setInterval(() => ping(true), 15000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        ping(true);
      }
    };
    const onOnline = () => ping(true);
    const onPageHide = () => ping(false);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [activeRoomCode, onlineSlot]);

  // Scene callbacks ref (never recreates Phaser canvas)
  const sceneCallbacksRef = useRef<SceneCallbacks>({
    onLocalFlick: () => {},
    onTurnSettled: () => {},
  });

  sceneCallbacksRef.current = {
    onLocalFlick: (slot: PlayerSlot, impulse: FlickImpulse) => {
      const room = onlineRoomRef.current;
      if (room && room.status === 'playing') {
        if (
          !canExecuteOnlineLocalFlick({
            room,
            localSlot: onlineSlot,
            flickSlot: slot,
            actionLocked: onlineActionLockedRef.current,
          })
        ) {
          if (room.phase === 'aiming') {
            sceneRef.current?.syncPenStates(room.penStates);
          }
          return;
        }

        // Real Online Multiplayer move submission (locked until turn commit settles)
        const nextSeq = room.turnSeq + 1;
        onlineActionLockedRef.current = true;
        lastAppliedOnlineShotSeqRef.current = nextSeq;
        lastSyncedAimKeyRef.current = '';
        sceneRef.current?.setTurnAndPermissions(room.turn, false, false);
        sceneRef.current?.executeShot(slot, impulse, nextSeq);

        const shotPromise = submitOnlineShot(room, slot, impulse)
          .then(() => true)
          .catch((err) => {
            console.error('Online shot rejected:', err);
            onlineActionLockedRef.current = false;
            const cur = onlineRoomRef.current;
            if (cur && cur.status === 'playing' && cur.phase === 'aiming') {
              sceneRef.current?.syncPenStates(cur.penStates);
              sceneRef.current?.setTurnAndPermissions(
                cur.turn,
                onlineSlot === 'p1',
                onlineSlot === 'p2'
              );
            }
            return false;
          })
          .finally(() => {
            if (pendingOnlineShotRef.current?.seq === nextSeq) {
              pendingOnlineShotRef.current = null;
            }
          });

        pendingOnlineShotRef.current = { seq: nextSeq, slot, promise: shotPromise };
        return;
      }

      // Offline Practice / Local 2P
      const match = localMatchRef.current;
      if (!match || match.phase !== 'aiming' || match.activeTurn !== slot) return;

      setLocalMatch((prev) =>
        prev
          ? {
              ...prev,
              phase: 'resolving',
              stats: {
                ...prev.stats,
                totalShots: prev.stats.totalShots + 1,
                hardestFlick: Math.max(prev.stats.hardestFlick, Math.round(impulse.power * 100)),
              },
            }
          : prev
      );
      sceneRef.current?.executeShot(slot, impulse);
    },

    onTurnSettled: ({
      penStates,
      p1Off,
      p2Off,
      collisionsThisTurn,
      obstacleHitsThisTurn,
      hardestFlickPower,
      shotAbsSpin,
      shotSlot,
      shotSeq,
    }) => {
      const initialRoom = onlineRoomRef.current;
      if (initialRoom && initialRoom.status === 'playing') {
        void (async () => {
          let confirmedLocalShotSeq = 0;
          const pending = pendingOnlineShotRef.current;
          if (
            pending &&
            pending.slot === onlineSlot &&
            (shotSeq === 0 || pending.seq === shotSeq)
          ) {
            const ok = await pending.promise;
            if (!ok) return;
            confirmedLocalShotSeq = pending.seq;
          }

          const room = onlineRoomRef.current;
          if (
            !shouldCommitOnlineTurnSettlement({
              room,
              localSlot: onlineSlot,
              settledShotSlot: shotSlot,
              settledShotSeq: shotSeq,
              lastCommittedSeq: lastSettledOnlineShotSeqRef.current,
              confirmedLocalShotSeq,
            }) ||
            !room
          ) {
            return;
          }

          const effectiveSeq = shotSeq > 0 ? shotSeq : room.turnSeq;
          lastSettledOnlineShotSeqRef.current = effectiveSeq;

          const outcome = resolveTurnOutcome({
            p1Off,
            p2Off,
            activeTurn: room.turn,
            scores: room.scores,
            targetWins: room.targetWins,
          });

          const nextStats: MatchStats = {
            totalShots: room.stats.totalShots,
            collisions: room.stats.collisions + collisionsThisTurn,
            hardestFlick: Math.max(room.stats.hardestFlick, hardestFlickPower),
          };

          if (outcome.roundWinner) {
            const winnerLabel =
              outcome.roundWinner === 'p1'
                ? room.hostProfile.displayName
                : room.guestProfile?.displayName || 'Player 2';
            const callout = computeKoCallout({
              knockedOut: outcome.knockedOut,
              activeTurn: room.turn,
              roundWinner: outcome.roundWinner,
              winnerName: winnerLabel,
              collisionsThisTurn,
              obstacleHitsThisTurn,
              hardestFlickPower,
              absSpin: shotAbsSpin,
              isMatchPoint: Boolean(outcome.matchWinner),
            });
            setKoCallout(callout);
            window.setTimeout(() => setKoCallout(null), 1750);
          }

          const nextPhase: RoundPhase = outcome.matchWinner
            ? 'match_over'
            : outcome.roundWinner
            ? 'round_over'
            : 'aiming';

          try {
            await commitOnlineTurnResult(room, {
              penStates,
              turn: outcome.nextTurn,
              phase: nextPhase,
              scores: outcome.nextScores,
              roundNumber: room.roundNumber,
              status: outcome.matchWinner ? 'finished' : 'playing',
              winner: outcome.matchWinner,
              stats: nextStats,
            });
            if (nextPhase === 'round_over') {
              window.setTimeout(() => {
                const latest = onlineRoomRef.current;
                if (
                  latest &&
                  latest.status === 'playing' &&
                  latest.phase === 'round_over' &&
                  latest.roundNumber === room.roundNumber &&
                  (latest.matchNumber || 1) === (room.matchNumber || 1)
                ) {
                  void advanceOnlineNextRound(latest);
                }
              }, 1650);
            }
          } catch (err) {
            console.error('Online turn commit failed:', err);
          } finally {
            onlineActionLockedRef.current = false;
            const cur = onlineRoomRef.current;
            if (cur && cur.status === 'playing') {
              const allow = cur.phase === 'aiming';
              sceneRef.current?.setTurnAndPermissions(
                cur.turn,
                allow && onlineSlot === 'p1',
                allow && onlineSlot === 'p2'
              );
            }
          }
        })();
        return;
      }

      // Offline Practice / Local 2P resolution
      const match = localMatchRef.current;
      if (!match) return;

      const outcome = resolveTurnOutcome({
        p1Off,
        p2Off,
        activeTurn: match.activeTurn,
        scores: match.scores,
        targetWins: match.targetWins,
      });

      const nextStats: MatchStats = {
        totalShots: match.stats.totalShots,
        collisions: match.stats.collisions + collisionsThisTurn,
        hardestFlick: Math.max(match.stats.hardestFlick, hardestFlickPower),
      };

      if (outcome.roundWinner) {
        const winnerName =
          outcome.roundWinner === 'p1' ? profileRef.current.displayName : match.p2Name;
        const callout = computeKoCallout({
          knockedOut: outcome.knockedOut,
          activeTurn: match.activeTurn,
          roundWinner: outcome.roundWinner,
          winnerName,
          collisionsThisTurn,
          obstacleHitsThisTurn,
          hardestFlickPower,
          absSpin: shotAbsSpin,
          isMatchPoint: Boolean(outcome.matchWinner),
        });
        setKoCallout(callout);
      }

      if (outcome.matchWinner) {
        const localWon = match.mode === 'local' ? outcome.matchWinner === 'p1' : outcome.matchWinner === 'p1';
        sceneRef.current?.setTurnAndPermissions(outcome.nextTurn, false, false);
        setLocalMatch({
          ...match,
          scores: outcome.nextScores,
          phase: 'match_over',
          winner: outcome.matchWinner,
          stats: nextStats,
        });

        persistProfile((prev) => ({
          ...prev,
          wins: prev.wins + (localWon ? 1 : 0),
          losses: prev.losses + (!localWon && match.mode === 'practice' ? 1 : 0),
          knockouts: prev.knockouts + outcome.nextScores.p1,
        }));

        window.setTimeout(() => {
          setKoCallout(null);
          if (localWon) soundEngine.playVictoryBell();
          else soundEngine.playDefeatSting();
          setShellState('gameover');
        }, 900);
        return;
      }

      if (outcome.roundWinner) {
        sceneRef.current?.setTurnAndPermissions(outcome.nextTurn, false, false);
        setLocalMatch({
          ...match,
          scores: outcome.nextScores,
          activeTurn: outcome.nextTurn,
          phase: 'round_over',
          stats: nextStats,
        });

        window.setTimeout(() => {
          setKoCallout(null);
          const fresh = getInitialPenStates();
          const cur = localMatchRef.current;
          if (!cur) return;
          setLocalMatch({
            ...cur,
            roundNumber: cur.roundNumber + 1,
            phase: 'aiming',
          });
          sceneRef.current?.loadRound({
            p1Skin: getPenById(profileRef.current.selectedPenId, profileRef.current.customPenColors),
            p2Skin: getPenById(cur.p2PenId),
            p1Color: profileRef.current.profileColor,
            p2Color: cur.p2Color,
            penStates: fresh,
            activeTurn: outcome.nextTurn,
            canLocalControlP1: true,
            canLocalControlP2: cur.mode === 'local',
            stageId: cur.stageId,
            penClassesEnabled: cur.penClassesEnabled,
          });
        }, 1650);
        return;
      }

      // No KO — continue round with next turn
      setLocalMatch({
        ...match,
        activeTurn: outcome.nextTurn,
        phase: 'aiming',
        stats: nextStats,
      });
      sceneRef.current?.setTurnAndPermissions(outcome.nextTurn, true, match.mode === 'local');
    },
  };

  // Online Lobby & Ranked Matchmaking Handlers
  const handleCancelRankedMatchmaking = useCallback(async () => {
    if (matchmakingHandleRef.current) {
      const handle = matchmakingHandleRef.current;
      matchmakingHandleRef.current = null;
      await handle.cancel();
    }
    setMatchmakingStatus(null);
  }, []);

  const handleStartRankedMatchmaking = async () => {
    setLobbyBusy(true);
    setLobbyError(null);
    await handleCancelRankedMatchmaking();
    try {
      const handle = await startRankedMatchmaking({
        profile: profileRef.current,
        format: selectedFormat,
        onStatus: (update) => {
          setMatchmakingStatus(update);
        },
        onMatched: (room, slot) => {
          matchmakingHandleRef.current = null;
          setMatchmakingStatus(null);
          setRankedSettlement(null);
          setRankedSettling(false);
          setOnlineSlot(slot);
          setOnlineRoom(room);
          setLocalMatch(null);
          setShellState(room.status === 'playing' ? 'playing' : 'waiting');
        },
        onError: (msg) => {
          matchmakingHandleRef.current = null;
          setMatchmakingStatus(null);
          setLobbyError(msg);
        },
      });
      matchmakingHandleRef.current = handle;
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Unable to enter Ranked Matchmaking.');
      setMatchmakingStatus(null);
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleAddFriend = async (friendUid: string) => {
    if (!authUser) return;
    try {
      await addFriendByUid(authUser.uid, friendUid);
      setFriendIds((prev) => (prev.includes(friendUid) ? prev : [...prev, friendUid]));
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Unable to add friend.');
    }
  };

  const handleSignInGoogle = async () => {
    setLobbyBusy(true);
    setLobbyError(null);
    const res = await signInWithGoogleAccount();
    setLobbyBusy(false);
    if (!res.ok) setLobbyError(res.message);
  };

  const handleCreateRoom = async () => {
    await handleCancelRankedMatchmaking();
    setLobbyBusy(true);
    setLobbyError(null);
    try {
      // Private friend rooms are always Friendly (isRanked: false) and carry host stage/pen-class selection
      const hostFriendlyCfg = friendlyConfigRef.current;
      const room = await createPrivateRoom(profile, selectedFormat, false, hostFriendlyCfg);
      setOnlineFriendlyConfig(hostFriendlyCfg);
      setRankedSettlement(null);
      setOnlineSlot('p1');
      setOnlineRoom(room);
      setLocalMatch(null);
      setShellState('waiting');
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Unable to create room.');
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleJoinRoom = async (code: string) => {
    await handleCancelRankedMatchmaking();
    setLobbyBusy(true);
    setLobbyError(null);
    try {
      const { room, slot } = await joinPrivateRoom(code, profile);
      try {
        window.sessionStorage.removeItem('penfight_pending_room');
      } catch {
        // ignore
      }
      if (room.isRanked) {
        setOnlineFriendlyConfig(DEFAULT_FRIENDLY_CONFIG);
      } else if (room.lastReaction && isConfigReactionTag(room.lastReaction.emoji)) {
        const decoded = decodeFriendlyRoomConfig(room.lastReaction.emoji);
        setOnlineFriendlyConfig(decoded ?? DEFAULT_FRIENDLY_CONFIG);
      }
      setRankedSettlement(null);
      setOnlineSlot(slot);
      setOnlineRoom(room);
      setLocalMatch(null);
      setShellState(room.status === 'playing' ? 'playing' : 'waiting');
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Unable to join room.');
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleLeaveOnlineRoom = async () => {
    await handleCancelRankedMatchmaking();
    if (!onlineRoom) {
      setShellState('title');
      return;
    }
    setLobbyBusy(true);
    try {
      await leaveOnlineRoom(onlineRoom, onlineSlot);
    } catch {
      // ignore if already deleted
    } finally {
      setLobbyBusy(false);
      setOnlineRoom(null);
      setRankedSettlement(null);
      setRankedSettling(false);
      soundEngine.stopAmbience();
      setShellState('title');
    }
  };

  // Initial Three.js Round Config derived for current active match session
  const activeArenaData = useMemo(() => {
    if (onlineRoom && (shellState === 'playing' || shellState === 'paused' || shellState === 'gameover')) {
      const p1Skin = getPenById(onlineRoom.hostProfile.penId, onlineRoom.hostProfile.customPenColors);
      const p2Skin = onlineRoom.guestProfile
        ? getPenById(onlineRoom.guestProfile.penId, onlineRoom.guestProfile.customPenColors)
        : getPenById('red_ballpoint');
      const allowInitialControls = onlineRoom.status === 'playing' && onlineRoom.phase === 'aiming';
      const effectiveStageId: DeskStageId = onlineRoom.isRanked
        ? 'classic'
        : onlineFriendlyConfig.stageId;
      const effectiveClasses = !onlineRoom.isRanked && onlineFriendlyConfig.penClassesEnabled;
      const stageSpec = getDeskStageById(effectiveStageId);
      const initialRoundConfig: RoundLoadConfig = {
        p1Skin,
        p2Skin,
        p1Color: onlineRoom.hostProfile.profileColor,
        p2Color: onlineRoom.guestProfile?.profileColor ?? '#DC2626',
        penStates: onlineRoom.penStates,
        activeTurn: onlineRoom.turn,
        canLocalControlP1: allowInitialControls && onlineSlot === 'p1',
        canLocalControlP2: allowInitialControls && onlineSlot === 'p2',
        stageId: effectiveStageId,
        penClassesEnabled: effectiveClasses,
      };
      return {
        mode: 'online' as GameMode,
        isRanked: Boolean(onlineRoom.isRanked),
        format: onlineRoom.format,
        roomCode: onlineRoom.roomCode,
        stageName: stageSpec.name,
        penClassesEnabled: effectiveClasses,
        opponentUid: onlineSlot === 'p1' ? onlineRoom.guestId : onlineRoom.hostId,
        p1Name: onlineRoom.hostProfile.displayName,
        p2Name: onlineRoom.guestProfile?.displayName ?? 'Challenger',
        p1Color: onlineRoom.hostProfile.profileColor,
        p2Color: onlineRoom.guestProfile?.profileColor ?? '#DC2626',
        scores: onlineRoom.scores,
        roundNumber: onlineRoom.roundNumber,
        activeTurn: onlineRoom.turn,
        localSlot: onlineSlot,
        phase: onlineRoom.phase,
        winner: onlineRoom.winner,
        stats: onlineRoom.stats,
        rematchVotes: onlineRoom.rematchVotes,
        initialRoundConfig,
      };
    }

    if (localMatch && (shellState === 'playing' || shellState === 'paused' || shellState === 'gameover')) {
      const p1Skin = getPenById(profile.selectedPenId, profile.customPenColors);
      const p2Skin = getPenById(localMatch.p2PenId);
      const stageSpec = getDeskStageById(localMatch.stageId);
      const initialRoundConfig: RoundLoadConfig = {
        p1Skin,
        p2Skin,
        p1Color: profile.profileColor,
        p2Color: localMatch.p2Color,
        penStates: getInitialPenStates(),
        activeTurn: localMatch.activeTurn,
        canLocalControlP1: true,
        canLocalControlP2: localMatch.mode === 'local',
        stageId: localMatch.stageId,
        penClassesEnabled: localMatch.penClassesEnabled,
      };
      return {
        mode: localMatch.mode as GameMode,
        isRanked: false,
        format: localMatch.format,
        roomCode: undefined,
        stageName: stageSpec.name,
        penClassesEnabled: localMatch.penClassesEnabled,
        opponentUid: null,
        p1Name: profile.displayName,
        p2Name: localMatch.p2Name,
        p1Color: profile.profileColor,
        p2Color: localMatch.p2Color,
        scores: localMatch.scores,
        roundNumber: localMatch.roundNumber,
        activeTurn: localMatch.activeTurn,
        localSlot: 'p1' as PlayerSlot,
        phase: localMatch.phase,
        winner: localMatch.winner,
        stats: localMatch.stats,
        rematchVotes: undefined,
        initialRoundConfig,
      };
    }

    return null;
  }, [localMatch, onlineFriendlyConfig, onlineRoom, onlineSlot, profile, shellState]);

  const handleSendEmoji = (emoji: string) => {
    if (onlineRoom) {
      showFloatingEmoji(onlineSlot, emoji);
      void sendOnlineReaction(onlineRoom, onlineSlot, emoji).catch(() => {});
    } else if (localMatch) {
      const sender: PlayerSlot = localMatch.mode === 'local' ? localMatch.activeTurn : 'p1';
      showFloatingEmoji(sender, emoji);
    }
  };

  return (
    <ErrorBoundary>
      {shellState === 'title' && (
        <MainMenu
          profile={profile}
          globalRankPosition={globalRankPosition}
          friendlyConfig={friendlyConfig}
          onChangeFriendlyConfig={setFriendlyConfig}
          onChangeDisplayName={handleSaveUsername}
          onPlayOnline={() => {
            setLobbyError(null);
            setShellState('lobby');
          }}
          onPlayLocal={() => startOfflineMatch('local', selectedFormat)}
          onPlayPractice={() => startOfflineMatch('practice', selectedFormat)}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
          onOpenCollection={() => setShowCollection(true)}
          onOpenSettings={() => setShowSettings(true)}
        />
      )}

      {shellState === 'lobby' && (
        <OnlineLobby
          user={authUser}
          authLoading={authLoading}
          profile={profile}
          globalRankPosition={globalRankPosition}
          initialRoomCode={inviteCodeFromUrl}
          friendlyConfig={friendlyConfig}
          onChangeFriendlyConfig={setFriendlyConfig}
          matchmakingStatus={matchmakingStatus}
          onChangeDisplayName={handleSaveUsername}
          onSignInGoogle={handleSignInGoogle}
          onSignOut={async () => {
            await handleCancelRankedMatchmaking();
            await signOutAccount();
          }}
          onStartRankedMatchmaking={handleStartRankedMatchmaking}
          onCancelRankedMatchmaking={handleCancelRankedMatchmaking}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
          onBack={() => {
            void handleCancelRankedMatchmaking();
            setShellState('title');
          }}
          errorMessage={lobbyError}
          busy={lobbyBusy}
        />
      )}

      {shellState === 'waiting' && onlineRoom && (
        <WaitingRoom
          room={onlineRoom}
          localSlot={onlineSlot}
          friendlyConfig={onlineFriendlyConfig}
          isFriendWithOpponent={Boolean(
            (onlineSlot === 'p1' ? onlineRoom.guestId : onlineRoom.hostId) &&
              friendIds.includes(
                (onlineSlot === 'p1' ? onlineRoom.guestId : onlineRoom.hostId) as string
              )
          )}
          onAddFriend={authUser ? handleAddFriend : undefined}
          busy={lobbyBusy}
          onToggleReady={async () => {
            setLobbyError(null);
            const curReady =
              onlineSlot === 'p1'
                ? onlineRoom.hostProfile.ready
                : Boolean(onlineRoom.guestProfile?.ready);
            try {
              await updateParticipantReady(onlineRoom, onlineSlot, !curReady);
            } catch (err) {
              setLobbyError(err instanceof Error ? err.message : 'Unable to update ready status.');
            }
          }}
          onStartMatch={async () => {
            setLobbyBusy(true);
            setLobbyError(null);
            try {
              await startOnlineMatch(onlineRoom);
            } catch (err) {
              setLobbyError(err instanceof Error ? err.message : 'Unable to start match.');
            } finally {
              setLobbyBusy(false);
            }
          }}
          onLeaveRoom={handleLeaveOnlineRoom}
          errorMessage={lobbyError}
        />
      )}

      {activeArenaData && (
        <GameArena
          key={matchSessionKey}
          mode={activeArenaData.mode}
          format={activeArenaData.format}
          roomCode={activeArenaData.roomCode}
          stageName={activeArenaData.stageName}
          penClassesEnabled={activeArenaData.penClassesEnabled}
          shotClockSeconds={activeArenaData.isRanked ? shotClockSeconds : null}
          shotClockNotice={shotClockNotice}
          p1Name={activeArenaData.p1Name}
          p2Name={activeArenaData.p2Name}
          p1Color={activeArenaData.p1Color}
          p2Color={activeArenaData.p2Color}
          scores={activeArenaData.scores}
          roundNumber={activeArenaData.roundNumber}
          activeTurn={activeArenaData.activeTurn}
          localSlot={activeArenaData.localSlot}
          phase={activeArenaData.phase}
          paused={shellState === 'paused'}
          settings={settings}
          koCallout={koCallout}
          opponentDisconnected={opponentDisconnected}
          emojiBubble={emojiBubble}
          initialRoundConfig={activeArenaData.initialRoundConfig}
          sceneRef={sceneRef}
          callbacksRef={sceneCallbacksRef}
          onSendEmoji={handleSendEmoji}
          onChangeCameraAngle={(cameraAngle) => {
            soundEngine.playCameraSwitch();
            setSettings((s) => ({ ...s, cameraAngle }));
          }}
          onToggleMute={() => setSettings((s) => ({ ...s, muted: !s.muted }))}
          onTogglePause={() => setShellState((s) => (s === 'playing' ? 'paused' : 'playing'))}
        />
      )}

      {shellState === 'paused' && activeArenaData && (
        <PauseModal
          mode={activeArenaData.mode}
          onResume={() => setShellState('playing')}
          onRestart={() => {
            if (localMatch) {
              startOfflineMatch(localMatch.mode, localMatch.format);
            }
          }}
          onOpenSettings={() => setShowSettings(true)}
          onQuit={() => {
            if (onlineRoom) {
              void handleLeaveOnlineRoom();
            } else {
              soundEngine.stopAmbience();
              setLocalMatch(null);
              setShellState('title');
            }
          }}
        />
      )}

      {shellState === 'gameover' && activeArenaData && activeArenaData.winner && (
        <MatchResultsModal
          mode={activeArenaData.mode}
          isRanked={activeArenaData.isRanked}
          winner={activeArenaData.winner}
          localSlot={activeArenaData.localSlot}
          p1Name={activeArenaData.p1Name}
          p2Name={activeArenaData.p2Name}
          scores={activeArenaData.scores}
          stats={activeArenaData.stats}
          rematchVotes={activeArenaData.rematchVotes}
          rankedSettlement={rankedSettlement}
          rankedSettling={rankedSettling}
          globalRankPosition={globalRankPosition}
          opponentUid={activeArenaData.opponentUid}
          isFriendWithOpponent={Boolean(
            activeArenaData.opponentUid && friendIds.includes(activeArenaData.opponentUid)
          )}
          onAddFriend={authUser ? handleAddFriend : undefined}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
          onRematch={() => {
            if (onlineRoom) {
              void voteOnlineRematch(onlineRoom, onlineSlot);
            } else if (localMatch) {
              startOfflineMatch(localMatch.mode, localMatch.format);
            }
          }}
          onMainMenu={() => {
            if (onlineRoom) {
              void handleLeaveOnlineRoom();
            } else {
              soundEngine.stopAmbience();
              setLocalMatch(null);
              setShellState('title');
            }
          }}
        />
      )}

      {showLeaderboard && (
        <LeaderboardModal
          user={authUser}
          profile={profile}
          myEntry={leaderboardEntry}
          globalPosition={globalRankPosition}
          onFriendsUpdated={setFriendIds}
          onSignInGoogle={handleSignInGoogle}
          onClose={() => setShowLeaderboard(false)}
        />
      )}

      {showCollection && (
        <PenCollectionModal
          profile={profile}
          onSelectPen={(penId: PenId) => {
            soundEngine.playPenClick(getPenById(penId).style);
            persistProfile((prev) => ({ ...prev, selectedPenId: penId }));
          }}
          onChangeCustomColors={(customPenColors: CustomPenColors) => {
            persistProfile((prev) => ({ ...prev, customPenColors }));
          }}
          onClose={() => setShowCollection(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          profile={profile}
          settings={settings}
          onUpdateProfile={(patch) => {
            persistProfile((prev) => ({ ...prev, ...patch }));
            if (patch.displayName) {
              const cleaned = patch.displayName.trim().slice(0, 24);
              if (cleaned) {
                setLeaderboardEntry((cur) => (cur ? { ...cur, displayName: cleaned } : cur));
              }
            }
          }}
          onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          onClose={() => setShowSettings(false)}
        />
      )}
    </ErrorBoundary>
  );
}
