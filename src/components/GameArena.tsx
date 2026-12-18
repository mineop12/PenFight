import { useEffect, useRef, useState } from 'react';
import { Camera, Check, ChevronDown, Clock, Pause, RotateCw, Volume2, VolumeX, WifiOff, X } from 'lucide-react';
import {
  PenFight3DScene,
  type AimReadoutState,
  type CameraViewMode,
  type RoundLoadConfig,
  type SceneCallbacks,
} from '../game/PenFight3DScene';
import {
  CAMERA_ANGLE_OPTIONS,
  QUICK_EMOJIS,
  type GameMode,
  type KoCallout,
  type MatchFormat,
  type PlayerSlot,
  type SettingsState,
} from '../game/types';

export interface ActiveEmojiBubble {
  slot: PlayerSlot;
  emoji: string;
  id: number;
}

interface Props {
  mode: GameMode;
  format: MatchFormat;
  roomCode?: string;
  stageName?: string;
  penClassesEnabled?: boolean;
  shotClockSeconds?: number | null;
  shotClockNotice?: string | null;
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
  koCallout: KoCallout | null;
  opponentDisconnected?: boolean;
  emojiBubble: ActiveEmojiBubble | null;
  initialRoundConfig: RoundLoadConfig;
  sceneRef: React.MutableRefObject<PenFight3DScene | null>;
  callbacksRef: React.MutableRefObject<SceneCallbacks>;
  onSendEmoji: (emoji: string) => void;
  onChangeCameraAngle: (angle: CameraViewMode) => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
}

