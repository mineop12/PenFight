import { Trophy } from 'lucide-react';
import { getRankProgress, type RankTierDefinition } from '../game/ranks';
import type { RankTier } from '../game/types';

interface EmblemProps {
  tier: RankTier;
  size?: number;
  className?: string;
}

/**
 * Custom vector crest emblems for all 7 competitive ranks:
 * Bronze, Silver, Gold, Platinum, Diamond, Master, Desk Legend.
 */
export function RankEmblemSvg({ tier, size = 36, className = '' }: EmblemProps) {
  const uid = `rk-${tier}-${size}`;

  switch (tier) {
    case 'bronze':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={uid} x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#f59e0b" />
              <stop offset="55%" stopColor="#b45309" />
              <stop offset="100%" stopColor="#78350f" />
            </linearGradient>
          </defs>
          <path d="M24 5L39 11V24C39 33 32.5 39.5 24 43C15.5 39.5 9 33 9 24V11L24 5Z" fill={`url(#${uid})`} stroke="#78350f" strokeWidth="2.2" />
          <path d="M24 10L34 14.2V23.8C34 30.2 29.5 35 24 37.8C18.5 35 14 30.2 14 23.8V14.2L24 10Z" fill="#fef3c7" fillOpacity="0.22" />
          {/* Fountain pen nib silhouette */}
          <path d="M24 14L29 24L24 33L19 24L24 14Z" fill="#fef3c7" stroke="#78350f" strokeWidth="1.4" />
          <circle cx="24" cy="23.5" r="2" fill="#78350f" />
          <path d="M24 25.5V32.5" stroke="#78350f" strokeWidth="1.4" />
        </svg>
      );

    case 'silver':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={uid} x1="8" y1="5" x2="40" y2="43" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#f8fafc" />
              <stop offset="50%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
          </defs>
          <path d="M24 4L40 12L37 31L24 44L11 31L8 12L24 4Z" fill={`url(#${uid})`} stroke="#334155" strokeWidth="2.2" />
          <path d="M16 19L24 14L32 19V25L24 30L16 25V19Z" fill="#f1f5f9" stroke="#334155" strokeWidth="1.5" />
          <path d="M17 29L24 34L31 29" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="24" cy="22" r="2.5" fill="#475569" />
        </svg>
      );

    case 'gold':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={uid} x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="52%" stopColor="#eab308" />
              <stop offset="100%" stopColor="#a16207" />
            </linearGradient>
          </defs>
          <path d="M24 4L40 11L42 25L33 38L24 44L15 38L6 25L8 11L24 4Z" fill={`url(#${uid})`} stroke="#854d0e" strokeWidth="2.2" />
          <path d="M24 11L27.4 18.2L35.2 19.2L29.5 24.7L30.9 32.4L24 28.7L17.1 32.4L18.5 24.7L12.8 19.2L20.6 18.2L24 11Z" fill="#fefce8" stroke="#854d0e" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );

    case 'platinum':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={uid} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#cffafe" />
              <stop offset="48%" stopColor="#22d3ee" />
              <stop offset="100%" stopColor="#0e7490" />
            </linearGradient>
          </defs>
          <polygon points="24,3 42,13 42,35 24,45 6,35 6,13" fill={`url(#${uid})`} stroke="#155e75" strokeWidth="2.2" />
          <polygon points="24,9 36,16 36,32 24,39 12,32 12,16" fill="#ecfeff" fillOpacity="0.4" stroke="#164e63" strokeWidth="1.4" />
          <path d="M24 13L31 24L24 35L17 24L24 13Z" fill="#ffffff" stroke="#0e7490" strokeWidth="1.6" />
          <circle cx="24" cy="24" r="2.6" fill="#0e7490" />
        </svg>
      );

    case 'diamond':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={uid} x1="8" y1="4" x2="40" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#dbeafe" />
              <stop offset="45%" stopColor="#3b82f6" />
              <stop offset="100%" stopColor="#1e3a8a" />
            </linearGradient>
          </defs>
          <polygon points="14,7 34,7 44,19 24,44 4,19" fill={`url(#${uid})`} stroke="#1e3a8a" strokeWidth="2.2" strokeLinejoin="round" />
          <polyline points="4,19 44,19" stroke="#eff6ff" strokeWidth="1.8" />
          <polyline points="14,7 18,19 24,44 30,19 34,7" stroke="#eff6ff" strokeWidth="1.6" strokeLinejoin="round" />
          <polygon points="18,19 24,10 30,19 24,28" fill="#ffffff" fillOpacity="0.6" />
        </svg>
      );

    case 'master':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={uid} x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fda4af" />
              <stop offset="48%" stopColor="#e11d48" />
              <stop offset="100%" stopColor="#881337" />
            </linearGradient>
          </defs>
          {/* Winged Academy Master Crest */}
          <path d="M5 16L14 14L17 22L10 26L5 16Z" fill="#fb7185" stroke="#881337" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M43 16L34 14L31 22L38 26L43 16Z" fill="#fb7185" stroke="#881337" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M24 5L37 12L35 31L24 43L13 31L11 12L24 5Z" fill={`url(#${uid})`} stroke="#881337" strokeWidth="2.2" />
          <path d="M24 12L28 21L33 21L27 26L29 33L24 29L19 33L21 26L15 21L20 21L24 12Z" fill="#fff1f2" stroke="#881337" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      );

    case 'desk_legend':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={uid} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="45%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#064e3b" />
            </linearGradient>
          </defs>
          {/* Crown top */}
          <path d="M13 13L16 6L24 10L32 6L35 13H13Z" fill="#fde047" stroke="#92400e" strokeWidth="1.7" strokeLinejoin="round" />
          {/* Grand Shield */}
          <path d="M24 11L40 16L37 33L24 44L11 33L8 16L24 11Z" fill={`url(#${uid})`} stroke="#064e3b" strokeWidth="2.2" />
          <path d="M24 15L35 18.8L32.8 31L24 39L15.2 31L13 18.8L24 15Z" fill="#ecfdf5" fillOpacity="0.22" stroke="#fde047" strokeWidth="1.4" />
          {/* Crossed Legendary Pens */}
          <path d="M17 20L31 32M31 20L17 32" stroke="#fef08a" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="24" cy="26" r="4" fill="#fde047" stroke="#064e3b" strokeWidth="1.5" />
        </svg>
      );
  }
}

