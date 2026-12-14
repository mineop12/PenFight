import { useEffect, useState } from 'react';
import { Check, Volume2, VolumeX, X } from 'lucide-react';
import {
  CAMERA_ANGLE_OPTIONS,
  GRAPHICS_QUALITY_OPTIONS,
  PROFILE_COLORS,
  type PlayerProfileData,
  type SettingsState,
} from '../game/types';

interface Props {
  profile: PlayerProfileData;
  settings: SettingsState;
  onUpdateProfile: (patch: Partial<PlayerProfileData>) => void;
  onUpdateSettings: (patch: Partial<SettingsState>) => void;
  onClose: () => void;
}

export function SettingsModal({
  profile,
  settings,
  onUpdateProfile,
  onUpdateSettings,
  onClose,
}: Props) {
  const [nameDraft, setNameDraft] = useState(profile.displayName);
  const [nameSaved, setNameSaved] = useState(false);

  useEffect(() => {
    setNameDraft(profile.displayName);
  }, [profile.displayName]);

  const trimmedDraft = nameDraft.trim().slice(0, 24);
  const isDirty = trimmedDraft.length >= 1 && trimmedDraft !== profile.displayName;

  const commitName = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!trimmedDraft) {
      setNameDraft(profile.displayName);
      return;
    }
    if (trimmedDraft !== profile.displayName) {
      onUpdateProfile({ displayName: trimmedDraft });
      setNameSaved(true);
      window.setTimeout(() => setNameSaved(false), 2000);
    }
  };
  return (
    <div
      className="fixed inset-0 z-50 bg-[#140d07]/82 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="notebook-paper w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#d6cab2] shadow-2xl p-6 sm:p-8 pl-12 sm:pl-14 text-[#1f1a16]">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 id="settings-title" className="font-hand text-4xl font-bold text-[#1e3a8a]">
              Settings &amp; Profile
            </h2>
            <p className="text-xs text-[#5a4d41]">Customize your name, classroom audio, and flick controls</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="p-2 rounded-lg bg-[#ede5d4] hover:bg-[#e2d6be] text-[#1f1a16] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-6">
          {/* Student Profile */}
          <section className="space-y-3">
            <h3 className="font-bold text-sm text-[#1f1a16]">Student Identity</h3>
            <form onSubmit={commitName}>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="display-name-input" className="block text-xs font-semibold text-[#5a4d41]">
                  Custom Username
                </label>
                <span className="text-[11px] text-[#7c6d5c] tabular-nums">
                  {nameDraft.length}/24
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  id="display-name-input"
                  type="text"
                  maxLength={24}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value.slice(0, 24))}
                  onBlur={() => {
                    if (isDirty) commitName();
                  }}
                  placeholder="Enter a custom username"
                  className="flex-1 min-w-0 px-3.5 py-2 rounded-lg bg-white border border-[#cbbda3] text-sm font-semibold text-[#1f1a16] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                />
                <button
                  type="submit"
                  disabled={!isDirty}
                  className="px-4 py-2 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{nameSaved ? 'Saved' : 'Save'}</span>
                </button>
              </div>
              <p className="text-[11px] text-[#6b5c4d] mt-1">
                Shown in online matches, waiting rooms, and leaderboards instead of your Google name.
              </p>
            </form>

            <div>
              <span className="block text-xs font-semibold text-[#5a4d41] mb-2">Profile Ink Color</span>
              <div className="flex flex-wrap gap-2.5">
                {PROFILE_COLORS.map((color) => {
                  const active = profile.profileColor === color;
                  return (
                    <button
                      key={color}
                      type="button"
                      aria-label={`Select profile color ${color}`}
                      onClick={() => onUpdateProfile({ profileColor: color })}
                      className={`w-8 h-8 rounded-full border-2 transition-transform cursor-pointer ${
                        active ? 'border-[#1f1a16] scale-110 ring-2 ring-offset-2 ring-[#1d4ed8]' : 'border-white shadow-sm'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  );
                })}
              </div>
            </div>
          </section>

          {/* Audio Controls */}
          <section className="pt-4 border-t border-[#ded4c1] space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#1f1a16]">Sound &amp; Classroom Ambience</h3>
              <button
                type="button"
                onClick={() => onUpdateSettings({ muted: !settings.muted })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ede5d4] hover:bg-[#e1d6c0] text-xs font-semibold cursor-pointer"
              >
                {settings.muted ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-[#b91c1c]" aria-hidden="true" />
                    <span>Muted</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
                    <span>Audio On</span>
                  </>
                )}
              </button>
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium text-[#5a4d41] mb-1">
                <label htmlFor="sfx-slider">Sound Effects (Flicks, Clacks, Bells)</label>
                <span className="tabular-nums">{Math.round(settings.sfxVolume * 100)}%</span>
              </div>
              <input
                id="sfx-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.sfxVolume}
                onChange={(e) => onUpdateSettings({ sfxVolume: parseFloat(e.target.value), muted: false })}
                className="w-full accent-[#1d4ed8]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium text-[#5a4d41] mb-1">
                <label htmlFor="ambience-slider">Classroom Ambience</label>
                <span className="tabular-nums">{Math.round(settings.ambienceVolume * 100)}%</span>
              </div>
              <input
                id="ambience-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.ambienceVolume}
                onChange={(e) => onUpdateSettings({ ambienceVolume: parseFloat(e.target.value), muted: false })}
                className="w-full accent-[#1d4ed8]"
              />
            </div>
          </section>

          {/* Graphics & Controls */}
          <section className="pt-4 border-t border-[#ded4c1] space-y-3.5">
            <h3 className="font-bold text-sm text-[#1f1a16]">Graphics &amp; Controls</h3>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
              <div className="min-w-0">
                <span className="block text-xs font-semibold text-[#1f1a16]">Graphics Quality</span>
                <span className="block text-[11px] text-[#6b5c4d]">
                  {GRAPHICS_QUALITY_OPTIONS.find((opt) => opt.id === settings.graphicsQuality)?.description}
                </span>
              </div>
              <div
                role="radiogroup"
                aria-label="Graphics Quality"
                className="inline-flex self-start sm:self-auto shrink-0 gap-1 p-1 bg-[#ede5d4] rounded-lg"
              >
                {GRAPHICS_QUALITY_OPTIONS.map((opt) => {
                  const active = settings.graphicsQuality === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`graphics-quality-${opt.id}`}
                      onClick={() => onUpdateSettings({ graphicsQuality: opt.id })}
                      className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-[#1e3a8a] shadow-sm'
                          : 'text-[#5a4d41] hover:text-[#1f1a16]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <span className="block text-xs font-semibold text-[#1f1a16]">Trajectory Aiming Guide</span>
                <span className="block text-[11px] text-[#6b5c4d]">Show dotted flick preview line while dragging</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.showAimGuide}
                onClick={() => onUpdateSettings({ showAimGuide: !settings.showAimGuide })}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  settings.showAimGuide ? 'bg-[#15803d] text-white' : 'bg-[#ede5d4] text-[#5a4d41]'
                }`}
              >
                {settings.showAimGuide ? 'On' : 'Off'}
              </button>
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium text-[#5a4d41] mb-1">
                <label htmlFor="sensitivity-slider">Flick Drag Sensitivity</label>
                <span className="tabular-nums">{settings.dragSensitivity.toFixed(2)}x</span>
              </div>
              <input
                id="sensitivity-slider"
                type="range"
                min={0.7}
                max={1.4}
                step={0.05}
                value={settings.dragSensitivity}
                onChange={(e) => onUpdateSettings({ dragSensitivity: parseFloat(e.target.value) })}
                className="w-full accent-[#1d4ed8]"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#1f1a16] mb-1">
                3D Camera Angle
              </span>
              <span className="block text-[11px] text-[#6b5c4d] mb-2">
                Choose your default view (you can also switch anytime in-match or press V)
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {CAMERA_ANGLE_OPTIONS.map((opt) => {
                  const active = settings.cameraAngle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ cameraAngle: opt.id })}
                      className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#eff6ff] border-[#1d4ed8] text-[#1e3a8a] shadow-sm'
                          : 'bg-white/80 border-[#d6cab2] text-[#3a3027] hover:bg-[#f5efe2]'
                      }`}
                    >
                      <span className="block text-xs font-bold">{opt.label}</span>
                      <span className="block text-[10px] text-[#6b5c4d] leading-tight mt-0.5">
                        {opt.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        <div className="mt-6 pt-4 border-t border-[#ded4c1] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] text-white font-bold text-sm cursor-pointer"
          >
            Save &amp; Done
          </button>
        </div>
      </div>
    </div>
  );
}
