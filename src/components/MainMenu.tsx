import { Globe, MonitorSmartphone, Bot, Palette, Settings, Trophy } from 'lucide-react';
import { PenFightLogo } from './PenFightLogo';
import { PenPreviewSvg } from './PenPreviewSvg';
import { RankProgressCard } from './RankBadge';
import { getPenById } from '../game/pens';
import type { MatchFormat, PlayerProfileData } from '../game/types';

const TITLE_BG_URL = '/src/assets/images/title_notebook_bg_1797235387915.jpg';

interface Props {
  profile: PlayerProfileData;
  globalRankPosition: number | null;
  selectedFormat: MatchFormat;
  onSelectFormat: (format: MatchFormat) => void;
  onPlayOnline: () => void;
  onPlayLocal: () => void;
  onPlayPractice: () => void;
  onOpenLeaderboard: () => void;
  onOpenCollection: () => void;
  onOpenSettings: () => void;
}

const FORMAT_OPTIONS: Array<{ id: MatchFormat; label: string; detail: string }> = [
  { id: 'classic', label: 'Classic', detail: 'First to 1' },
  { id: 'bo3', label: 'Best of 3', detail: 'First to 2' },
  { id: 'bo5', label: 'Best of 5', detail: 'First to 3' },
];

export function MainMenu({
  profile,
  globalRankPosition,
  selectedFormat,
  onSelectFormat,
  onPlayOnline,
  onPlayLocal,
  onPlayPractice,
  onOpenLeaderboard,
  onOpenCollection,
  onOpenSettings,
}: Props) {
  const equippedPen = getPenById(profile.selectedPenId, profile.customPenColors);

  return (
    <main className="relative min-h-dvh w-full overflow-x-hidden bg-[#2b1d12] flex flex-col justify-between">
      {/* Gouache classroom desk backdrop */}
      <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
        <img
          src={TITLE_BG_URL}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-left opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#1c120a]/35 via-[#1c120a]/55 to-[#1c120a]/82" />
      </div>

      {/* Main Content Grid */}
      <div className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10 flex flex-col lg:flex-row items-center justify-between gap-8">
        {/* Left Calm Classroom Anchor / Profile & Competitive Rank Card */}
        <section className="w-full lg:w-[44%] flex flex-col items-start text-left">
          <div className="bg-[#fbf8f1]/95 border border-[#d8cdb8] rounded-xl px-5 py-4 shadow-xl max-w-md w-full">
            <PenFightLogo />
            <p className="mt-3 text-sm text-[#4a3e33] leading-relaxed">
              Flick your pen across the school desk and knock your rival off the edge. Aim off-center to whip spin shots, or slam straight through for a clean knockout.
            </p>

            {/* Student Identity + Equipped Pen */}
            <div className="mt-4 pt-3 border-t border-[#e5dccb] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="w-3 h-3 rounded-full shrink-0 border border-black/20"
                    style={{ backgroundColor: profile.profileColor }}
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-sm text-[#1f1a16] truncate">
                    {profile.displayName}
                  </span>
                </div>
                <div className="text-xs text-[#6b5c4d] mt-0.5 tabular-nums">
                  {profile.wins} wins · {profile.knockouts} KOs · {profile.unlockedPens.length}/8 pens
                </div>
              </div>
              <PenPreviewSvg skin={equippedPen} accentColor={profile.profileColor} className="w-32 sm:w-36 h-8 shrink-0" />
            </div>

            {/* Competitive Rank Progress Card */}
            <div className="mt-3">
              <RankProgressCard
                xp={profile.rankXp}
                globalPosition={globalRankPosition}
                rankedWins={profile.rankedWins}
                rankedLosses={profile.rankedLosses}
                rankedKnockouts={profile.rankedKnockouts}
                compact
                onOpenLeaderboard={onOpenLeaderboard}
              />
            </div>
          </div>
        </section>

        {/* Right Ruled School Notebook Menu */}
        <section className="w-full lg:w-[50%] max-w-xl">
          <div className="notebook-paper rounded-xl border border-[#d5c8b0] shadow-2xl p-5 sm:p-8 pl-11 sm:pl-14 text-[#1f1a16]">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-3 mb-5">
              <h1 className="font-hand text-3xl sm:text-4xl font-bold text-[#1e3a8a] whitespace-nowrap">
                Choose Your Match
              </h1>
              <span className="text-xs font-medium text-[#6b5c4d] whitespace-nowrap">
                Room 204 · Desk Arena
              </span>
            </div>

            {/* Match Format Segmented Control */}
            <div className="mb-5">
              <span className="block text-xs font-semibold text-[#5a4d41] mb-2">
                Match Format (Classic &amp; Knockout)
              </span>
              <div
                className="grid grid-cols-3 gap-1.5 p-1 bg-[#ede5d4] rounded-lg border border-[#dbd0ba]"
                role="radiogroup"
                aria-label="Match format"
              >
                {FORMAT_OPTIONS.map((opt) => {
                  const active = selectedFormat === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onSelectFormat(opt.id)}
                      className={`py-2 px-2 rounded-md text-center transition-all whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#fbf8f1] text-[#1e3a8a] shadow-sm font-bold border border-[#cbd5e1]'
                          : 'text-[#5a4d41] hover:text-[#1f1a16] font-medium'
                      }`}
                    >
                      <span className="block text-sm leading-tight">{opt.label}</span>
                      <span className="block text-[11px] opacity-75 leading-tight mt-0.5">
                        {opt.detail}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary Play Actions */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={onPlayOnline}
                className="w-full py-3.5 px-5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] active:scale-[0.99] text-white font-bold text-base shadow-md transition-all flex items-center justify-between gap-3 cursor-pointer"
              >
                <span className="flex items-center gap-3 whitespace-nowrap">
                  <Globe className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>Play Online</span>
                </span>
                <span className="text-xs font-medium text-blue-100 whitespace-nowrap">
                  Ranked &amp; Cross-Play
                </span>
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-start="true"
                  onClick={onPlayPractice}
                  className="w-full py-3 px-4 rounded-xl bg-[#15803d] hover:bg-[#166534] active:scale-[0.99] text-white font-semibold text-sm shadow-sm transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Bot className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Practice vs CPU</span>
                </button>

                <button
                  type="button"
                  onClick={onPlayLocal}
                  className="w-full py-3 px-4 rounded-xl bg-[#9a3412] hover:bg-[#7c2d12] active:scale-[0.99] text-white font-semibold text-sm shadow-sm transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <MonitorSmartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Play Locally (2P)</span>
                </button>
              </div>
            </div>

            {/* Secondary Utilities: Leaderboard, Pen Collection & Settings */}
            <div className="mt-5 pt-4 border-t border-[#ded4c1] grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={onOpenLeaderboard}
                className="py-2.5 px-2.5 sm:px-3 rounded-lg bg-[#fef3c7] hover:bg-[#fde68a] border border-[#f59e0b]/70 text-[#78350f] font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-[#b45309] shrink-0" aria-hidden="true" />
                <span>Ranks</span>
              </button>

              <button
                type="button"
                onClick={onOpenCollection}
                className="py-2.5 px-2.5 sm:px-3 rounded-lg bg-[#f3ecdc] hover:bg-[#ebe1cb] border border-[#d6cab2] text-[#1f1a16] font-semibold text-xs sm:text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Palette className="w-4 h-4 text-[#1d4ed8] shrink-0" aria-hidden="true" />
                <span>Pen Case</span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                className="py-2.5 px-2.5 sm:px-3 rounded-lg bg-[#f3ecdc] hover:bg-[#ebe1cb] border border-[#d6cab2] text-[#1f1a16] font-semibold text-xs sm:text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Settings className="w-4 h-4 text-[#5a4d41] shrink-0" aria-hidden="true" />
                <span>Settings</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom flat borderless control hint */}
      <div className="relative z-10 w-full text-center py-3 px-4 text-xs font-medium text-[#f5eadc]/85 select-none">
        Drag Back on Your Pen to Aim · Release to Flick · Knock Opponent Off Desk · Enter Quick Play
      </div>
    </main>
  );
}
