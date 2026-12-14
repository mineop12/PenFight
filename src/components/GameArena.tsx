import { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import { Pause, RotateCw, Volume2, VolumeX, WifiOff, X } from 'lucide-react';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../game/rules';
import { PenFightScene, type RoundLoadConfig, type SceneCallbacks } from '../game/PenFightScene';
import { QUICK_EMOJIS, type GameMode, type MatchFormat, type PlayerSlot, type SettingsState } from '../game/types';

export interface ActiveEmojiBubble {
  slot: PlayerSlot;
  emoji: string;
  id: number;
}

interface Props {
  mode: GameMode;
  format: MatchFormat;
  roomCode?: string;
  p1Name: string;
  p2Name: string;
  p1Color: string;
  p2Color: string;
  scores: { p1: number; p2: number };
  roundNumber: number;
  activeTurn: PlayerSlot;
  localSlot: PlayerSlot;
  phase: 'aiming' | 'resolving' | 'round_over' | 'match_over';
  paused: boolean;
  settings: SettingsState;
  roundBanner: string | null;
  opponentDisconnected?: boolean;
  emojiBubble: ActiveEmojiBubble | null;
  initialRoundConfig: RoundLoadConfig;
  sceneRef: React.MutableRefObject<PenFightScene | null>;
  callbacksRef: React.MutableRefObject<SceneCallbacks>;
  onSendEmoji: (emoji: string) => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
}

export function GameArena({
  mode,
  format,
  roomCode,
  p1Name,
  p2Name,
  p1Color,
  p2Color,
  scores,
  roundNumber,
  activeTurn,
  localSlot,
  phase,
  paused,
  settings,
  roundBanner,
  opponentDisconnected = false,
  emojiBubble,
  initialRoundConfig,
  sceneRef,
  callbacksRef,
  onSendEmoji,
  onToggleMute,
  onTogglePause,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gameInstanceRef = useRef<Phaser.Game | null>(null);
  const initialCfgRef = useRef(initialRoundConfig);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [dismissRotateHint, setDismissRotateHint] = useState(false);

  // Mount Phaser 3 + Matter.js ONCE cleanly inside isolated sibling container
  useEffect(() => {
    const parent = containerRef.current;
    if (!parent || gameInstanceRef.current) return;

    const scene = new PenFightScene(
      {
        onLocalFlick: (slot, impulse) => callbacksRef.current.onLocalFlick(slot, impulse),
        onTurnSettled: (res) => callbacksRef.current.onTurnSettled(res),
        onCollisionEffect: (intensity) => callbacksRef.current.onCollisionEffect?.(intensity),
      },
      settingsRef.current
    );

    sceneRef.current = scene;

    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent,
      width: ARENA_WIDTH,
      height: ARENA_HEIGHT,
      backgroundColor: '#24180f',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: ARENA_WIDTH,
        height: ARENA_HEIGHT,
      },
      physics: {
        default: 'matter',
        matter: {
          gravity: { x: 0, y: 0 },
          enableSleeping: false,
          autoUpdate: false,
        },
      },
      input: {
        activePointers: 2,
      },
      scene: [scene],
    });

    gameInstanceRef.current = game;
    scene.loadRound(initialCfgRef.current);

    const handleViewportChange = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setIsPortraitMobile(w < 640 && h > w);
      window.requestAnimationFrame(() => {
        game.scale.refresh();
      });
    };
    handleViewportChange();
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);

    return () => {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('orientationchange', handleViewportChange);
      sceneRef.current = null;
      game.destroy(true);
      gameInstanceRef.current = null;
    };
  }, [callbacksRef, sceneRef]);

  // Sync settings and pause to scene without recreating canvas
  useEffect(() => {
    sceneRef.current?.updateSettings(settings);
  }, [sceneRef, settings]);

  useEffect(() => {
    sceneRef.current?.setPaused(paused);
  }, [sceneRef, paused]);

  const isMyTurn =
    mode === 'local'
      ? true
      : mode === 'practice'
      ? activeTurn === 'p1'
      : activeTurn === localSlot;

  const activePlayerName = activeTurn === 'p1' ? p1Name : p2Name;

  const turnStatusText =
    phase === 'resolving'
      ? 'Pens in motion…'
      : phase === 'round_over'
      ? 'Resetting desk…'
      : mode === 'practice' && activeTurn === 'p2'
      ? 'CPU is aiming…'
      : isMyTurn
      ? mode === 'local'
        ? `${activePlayerName}'s Turn · Drag Pen to Flick`
        : 'Your Turn · Drag Pen to Flick'
      : `${activePlayerName}'s Turn`;

  const formatShort = format === 'classic' ? 'Classic' : format === 'bo3' ? 'Best of 3' : 'Best of 5';

  return (
    <div className="relative w-full h-dvh overflow-hidden bg-[#24180f] select-none touch-none">
      {/* Isolated Phaser 3 Canvas Container */}
      <div
        ref={containerRef}
        data-testid="pen-fight-arena"
        className="w-full h-full touch-none"
      />

      {/* Non-blocking Perimeter HUD Wrapper (Zero backdrop-blur over canvas) */}
      <div className="fixed inset-0 pointer-events-none flex flex-col justify-between safe-hud-pad sm:p-4">
        {/* Top Compact Scoreboard & Utility Bar — Responsive 2-row on narrow portrait phones, 1-row on landscape/PC */}
        <div className="w-full max-w-6xl mx-auto flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="flex items-center justify-between gap-1.5 sm:contents">
            {/* Player 1 Plaque */}
            <div
              className={`relative bg-[#fbf8f1] border-2 rounded-xl px-2.5 sm:px-4 py-1 sm:py-2 shadow-lg flex-1 sm:flex-initial sm:min-w-[170px] sm:order-1 transition-transform ${
                activeTurn === 'p1' && phase === 'aiming'
                  ? 'border-[#f59e0b] scale-[1.02]'
                  : 'border-[#c9bda5]'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full shrink-0 border border-black/20"
                    style={{ backgroundColor: p1Color }}
                  />
                  <span className="text-xs sm:text-sm font-bold text-[#1f1a16] truncate max-w-[82px] sm:max-w-[120px]">
                    {p1Name}
                  </span>
                </div>
                <span
                  data-testid="score-p1"
                  className="font-mono-code text-lg sm:text-2xl font-bold text-[#1e3a8a] tabular-nums"
                >
                  {scores.p1}
                </span>
              </div>
              {emojiBubble && emojiBubble.slot === 'p1' && (
                <div
                  key={emojiBubble.id}
                  className="absolute -bottom-11 left-3 bg-[#fbf8f1] border border-[#c9bda5] rounded-xl px-3 py-1 text-2xl shadow-lg animate-bounce"
                >
                  {emojiBubble.emoji}
                </div>
              )}
            </div>

            {/* Right Group: Player 2 Plaque + Utility Buttons */}
            <div className="flex items-center sm:items-start gap-1.5 sm:gap-2 flex-1 sm:flex-initial justify-end sm:order-3">
              <div
                className={`relative bg-[#fbf8f1] border-2 rounded-xl px-2.5 sm:px-4 py-1 sm:py-2 shadow-lg flex-1 sm:flex-initial sm:min-w-[170px] transition-transform ${
                  activeTurn === 'p2' && phase === 'aiming'
                    ? 'border-[#f59e0b] scale-[1.02]'
                    : 'border-[#c9bda5]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                  <span
                    data-testid="score-p2"
                    className="font-mono-code text-lg sm:text-2xl font-bold text-[#b91c1c] tabular-nums"
                  >
                    {scores.p2}
                  </span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs sm:text-sm font-bold text-[#1f1a16] truncate max-w-[76px] sm:max-w-[120px]">
                      {p2Name}
                    </span>
                    <span
                      className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full shrink-0 border border-black/20"
                      style={{ backgroundColor: p2Color }}
                    />
                  </div>
                </div>
                {emojiBubble && emojiBubble.slot === 'p2' && (
                  <div
                    key={emojiBubble.id}
                    className="absolute -bottom-11 right-3 bg-[#fbf8f1] border border-[#c9bda5] rounded-xl px-3 py-1 text-2xl shadow-lg animate-bounce"
                  >
                    {emojiBubble.emoji}
                  </div>
                )}
              </div>

              {/* Compact Utility Controls */}
              <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={settings.muted ? 'Unmute audio' : 'Mute audio'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleMute();
                  }}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#2c1d12] hover:bg-[#3d291a] border border-[#6e4c2e] text-[#fef9ef] flex items-center justify-center shadow-md cursor-pointer"
                >
                  {settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Pause match"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTogglePause();
                  }}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#2c1d12] hover:bg-[#3d291a] border border-[#6e4c2e] text-[#fef9ef] flex items-center justify-center shadow-md cursor-pointer"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Center Wooden Turn Plaque (Row 2 centered on mobile portrait, center column on landscape/PC) */}
          <div className="mx-auto sm:mx-0 sm:order-2 bg-[#2c1d12] border border-[#6e4c2e] rounded-xl px-3.5 sm:px-5 py-1 sm:py-2 shadow-lg text-center text-[#fef9ef] max-w-full sm:max-w-md">
            <div className="text-[10px] sm:text-[11px] font-medium text-[#e6d2b5] whitespace-nowrap">
              Round {roundNumber} · {formatShort}
              {roomCode ? ` · Room ${roomCode}` : ''}
            </div>
            <div
              data-testid="turn-indicator"
              className="text-xs sm:text-sm font-bold text-[#fef08a] mt-0.5 whitespace-nowrap truncate"
            >
              {turnStatusText}
            </div>
          </div>
        </div>

        {/* Opponent Disconnect Notice */}
        {opponentDisconnected && (
          <div className="mx-auto bg-[#7f1d1d] border border-[#fca5a5] text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-lg inline-flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Opponent connection unstable — waiting for reconnect…</span>
          </div>
        )}

        {/* Knockout Round Ribbon */}
        {roundBanner && (
          <div className="mx-auto bg-[#fbf8f1] border-2 border-[#dc2626] text-[#1f1a16] px-6 py-3 rounded-xl shadow-2xl text-center">
            <span className="font-hand text-3xl sm:text-4xl font-bold text-[#dc2626] block leading-none">
              {roundBanner}
            </span>
          </div>
        )}

        {/* Bottom Compact Emoji Reaction Bar & Optional Mobile Rotate Tip */}
        <div className="flex flex-col gap-2 w-full max-w-6xl mx-auto">
          {isPortraitMobile && !dismissRotateHint && (
            <div className="pointer-events-auto mx-auto bg-[#2c1d12] border border-[#6e4c2e] text-[#f5eadc] rounded-lg px-3 py-1.5 text-[11px] font-medium shadow-md flex items-center gap-2">
              <RotateCw className="w-3.5 h-3.5 text-[#fef08a] shrink-0" aria-hidden="true" />
              <span>Rotate to landscape for a bigger desk</span>
              <button
                type="button"
                aria-label="Dismiss rotate tip"
                onClick={() => setDismissRotateHint(true)}
                className="text-[#d6c2a8] hover:text-white p-0.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="flex items-end justify-between w-full">
            <div className="hidden sm:block text-xs font-medium text-[#f5eadc]/80">
              Pull back from your pen to charge · Hit near tip to spin
            </div>

            <div
              className="pointer-events-auto mx-auto sm:mx-0 flex items-center gap-1 bg-[#2c1d12] border border-[#6e4c2e] rounded-xl px-2 py-1 shadow-lg"
              role="group"
              aria-label="Quick emoji reactions"
            >
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  tabIndex={-1}
                  aria-label={`React with ${emoji}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSendEmoji(emoji);
                  }}
                  className="w-9 h-9 rounded-lg hover:bg-[#422c1b] active:scale-95 text-lg flex items-center justify-center transition-transform cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