export function GameArena({
  mode,
  format,
  roomCode,
  stageName,
  penClassesEnabled = false,
  shotClockSeconds = null,
  shotClockNotice = null,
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
  koCallout,
  opponentDisconnected = false,
  emojiBubble,
  initialRoundConfig,
  sceneRef,
  callbacksRef,
  onSendEmoji,
  onChangeCameraAngle,
  onToggleMute,
  onTogglePause,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cameraMenuRef = useRef<HTMLDivElement | null>(null);
  const initialCfgRef = useRef(initialRoundConfig);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [dismissRotateHint, setDismissRotateHint] = useState(false);
  const [cameraMenuOpen, setCameraMenuOpen] = useState(false);
  const [aimReadout, setAimReadout] = useState<AimReadoutState>({
    visible: false,
    screenX: 0,
    screenY: 0,
    text: '',
    color: '#10b981',
  });

  // Mount full-3D Three.js + deterministic 60Hz Matter.js arena ONCE cleanly
  useEffect(() => {
    const parent = containerRef.current;
    if (!parent || sceneRef.current) return;

    const scene = new PenFight3DScene(
      parent,
      {
        onLocalFlick: (slot, impulse) => callbacksRef.current.onLocalFlick(slot, impulse),
        onTurnSettled: (res) => callbacksRef.current.onTurnSettled(res),
        onCollisionEffect: (intensity) => callbacksRef.current.onCollisionEffect?.(intensity),
        onAimReadout: (readout) => setAimReadout(readout),
      },
      settingsRef.current,
      settingsRef.current.cameraAngle
    );

    sceneRef.current = scene;
    scene.loadRound(initialCfgRef.current);

    const handleViewportChange = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setIsPortraitMobile(w < 640 && h > w);
      window.requestAnimationFrame(() => {
        scene.resize();
      });
    };
    handleViewportChange();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => scene.resize()) : null;
    ro?.observe(parent);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('orientationchange', handleViewportChange);
      sceneRef.current = null;
      scene.dispose();
    };
  }, [callbacksRef, sceneRef]);

  // Keyboard shortcut 'V' to cycle through all 5 3D camera angles
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key.toLowerCase() === 'v') {
        e.preventDefault();
        const curIdx = CAMERA_ANGLE_OPTIONS.findIndex((o) => o.id === settingsRef.current.cameraAngle);
        const nextOpt = CAMERA_ANGLE_OPTIONS[(curIdx + 1) % CAMERA_ANGLE_OPTIONS.length];
        onChangeCameraAngle(nextOpt.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onChangeCameraAngle]);

  // Close camera angle popover on outside tap/click
  useEffect(() => {
    if (!cameraMenuOpen) return;
    const onOutside = (e: PointerEvent) => {
      if (cameraMenuRef.current && !cameraMenuRef.current.contains(e.target as Node)) {
        setCameraMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onOutside);
    return () => window.removeEventListener('pointerdown', onOutside);
  }, [cameraMenuOpen]);

  // Sync settings, camera angle, and pause to 3D scene without recreating WebGL context
  useEffect(() => {
    sceneRef.current?.updateSettings(settings);
    sceneRef.current?.setCameraView(settings.cameraAngle);
  }, [sceneRef, settings]);

  useEffect(() => {
    sceneRef.current?.setPaused(paused);
  }, [sceneRef, paused]);

  const activeCameraOption =
    CAMERA_ANGLE_OPTIONS.find((o) => o.id === settings.cameraAngle) ?? CAMERA_ANGLE_OPTIONS[0];

  const handleSelectCamera = (angle: CameraViewMode) => {
    onChangeCameraAngle(angle);
    setCameraMenuOpen(false);
  };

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

  const formatShort = format === 'bo6' ? 'Best of 6' : 'Best of 6';

  return (
    <div className="relative w-full h-dvh overflow-hidden bg-[#281a10] select-none touch-none">
      {/* Isolated Full-3D Three.js WebGL Canvas Container */}
      <div
        ref={containerRef}
        data-testid="pen-fight-arena"
        className="w-full h-full touch-none"
      />

      {/* Screen-Projected 3D Flick Power & Spin Badge */}
      {aimReadout.visible && (
        <div
          data-testid="aim-power-badge"
          className="fixed z-20 pointer-events-none px-2.5 py-0.5 rounded-lg bg-[#1c140e]/95 border border-[#6e4c2e] font-mono-code text-xs sm:text-sm font-bold shadow-lg whitespace-nowrap"
          style={{
            left: `${aimReadout.screenX}px`,
            top: `${aimReadout.screenY}px`,
            transform: 'translate(-50%, -50%)',
            color: aimReadout.color,
          }}
        >
          {aimReadout.text}
        </div>
      )}

      {/* Non-blocking Perimeter HUD Wrapper (Zero backdrop-blur over WebGL canvas) */}
      <div className="fixed inset-0 pointer-events-none flex flex-col justify-between safe-hud-pad sm:p-4">
        {/* Top Compact Scoreboard & Utility Bar — Responsive 2-row on narrow portrait phones, 1-row on landscape/PC */}
        <div className="w-full max-w-6xl mx-auto flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="flex items-center justify-between gap-1 sm:contents">
            {/* Player 1 Plaque */}
            <div
              className={`relative bg-[#fbf8f1] border-2 rounded-xl px-2 sm:px-4 py-1 sm:py-2 shadow-lg flex-1 sm:flex-initial min-w-0 sm:min-w-[170px] sm:order-1 transition-transform ${
                activeTurn === 'p1' && phase === 'aiming'
                  ? 'border-[#f59e0b] scale-[1.02]'
                  : 'border-[#c9bda5]'
              }`}
            >
              <div className="flex items-center justify-between gap-1 sm:gap-2 min-w-0">
                <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full shrink-0 border border-black/20"
                    style={{ backgroundColor: p1Color }}
                  />
                  <span className="text-[11px] sm:text-sm font-bold text-[#1f1a16] truncate max-w-[60px] sm:max-w-[120px]">
                    {p1Name}
                  </span>
                </div>
                <span
                  data-testid="score-p1"
                  className="font-mono-code text-base sm:text-2xl font-bold text-[#1e3a8a] tabular-nums shrink-0"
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
            <div className="flex items-center sm:items-start gap-1 sm:gap-2 flex-[2.15] sm:flex-initial justify-end sm:order-3 min-w-0">
              <div
                className={`relative bg-[#fbf8f1] border-2 rounded-xl px-2 sm:px-4 py-1 sm:py-2 shadow-lg flex-1 sm:flex-initial min-w-0 sm:min-w-[170px] transition-transform ${
                  activeTurn === 'p2' && phase === 'aiming'
                    ? 'border-[#f59e0b] scale-[1.02]'
                    : 'border-[#c9bda5]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 sm:gap-2 min-w-0">
                  <span
                    data-testid="score-p2"
                    className="font-mono-code text-base sm:text-2xl font-bold text-[#b91c1c] tabular-nums shrink-0"
                  >
                    {scores.p2}
                  </span>
                  <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                    <span className="text-[11px] sm:text-sm font-bold text-[#1f1a16] truncate max-w-[54px] sm:max-w-[120px]">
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
                {/* Camera Angle Selector Popover */}
                <div ref={cameraMenuRef} className="relative">
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="camera-view-toggle"
                    aria-haspopup="menu"
                    aria-expanded={cameraMenuOpen}
                    aria-label={`Camera angle: ${activeCameraOption.label}`}
                    title="Change camera angle (V to cycle)"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setCameraMenuOpen((open) => !open);
                    }}
                    className={`h-8 sm:h-10 px-1.5 sm:px-2.5 rounded-xl border text-[#fef9ef] flex items-center justify-center gap-1 shadow-md cursor-pointer text-[11px] font-bold tracking-wide transition-colors ${
                      cameraMenuOpen
                        ? 'bg-[#3d291a] border-[#f59e0b]'
                        : 'bg-[#2c1d12] hover:bg-[#3d291a] border-[#6e4c2e]'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5 text-[#fef08a] shrink-0" />
                    <span>{activeCameraOption.shortLabel}</span>
                    <ChevronDown
                      className={`w-3 h-3 text-[#e6d2b5] transition-transform ${
                        cameraMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {cameraMenuOpen && (
                    <div
                      role="menu"
                      data-testid="camera-angle-menu"
                      aria-label="Choose 3D camera angle"
                      className="absolute right-0 mt-2 w-56 rounded-xl bg-[#24170e] border border-[#6e4c2e] shadow-2xl p-1.5 z-40 text-left"
                    >
                      <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-[#4a3220] mb-1">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#e6d2b5]">
                          Camera Angle
                        </span>
                        <span className="hidden sm:inline text-[10px] text-[#c7ad8a]">Key: V</span>
                      </div>
                      <div className="flex flex-col gap-0.5">
                        {CAMERA_ANGLE_OPTIONS.map((opt) => {
                          const selected = opt.id === settings.cameraAngle;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={selected}
                              data-testid={`camera-option-${opt.id}`}
                              onClick={() => handleSelectCamera(opt.id)}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-[#422b19] text-[#fef08a]'
                                  : 'text-[#fef9ef] hover:bg-[#342215]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold leading-tight">{opt.label}</div>
                                <div className="text-[10px] text-[#d6be9e] leading-tight mt-0.5 truncate">
                                  {opt.description}
                                </div>
                              </div>
                              {selected && <Check className="w-4 h-4 text-[#fef08a] shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={settings.muted ? 'Unmute audio' : 'Mute audio'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleMute();
                  }}
                  className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#2c1d12] hover:bg-[#3d291a] border border-[#6e4c2e] text-[#fef9ef] flex items-center justify-center shadow-md cursor-pointer"
                >
                  {settings.muted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Pause match"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTogglePause();
                  }}
                  className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#2c1d12] hover:bg-[#3d291a] border border-[#6e4c2e] text-[#fef9ef] flex items-center justify-center shadow-md cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Center Wooden Turn Plaque (Row 2 centered on mobile portrait, center column on landscape/PC) */}
          <div className="mx-auto sm:mx-0 sm:order-2 bg-[#2c1d12] border border-[#6e4c2e] rounded-xl px-3.5 sm:px-5 py-1 sm:py-2 shadow-lg text-center text-[#fef9ef] max-w-full sm:max-w-md">
            <div className="text-[10px] sm:text-[11px] font-medium text-[#e6d2b5] whitespace-nowrap truncate">
              Round {roundNumber} · {formatShort}
              {stageName && stageName !== 'Classic Clean Desk' ? ` · ${stageName}` : ''}
              {penClassesEnabled ? ' · Classes' : ''}
              {roomCode ? ` · Room ${roomCode}` : ''}
            </div>
            <div className="mt-0.5 flex items-center justify-center gap-2">
              <div
                data-testid="turn-indicator"
                className="text-xs sm:text-sm font-bold text-[#fef08a] whitespace-nowrap truncate"
              >
                {turnStatusText}
              </div>
              {shotClockSeconds !== null && phase === 'aiming' && (
                <span
                  data-testid="ranked-shot-clock"
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-mono-code text-[11px] sm:text-xs font-bold tabular-nums shrink-0 border ${
                    shotClockSeconds <= 5
                      ? 'bg-[#7f1d1d] border-[#f87171] text-[#fee2e2] animate-pulse'
                      : shotClockSeconds <= 9
                      ? 'bg-[#78350f] border-[#fbbf24] text-[#fef3c7]'
                      : 'bg-[#3d291a] border-[#8c6239] text-[#fef08a]'
                  }`}
                >
                  <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{shotClockSeconds}s</span>
                </span>
              )}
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

        {/* Ranked Shot Clock Auto-Nudge Toast */}
        {shotClockNotice && !koCallout && (
          <div
            data-testid="shot-clock-notice"
            className="mx-auto bg-[#7c2d12] border border-[#fdba74] text-[#fff7ed] px-4 py-1.5 rounded-xl text-xs font-bold shadow-lg"
          >
            {shotClockNotice}
          </div>
        )}

        {/* Knockout Style Callout Banner */}
        {koCallout && (
          <div
            data-testid="ko-callout-banner"
            className={`mx-auto bg-[#fbf8f1] border-2 px-6 py-3 rounded-xl shadow-2xl text-center ${
              koCallout.tone === 'crimson'
                ? 'border-[#dc2626]'
                : koCallout.tone === 'sky'
                ? 'border-[#0284c7]'
                : koCallout.tone === 'emerald'
                ? 'border-[#059669]'
                : 'border-[#d97706]'
            }`}
          >
            <span
              className={`font-hand text-3xl sm:text-5xl font-bold block leading-none tracking-wide ${
                koCallout.tone === 'crimson'
                  ? 'text-[#dc2626]'
                  : koCallout.tone === 'sky'
                  ? 'text-[#0369a1]'
                  : koCallout.tone === 'emerald'
                  ? 'text-[#047857]'
                  : 'text-[#b45309]'
              }`}
            >
              {koCallout.headline}
            </span>
            <span className="block text-xs sm:text-sm font-bold text-[#4a3e33] mt-1">
              {koCallout.subtitle}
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
              Pull back from your pen to charge · Hit near tip to spin · V to switch camera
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