interface RankBadgeProps {
  xp: number;
  showXp?: boolean;
  compact?: boolean;
  className?: string;
}

export function RankBadge({ xp, showXp = false, compact = false, className = '' }: RankBadgeProps) {
  const info = getRankProgress(xp);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border font-bold whitespace-nowrap select-none ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${className}`}
      style={{
        backgroundColor: info.tier.badgeBg,
        borderColor: info.tier.borderColor,
        color: info.tier.textColor,
      }}
      title={`${info.fullLabel} (${info.xp} XP)`}
    >
      <RankEmblemSvg tier={info.tier.id} size={compact ? 18 : 22} className="shrink-0" />
      <span>{info.fullLabel}</span>
      {showXp && (
        <span className="font-mono-code opacity-80 font-semibold tabular-nums">
          · {info.xp} XP
        </span>
      )}
    </span>
  );
}

interface RankProgressCardProps {
  xp: number;
  globalPosition?: number | null;
  rankedWins?: number;
  rankedLosses?: number;
  rankedKnockouts?: number;
  compact?: boolean;
  onOpenLeaderboard?: () => void;
}

export function RankProgressCard({
  xp,
  globalPosition,
  rankedWins = 0,
  rankedLosses = 0,
  rankedKnockouts = 0,
  compact = false,
  onOpenLeaderboard,
}: RankProgressCardProps) {
  const info = getRankProgress(xp);
  const pct = Math.round(info.progressRatio * 100);

  return (
    <div
      className={`rounded-xl border transition-colors ${compact ? 'p-3' : 'p-4'}`}
      style={{
        backgroundColor: info.tier.badgeBg,
        borderColor: info.tier.borderColor,
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <RankEmblemSvg tier={info.tier.id} size={compact ? 36 : 44} className="shrink-0 drop-shadow-xs" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`font-bold leading-tight truncate ${compact ? 'text-sm' : 'text-base'}`}
                style={{ color: info.tier.textColor }}
              >
                {info.fullLabel}
              </span>
              {typeof globalPosition === 'number' && globalPosition > 0 && (
                <span
                  className="font-mono-code text-[11px] font-bold px-1.5 py-0.5 rounded bg-white/80 border tabular-nums"
                  style={{ borderColor: info.tier.borderColor, color: info.tier.textColor }}
                >
                  #{globalPosition} Global
                </span>
              )}
            </div>
            <div className="text-[11px] font-semibold opacity-80 tabular-nums mt-0.5" style={{ color: info.tier.textColor }}>
              {info.xp.toLocaleString()} Rank XP
              {!compact && ` · ${rankedWins}W-${rankedLosses}L · ${rankedKnockouts} KOs`}
            </div>
          </div>
        </div>

        {onOpenLeaderboard && (
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white/90 hover:bg-white border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            style={{ borderColor: info.tier.borderColor, color: info.tier.textColor }}
          >
            <Trophy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Standings</span>
          </button>
        )}
      </div>

      {/* Division XP Progress Bar */}
      <div className="mt-2.5">
        <div className="h-2 w-full rounded-full bg-black/10 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${pct}%`,
              backgroundColor: info.tier.primaryColor,
            }}
          />
        </div>
        <div
          className="mt-1 flex items-center justify-between text-[11px] font-semibold tabular-nums opacity-85"
          style={{ color: info.tier.textColor }}
        >
          <span>
            {info.isMaxDivision
              ? 'Peak Competitive Rank Reached'
              : `${info.xpIntoDivision} / ${info.xpNeededForDivision} XP to next division`}
          </span>
          <span>{pct}%</span>
        </div>
      </div>
    </div>
  );
}

export function getTierAccentStyle(tier: RankTierDefinition) {
  return {
    backgroundColor: tier.badgeBg,
    borderColor: tier.borderColor,
    color: tier.textColor,
  };
}
