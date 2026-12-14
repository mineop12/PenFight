export function PenFightLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="inline-flex items-center gap-3 select-none">
      <svg
        viewBox="0 0 64 64"
        className={compact ? 'w-10 h-10 shrink-0' : 'w-14 h-14 shrink-0'}
        aria-hidden="true"
      >
        {/* Notebook stamp crest background */}
        <circle cx="32" cy="32" r="29" fill="#FEF9EF" stroke="#1E3A8A" strokeWidth="2.5" strokeDasharray="4 2" />
        <circle cx="32" cy="32" r="24" fill="#EFF6FF" stroke="#DC2626" strokeWidth="1.5" />

        {/* Crossed Blue Ballpoint Pen */}
        <g transform="translate(32 32) rotate(-42)">
          <rect x="-22" y="-4" width="34" height="8" rx="3" fill="#2563EB" stroke="#1E293B" strokeWidth="1.5" />
          <rect x="-25" y="-2.5" width="5" height="5" rx="1.5" fill="#1E3A8A" />
          <polygon points="12,-3.5 23,0 12,3.5" fill="#CBD5E1" stroke="#1E293B" strokeWidth="1.2" />
          <rect x="-15" y="-6.5" width="14" height="2.6" rx="1" fill="#93C5FD" stroke="#1E293B" strokeWidth="0.9" />
        </g>

        {/* Crossed Red Fountain/Ballpoint Pen */}
        <g transform="translate(32 32) rotate(42)">
          <rect x="-22" y="-4" width="34" height="8" rx="3" fill="#DC2626" stroke="#1E293B" strokeWidth="1.5" />
          <rect x="-25" y="-2.5" width="5" height="5" rx="1.5" fill="#991B1B" />
          <polygon points="12,-3.5 23,0 12,3.5" fill="#FBBF24" stroke="#1E293B" strokeWidth="1.2" />
          <rect x="-15" y="-6.5" width="14" height="2.6" rx="1" fill="#FCA5A5" stroke="#1E293B" strokeWidth="0.9" />
        </g>

        {/* Center impact spark */}
        <path
          d="M32 23 L34 29 L40 31 L34 33 L32 39 L30 33 L24 31 L30 29 Z"
          fill="#F59E0B"
          stroke="#1C1917"
          strokeWidth="1.1"
        />
      </svg>

      <div className="leading-none">
        <span
          className={`font-hand font-bold tracking-tight block text-[#1E293B] ${
            compact ? 'text-3xl' : 'text-5xl sm:text-6xl'
          }`}
        >
          PEN <span className="text-[#DC2626]">FIGHT</span>
        </span>
        {!compact && (
          <span className="text-xs font-semibold tracking-wide text-[#6B5B4B] block mt-0.5">
            Classic School Desk Physics Battle
          </span>
        )}
      </div>
    </div>
  );
}
