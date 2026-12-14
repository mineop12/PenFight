import { useState } from 'react';
import { ArrowLeft, KeyRound, LogIn, Plus, ShieldCheck, HelpCircle } from 'lucide-react';
import type { User } from 'firebase/auth';
import { isFirebaseConfigured } from '../firebase/config';
import { getActiveTransportName } from '../multiplayer/roomService';
import type { MatchFormat, PlayerProfileData } from '../game/types';

interface Props {
  user: User | null;
  authLoading: boolean;
  profile: PlayerProfileData;
  selectedFormat: MatchFormat;
  initialRoomCode?: string;
  onSelectFormat: (format: MatchFormat) => void;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onCreateRoom: () => Promise<void>;
  onJoinRoom: (code: string) => Promise<void>;
  onBack: () => void;
  errorMessage: string | null;
  busy: boolean;
}

export function OnlineLobby({
  user,
  authLoading,
  profile,
  selectedFormat,
  initialRoomCode = '',
  onSelectFormat,
  onSignInGoogle,
  onSignOut,
  onCreateRoom,
  onJoinRoom,
  onBack,
  errorMessage,
  busy,
}: Props) {
  const [joinCode, setJoinCode] = useState(initialRoomCode.toUpperCase().slice(0, 6));
  const [showSetupInfo, setShowSetupInfo] = useState(false);
  const transportName = getActiveTransportName();

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim() || busy) return;
    await onJoinRoom(joinCode.trim().toUpperCase());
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
        <div className="flex items-center justify-between gap-4 mb-5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5a4d41] hover:text-[#1f1a16] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Main Menu</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSetupInfo((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1d4ed8] hover:underline cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showSetupInfo ? 'Hide Firebase Info' : 'Firebase Config & Rules'}</span>
          </button>
        </div>

        <h1 className="font-hand text-3xl sm:text-4xl font-bold text-[#1e3a8a]">Online Multiplayer Lobby</h1>
        <p className="text-sm text-[#5a4d41] mt-1">
          Create a private 6-character room or join a friend across Mobile &amp; PC. Sync powered by{' '}
          <strong className="font-semibold text-[#1f1a16]">{transportName}</strong>.
        </p>

        {/* Missing Firebase Configuration Guard (never fakes multiplayer) */}
        {!isFirebaseConfigured && (
          <div className="mt-5 p-4 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-sm">
            <p className="font-bold">Firebase configuration is missing.</p>
            <p className="mt-1">
              Online multiplayer requires a valid Firebase project in{' '}
              <code className="font-mono-code">firebase-applet-config.json</code>. See{' '}
              <code className="font-mono-code">FIREBASE_SETUP.md</code> for setup steps and security rules.
            </p>
          </div>
        )}

        {/* Collapsible Firebase Setup & Rules Guide */}
        {showSetupInfo && (
          <div className="mt-4 p-4 rounded-lg bg-[#f3ecdc] border border-[#d6cab2] text-xs text-[#3f3429] space-y-2">
            <div className="flex items-center gap-1.5 font-bold text-[#1f1a16]">
              <ShieldCheck className="w-4 h-4 text-[#15803d]" aria-hidden="true" />
              <span>Real-Time Cloud Multiplayer &amp; Anti-Cheat Rules</span>
            </div>
            <p>
              Turn ownership, 6-character room codes, 2-player limits, and bounded shot velocities are
              enforced directly in <code className="font-mono-code">firestore.rules</code> and{' '}
              <code className="font-mono-code">database.rules.json</code>.
            </p>
            <p>
              <strong>Realtime Database:</strong> To switch transport from Firestore real-time sync to
              RTDB, enable Realtime Database in Firebase Console and set{' '}
              <code className="font-mono-code">VITE_FIREBASE_DATABASE_URL</code> in <code className="font-mono-code">.env</code>.
            </p>
          </div>
        )}

        {/* Auth Gate */}
        {isFirebaseConfigured && (
          <div className="mt-6">
            {authLoading ? (
              <div className="py-6 text-sm text-[#5a4d41]">Checking player session…</div>
            ) : !user ? (
              <div className="p-5 rounded-xl bg-[#f5efe2] border border-[#d9ceb8]">
                <h2 className="font-bold text-base text-[#1f1a16]">Sign in to Enter Online Rooms</h2>
                <p className="text-xs text-[#5a4d41] mt-1 mb-4">
                  Each player receives a verified Firebase session ID so moves and turns are strictly protected against spoofing.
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
            ) : (
              <div className="space-y-6">
                {/* Signed-in Identity Summary */}
                <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 px-4 rounded-lg bg-[#f3ecdc] border border-[#d8cdb8] text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: profile.profileColor }}
                    />
                    <span className="font-semibold truncate">{profile.displayName}</span>
                    <span className="text-xs text-[#6b5c4d]">
                      · {user.email || 'Signed In'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onSignOut()}
                    className="text-xs font-semibold text-[#b91c1c] hover:underline cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>

                {/* Create Private Room */}
                <div className="pt-2">
                  <h2 className="font-bold text-base text-[#1f1a16] mb-2">Create a Private Room</h2>
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    {(['classic', 'bo3', 'bo5'] as MatchFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => onSelectFormat(fmt)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          selectedFormat === fmt
                            ? 'bg-[#1e3a8a] text-white'
                            : 'bg-[#ede5d4] text-[#4a3e33] hover:bg-[#e2d7c2]'
                        }`}
                      >
                        {fmt === 'classic' ? 'Classic (1 pt)' : fmt === 'bo3' ? 'Best of 3' : 'Best of 5'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onCreateRoom()}
                    className="w-full py-3 px-5 rounded-xl bg-[#15803d] hover:bg-[#166534] disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>{busy ? 'Creating Room…' : 'Create Private Room'}</span>
                  </button>
                </div>

                {/* Join Room Form */}
                <form onSubmit={(e) => void handleJoinSubmit(e)} className="pt-4 border-t border-[#ded4c1]">
                  <label htmlFor="room-code-input" className="block font-bold text-base text-[#1f1a16] mb-2">
                    Join with 6-Character Code
                  </label>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <KeyRound
                        className="w-4 h-4 text-[#7c6d5c] absolute left-3.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        id="room-code-input"
                        type="text"
                        value={joinCode}
                        onChange={(e) =>
                          setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 6))
                        }
                        placeholder="e.g. K7M4P9"
                        maxLength={6}
                        autoComplete="off"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-[#cbbda3] font-mono-code text-lg tracking-[0.22em] uppercase text-[#1f1a16] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy || joinCode.length !== 6}
                      className="px-6 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] disabled:opacity-45 text-white font-bold text-sm transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {busy ? 'Joining…' : 'Join Room'}
                    </button>
                  </div>
                </form>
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
