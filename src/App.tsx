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
import { computeUnlockedPens, getPenById } from './game/pens';
import {
  computeCpuShot,
  getInitialPenStates,
  getTargetWinsForFormat,
  isValidRoomCodeFormat,
  resolveTurnOutcome,
} from './game/rules';
import { soundEngine } from './game/sound';
import type { PenFightScene, RoundLoadConfig, SceneCallbacks } from './game/PenFightScene';
import type {
  CustomPenColors,
  FlickImpulse,
  GameMode,
  GameShellState,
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
  voteOnlineRematch,
} from './multiplayer/roomService';
import {
  loadLocalProfile,
  loadLocalSettings,
  saveLocalProfile,
  saveLocalSettings,
} from './utils/storage';

interface LocalMatchState {
  mode: 'practice' | 'local';
  format: MatchFormat;
  targetWins: number;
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
  const [selectedFormat, setSelectedFormat] = useState<MatchFormat>('bo3');
  const [shellState, setShellState] = useState<GameShellState>('title');

  // Modals
  const [showCollection, setShowCollection] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  // Firebase Auth & Online Room state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [lobbyBusy, setLobbyBusy] = useState(false);
  const [inviteCodeFromUrl, setInviteCodeFromUrl] = useState<string>('');
  const [onlineRoom, setOnlineRoom] = useState<RoomState | null>(null);
  const [onlineSlot, setOnlineSlot] = useState<PlayerSlot>('p1');
  const [opponentDisconnected, setOpponentDisconnected] = useState(false);

  // Offline Match state (Practice vs CPU or Local 2P)
  const [localMatch, setLocalMatch] = useState<LocalMatchState | null>(null);
  const [matchSessionKey, setMatchSessionKey] = useState(0);
  const [roundBanner, setRoundBanner] = useState<string | null>(null);
  const [emojiBubble, setEmojiBubble] = useState<ActiveEmojiBubble | null>(null);

  // Phaser imperative refs
  const sceneRef = useRef<PenFightScene | null>(null);
  const lastAppliedOnlineShotSeqRef = useRef<number>(0);
  const lastSeenReactionSeqRef = useRef<number>(0);
  const onlineRoomRef = useRef<RoomState | null>(null);
  const localMatchRef = useRef<LocalMatchState | null>(null);
  const profileRef = useRef<PlayerProfileData>(profile);
  const shellStateRef = useRef<GameShellState>(shellState);

