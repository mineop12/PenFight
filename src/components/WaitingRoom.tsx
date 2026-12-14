import { useState } from 'react';
import { Check, Copy, Link2, LogOut, Play, Share2, Wifi, WifiOff } from 'lucide-react';
import { PenPreviewSvg } from './PenPreviewSvg';
import { getPenById } from '../game/pens';
import type { PlayerSlot, RoomState } from '../game/types';

interface Props {
  room: RoomState;
  localSlot: PlayerSlot;
  onToggleReady: () => Promise<void>;
  onStartMatch: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  busy: boolean;
}

export function WaitingRoom({
  room,
  localSlot,
  onToggleReady,
  onStartMatch,
  onLeaveRoom,
  busy,
}: Props) {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;
  const isHost = localSlot === 'p1';
  const myProfile = isHost ? room.hostProfile : room.guestProfile;
  const bothPresent = Boolean(room.guestProfile && room.guestId);
  const bothReady = Boolean(room.hostProfile.ready && room.guestProfile?.ready);

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopy = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Fallback if clipboard API restricted
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 1800);
    }
  };

  const handleShareInvite = async () => {
    if (!canNativeShare) {
      await handleCopy(inviteUrl, 'link');
      return;
    }
    try {
      await navigator.share({
        title: 'PEN FIGHT — Join My Desk Match',
        text: `Join my PEN FIGHT room (${room.roomCode}) on mobile or PC!`,
        url: inviteUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const p1Skin = getPenById(room.hostProfile.penId, room.hostProfile.customPenColors);
  const p2Skin = room.guestProfile
    ? getPenById(room.guestProfile.penId, room.guestProfile.customPenColors)
    : null;

  const formatLabel =
    room.format === 'classic'
      ? 'Classic · First to 1'
      : room.format === 'bo3'
      ? 'Knockout · Best of 3'
      : 'Knockout · Best of 5';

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
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="font-hand text-3xl sm:text-4xl font-bold text-[#1e3a8a]">Waiting Room</h1>
            <p className="text-xs font-medium text-[#6b5c4d] mt-0.5">
              {formatLabel} · Cross-play ready (Mobile &amp; PC)
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onLeaveRoom()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#991b1b] bg-[#fee2e2] hover:bg-[#fecaca] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Leave Room</span>
          </button>
        </div>

        {/* 6-Character Room Code Plaque */}
        <div className="p-4 sm:p-5 rounded-xl bg-[#f3ecdc] border border-[#d5c8b0] flex flex-col sm:flex-row items-center justify-between gap-4 mb-6">
          <div>
            <span className="block text-xs font-semibold text-[#6b5c4d]">Private Room Code</span>
            <span
              data-testid="room-code-display"
              className="font-mono-code text-3xl sm:text-4xl font-bold tracking-[0.22em] text-[#1f1a16] select-all"
            >
              {room.roomCode}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => void handleCopy(room.roomCode, 'code')}
              className="flex-1 sm:flex-initial px-3.5 py-2 rounded-lg bg-white hover:bg-[#faf6ee] border border-[#cbbda3] text-xs font-semibold text-[#1f1a16] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copiedType === 'code' ? (
                <Check className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#5a4d41]" aria-hidden="true" />
              )}
              <span>{copiedType === 'code' ? 'Copied' : 'Copy Code'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopy(inviteUrl, 'link')}
              className="flex-1 sm:flex-initial px-3.5 py-2 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copiedType === 'link' ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedType === 'link' ? 'Link Copied' : 'Copy Link'}</span>
            </button>

            {canNativeShare && (
              <button
                type="button"
                onClick={() => void handleShareInvite()}
                className="flex-1 sm:flex-initial px-3.5 py-2 rounded-lg bg-[#15803d] hover:bg-[#166534] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Share</span>
              </button>
            )}
          </div>
        </div>

        {/* Two Player Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          {/* Player 1 (Host) */}
          <div className="p-4 rounded-xl bg-white/85 border border-[#d6cab2]">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-[#1e3a8a]">Player 1 · Host</span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803d]">
                {room.hostProfile.connected ? (
                  <>
                    <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Online</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-[#b91c1c]" aria-hidden="true" />
                    <span className="text-[#b91c1c]">Reconnecting</span>
                  </>
                )}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span
                className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
                style={{ backgroundColor: room.hostProfile.profileColor }}
              />
              <span className="font-bold text-base truncate">{room.hostProfile.displayName}</span>
            </div>

            <div className="my-3">
              <PenPreviewSvg
                skin={p1Skin}
                accentColor={room.hostProfile.profileColor}
                className="w-full h-9"
              />
            </div>

            <div className="text-xs font-semibold text-[#5a4d41]">
              {room.hostProfile.ready ? '✓ Ready to battle' : 'Not ready yet'}
            </div>
          </div>

          {/* Player 2 (Challenger) */}
          <div className="p-4 rounded-xl bg-white/85 border border-[#d6cab2]">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-[#9a3412]">Player 2 · Challenger</span>
              {room.guestProfile ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803d]">
                  {room.guestProfile.connected ? (
                    <>
                      <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Online</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3.5 h-3.5 text-[#b91c1c]" aria-hidden="true" />
                      <span className="text-[#b91c1c]">Reconnecting</span>
                    </>
                  )}
                </span>
              ) : (
                <span className="text-xs text-[#6b5c4d]">Open seat</span>
              )}
            </div>

            {room.guestProfile && p2Skin ? (
              <>
                <div className="flex items-center gap-2">
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
                    style={{ backgroundColor: room.guestProfile.profileColor }}
                  />
                  <span className="font-bold text-base truncate">
                    {room.guestProfile.displayName}
                  </span>
                </div>
                <div className="my-3">
                  <PenPreviewSvg
                    skin={p2Skin}
                    accentColor={room.guestProfile.profileColor}
                    className="w-full h-9"
                  />
                </div>
                <div className="text-xs font-semibold text-[#5a4d41]">
                  {room.guestProfile.ready ? '✓ Ready to battle' : 'Waiting for ready…'}
                </div>
              </>
            ) : (
              <div className="py-6 text-center">
                <p className="text-sm font-semibold text-[#5a4d41]">
                  Waiting for friend to join…
                </p>
                <p className="text-xs text-[#7c6d5c] mt-1">
                  Send them code <strong className="font-mono-code">{room.roomCode}</strong>
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Ready & Start Controls */}
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void onToggleReady()}
            className={`w-full sm:flex-1 py-3 px-5 rounded-xl font-bold text-sm transition-colors cursor-pointer ${
              myProfile?.ready
                ? 'bg-[#ede5d4] hover:bg-[#e1d6c0] text-[#1f1a16] border border-[#cbbda3]'
                : 'bg-[#1d4ed8] hover:bg-[#1e40af] text-white'
            }`}
          >
            {myProfile?.ready ? 'Cancel Ready' : 'Mark Ready'}
          </button>

          {isHost && (
            <button
              type="button"
              disabled={busy || !bothPresent || !bothReady}
              onClick={() => void onStartMatch()}
              className="w-full sm:flex-1 py-3 px-5 rounded-xl bg-[#15803d] hover:bg-[#166534] disabled:opacity-45 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span>{bothPresent && bothReady ? 'Start Desk Match' : 'Waiting for Ready'}</span>
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