  onlineRoomRef.current = onlineRoom;
  localMatchRef.current = localMatch;
  profileRef.current = profile;
  shellStateRef.current = shellState;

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
    const unsub = subscribeAuth((user) => {
      setAuthUser(user);
      setAuthLoading(false);
      if (user) {
        void loadCloudProfile(user.uid)
          .then((cloud) => {
            if (cloud) {
              setProfile((prev) => {
                const merged: PlayerProfileData = {
                  ...prev,
                  ...cloud,
                  uid: user.uid,
                  unlockedPens: computeUnlockedPens({
                    wins: Math.max(prev.wins, cloud.wins),
                    knockouts: Math.max(prev.knockouts, cloud.knockouts),
                    unlockedPens: [...prev.unlockedPens, ...cloud.unlockedPens],
                  }),
                };
                saveLocalProfile(merged);
                return merged;
              });
            } else {
              const fallbackName = user.displayName?.trim().slice(0, 24) || profileRef.current.displayName;
              const next = { ...profileRef.current, uid: user.uid, displayName: fallbackName };
              setProfile(next);
              saveLocalProfile(next);
              void saveCloudProfile(next).catch(() => {});
            }
          })
          .catch(() => {});
      }
    });
    return unsub;
  }, []);

  const persistProfile = useCallback((updater: (prev: PlayerProfileData) => PlayerProfileData) => {
    setProfile((prev) => {
      const nextRaw = updater(prev);
      const next: PlayerProfileData = {
        ...nextRaw,
        unlockedPens: computeUnlockedPens(nextRaw),
      };
      saveLocalProfile(next);
      if (authUser) {
        void saveCloudProfile({ ...next, uid: authUser.uid }).catch(() => {});
      }
      return next;
    });
  }, [authUser]);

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
    (mode: 'practice' | 'local', format: MatchFormat = selectedFormat) => {
      soundEngine.startAmbience();
      const targetWins = getTargetWinsForFormat(format);
      const p2PenId: PenId =
        profileRef.current.selectedPenId === 'red_ballpoint' ? 'classic_blue' : 'red_ballpoint';

      setOnlineRoom(null);
      setRoundBanner(null);
      setLocalMatch({
        mode,
        format,
        targetWins,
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

  // Handle query params on boot (?autostart=1 or ?room=XXXXXX) & preserve room across mobile OAuth redirect
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart');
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
      startOfflineMatch('practice', 'bo3');
    }
  }, [startOfflineMatch]);

  // Global keyboard shortcuts (Enter/Space on title, Esc/P for pause, M for mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (shellStateRef.current === 'title' && !showCollection && !showSettings) {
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
  }, [selectedFormat, showCollection, showSettings, startOfflineMatch]);

  // CPU turn automation for Practice mode
  useEffect(() => {
    if (shellState !== 'playing' || !localMatch) return;
    if (localMatch.mode !== 'practice') return;
    if (localMatch.phase !== 'aiming' || localMatch.activeTurn !== 'p2') return;

    const timer = window.setTimeout(() => {
      const scene = sceneRef.current;
      const cur = localMatchRef.current;
      if (!scene || !cur || cur.phase !== 'aiming' || cur.activeTurn !== 'p2') return;

      const states = scene.getCurrentPenStates();
      const impulse = computeCpuShot(states.p2, states.p1);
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

        // Reaction popups
        if (room.lastReaction && room.lastReaction.seq > lastSeenReactionSeqRef.current) {
          lastSeenReactionSeqRef.current = room.lastReaction.seq;
          showFloatingEmoji(room.lastReaction.by, room.lastReaction.emoji);
        }

        // State transitions driven by real-time cloud room
        if (room.status === 'waiting') {
          if (shellStateRef.current !== 'waiting') {
            setShellState('waiting');
          }
          return;
        }

        if (room.status === 'playing') {
          if (shellStateRef.current === 'waiting' || shellStateRef.current === 'gameover') {
            soundEngine.startAmbience();
            lastAppliedOnlineShotSeqRef.current = room.lastShot?.seq ?? 0;
            setRoundBanner(null);
            setMatchSessionKey((k) => k + 1);
            setShellState('playing');
          }

          const scene = sceneRef.current;
          if (scene) {
            scene.setTurnAndPermissions(room.turn, onlineSlot === 'p1', onlineSlot === 'p2');

            // Apply incoming shot from opponent (or own confirmed shot) exactly once per turnSeq
            if (
              room.phase === 'resolving' &&
              room.lastShot &&
              room.lastShot.seq > lastAppliedOnlineShotSeqRef.current
            ) {
              lastAppliedOnlineShotSeqRef.current = room.lastShot.seq;
              scene.executeShot(room.lastShot.by, room.lastShot);
            } else if (room.phase === 'aiming') {
              // Sync canonical settled positions between turns & round resets
              scene.syncPenStates(room.penStates);
            }
          }
          return;
        }

        if (room.status === 'finished' && room.winner) {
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
      if (r) {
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
        // Real Online Multiplayer move submission
        lastAppliedOnlineShotSeqRef.current = room.turnSeq + 1;
        sceneRef.current?.executeShot(slot, impulse);
        void submitOnlineShot(room, slot, impulse).catch((err) => {
          console.error('Online shot rejected:', err);
          // Reconcile back to server truth on rejection
          sceneRef.current?.syncPenStates(room.penStates);
        });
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

    onTurnSettled: ({ penStates, p1Off, p2Off, collisionsThisTurn, hardestFlickPower }) => {
      const room = onlineRoomRef.current;
      if (room && room.status === 'playing') {
        // Active shooter (or host) commits canonical settled result to Firebase
        const isAuthoritativeForTurn =
          (room.turn === 'p1' && onlineSlot === 'p1') ||
          (room.turn === 'p2' && onlineSlot === 'p2');

        if (!isAuthoritativeForTurn) return;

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
          setRoundBanner(
            outcome.knockedOut === 'both'
              ? `DOUBLE KO! ${winnerLabel} scores!`
              : `KNOCKOUT! ${winnerLabel} scores!`
          );
          window.setTimeout(() => setRoundBanner(null), 1600);
        }

        const nextPhase: RoundPhase = outcome.matchWinner
          ? 'match_over'
          : outcome.roundWinner
          ? 'round_over'
          : 'aiming';

        void commitOnlineTurnResult(room, {
          penStates,
          turn: outcome.nextTurn,
          phase: nextPhase,
          scores: outcome.nextScores,
          roundNumber: room.roundNumber,
          status: outcome.matchWinner ? 'finished' : 'playing',
          winner: outcome.matchWinner,
          stats: nextStats,
        }).then(() => {
          if (nextPhase === 'round_over') {
            window.setTimeout(() => {
              const latest = onlineRoomRef.current;
              if (latest && latest.phase === 'round_over') {
                void advanceOnlineNextRound(latest);
              }
            }, 1500);
          }
        });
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
        setRoundBanner(
          outcome.knockedOut === 'both'
            ? `DOUBLE KO! ${winnerName} scores!`
            : `KNOCKOUT! ${winnerName} scores!`
        );
      }

      if (outcome.matchWinner) {
        const localWon = match.mode === 'local' ? outcome.matchWinner === 'p1' : outcome.matchWinner === 'p1';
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
          setRoundBanner(null);
          if (localWon) soundEngine.playVictoryBell();
          else soundEngine.playDefeatSting();
          setShellState('gameover');
        }, 700);
        return;
      }

      if (outcome.roundWinner) {
        setLocalMatch({
          ...match,
          scores: outcome.nextScores,
          activeTurn: outcome.nextTurn,
          phase: 'round_over',
          stats: nextStats,
        });

        window.setTimeout(() => {
          setRoundBanner(null);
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
          });
        }, 1500);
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

  // Online Lobby Handlers
  const handleSignInGoogle = async () => {
    setLobbyBusy(true);
    setLobbyError(null);
    const res = await signInWithGoogleAccount();
    setLobbyBusy(false);
    if (!res.ok) setLobbyError(res.message);
  };

  const handleCreateRoom = async () => {
    setLobbyBusy(true);
    setLobbyError(null);
    try {
      const room = await createPrivateRoom(profile, selectedFormat);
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
    setLobbyBusy(true);
    setLobbyError(null);
    try {
      const { room, slot } = await joinPrivateRoom(code, profile);
      try {
        window.sessionStorage.removeItem('penfight_pending_room');
      } catch {
        // ignore
      }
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
      soundEngine.stopAmbience();
      setShellState('title');
    }
  };

  // Initial Phaser Round Config derived for current active match session
  const activeArenaData = useMemo(() => {
    if (onlineRoom && (shellState === 'playing' || shellState === 'paused' || shellState === 'gameover')) {
      const p1Skin = getPenById(onlineRoom.hostProfile.penId, onlineRoom.hostProfile.customPenColors);
      const p2Skin = onlineRoom.guestProfile
        ? getPenById(onlineRoom.guestProfile.penId, onlineRoom.guestProfile.customPenColors)
        : getPenById('red_ballpoint');
      const initialRoundConfig: RoundLoadConfig = {
        p1Skin,
        p2Skin,
        p1Color: onlineRoom.hostProfile.profileColor,
        p2Color: onlineRoom.guestProfile?.profileColor ?? '#DC2626',
        penStates: onlineRoom.penStates,
        activeTurn: onlineRoom.turn,
        canLocalControlP1: onlineSlot === 'p1',
        canLocalControlP2: onlineSlot === 'p2',
      };
      return {
        mode: 'online' as GameMode,
        format: onlineRoom.format,
        roomCode: onlineRoom.roomCode,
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
      const initialRoundConfig: RoundLoadConfig = {
        p1Skin,
        p2Skin,
        p1Color: profile.profileColor,
        p2Color: localMatch.p2Color,
        penStates: getInitialPenStates(),
        activeTurn: localMatch.activeTurn,
        canLocalControlP1: true,
        canLocalControlP2: localMatch.mode === 'local',
      };
      return {
        mode: localMatch.mode as GameMode,
        format: localMatch.format,
        roomCode: undefined,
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
  }, [localMatch, onlineRoom, onlineSlot, profile, shellState]);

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
          selectedFormat={selectedFormat}
          onSelectFormat={setSelectedFormat}
          onPlayOnline={() => {
            setLobbyError(null);
            setShellState('lobby');
          }}
          onPlayLocal={() => startOfflineMatch('local', selectedFormat)}
          onPlayPractice={() => startOfflineMatch('practice', selectedFormat)}
          onOpenCollection={() => setShowCollection(true)}
          onOpenSettings={() => setShowSettings(true)}
        />
      )}

      {shellState === 'lobby' && (
        <OnlineLobby
          user={authUser}
          authLoading={authLoading}
          profile={profile}
          selectedFormat={selectedFormat}
          initialRoomCode={inviteCodeFromUrl}
          onSelectFormat={setSelectedFormat}
          onSignInGoogle={handleSignInGoogle}
          onSignOut={signOutAccount}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onBack={() => setShellState('title')}
          errorMessage={lobbyError}
          busy={lobbyBusy}
        />
      )}

      {shellState === 'waiting' && onlineRoom && (
        <WaitingRoom
          room={onlineRoom}
          localSlot={onlineSlot}
          busy={lobbyBusy}
          onToggleReady={async () => {
            const curReady =
              onlineSlot === 'p1'
                ? onlineRoom.hostProfile.ready
                : Boolean(onlineRoom.guestProfile?.ready);
            await updateParticipantReady(onlineRoom, onlineSlot, !curReady);
          }}
          onStartMatch={async () => {
            setLobbyBusy(true);
            try {
              await startOnlineMatch(onlineRoom);
            } finally {
              setLobbyBusy(false);
            }
          }}
          onLeaveRoom={handleLeaveOnlineRoom}
        />
      )}

      {activeArenaData && (
        <GameArena
          key={matchSessionKey}
          mode={activeArenaData.mode}
          format={activeArenaData.format}
          roomCode={activeArenaData.roomCode}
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
          roundBanner={roundBanner}
          opponentDisconnected={opponentDisconnected}
          emojiBubble={emojiBubble}
          initialRoundConfig={activeArenaData.initialRoundConfig}
          sceneRef={sceneRef}
          callbacksRef={sceneCallbacksRef}
          onSendEmoji={handleSendEmoji}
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
          winner={activeArenaData.winner}
          localSlot={activeArenaData.localSlot}
          p1Name={activeArenaData.p1Name}
          p2Name={activeArenaData.p2Name}
          scores={activeArenaData.scores}
          stats={activeArenaData.stats}
          rematchVotes={activeArenaData.rematchVotes}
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

      {showCollection && (
        <PenCollectionModal
          profile={profile}
          onSelectPen={(penId: PenId) => {
            soundEngine.playPenClick();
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
          onUpdateProfile={(patch) => persistProfile((prev) => ({ ...prev, ...patch }))}
          onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          onClose={() => setShowSettings(false)}
        />
      )}
    </ErrorBoundary>
  );
}
