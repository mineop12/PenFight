import type { PenSkin } from '../game/types';

interface Props {
  skin: PenSkin;
  className?: string;
  accentColor?: string;
}

export function PenPreviewSvg({ skin, className = 'w-44 h-9', accentColor }: Props) {
  return (
    <svg viewBox="0 0 210 40" className={className} role="img" aria-label={skin.name}>
      <defs>
        <linearGradient id={`barrel-${skin.id}-${skin.barrelColor.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="30%" stopColor={skin.barrelColor} stopOpacity="1" />
          <stop offset="85%" stopColor={skin.barrelSecondary} stopOpacity="1" />
          <stop offset="100%" stopColor="#0F172A" stopOpacity="0.45" />
        </linearGradient>
      </defs>

      {/* Soft cast shadow */}
      <rect x="14" y="25" width="180" height="8" rx="4" fill="rgba(28, 25, 23, 0.16)" />

      {/* Rear Cap / Eraser / Clicker */}
      {skin.style === 'pencil' ? (
        <>
          <rect x="10" y="12" width="16" height="16" rx="4" fill={skin.capColor} stroke="#1F2937" strokeWidth="1.2" />
          <rect x="24" y="11" width="14" height="18" fill="#CBD5E1" stroke="#475569" strokeWidth="1" />
        </>
      ) : (
        <>
          <rect x="10" y="14" width="10" height="12" rx="3" fill={skin.clipColor} stroke="#1F2937" strokeWidth="1" />
          <rect x="18" y="11" width="24" height="18" rx="4" fill={skin.capColor} stroke="#1F2937" strokeWidth="1.2" />
        </>
      )}

      {/* Main Barrel */}
      <rect
        x="38"
        y="11"
        width="132"
        height="18"
        rx="3"
        fill={skin.barrelColor}
        stroke="#1F2937"
        strokeWidth="1.2"
      />
      <rect
        x="38"
        y="11"
        width="132"
        height="18"
        rx="3"
        fill={`url(#barrel-${skin.id}-${skin.barrelColor.replace('#', '')})`}
        opacity="0.72"
      />

      {/* Inner ink tube for translucent ballpoint */}
      {skin.style === 'ballpoint' && (
        <>
          <rect x="48" y="17.5" width="96" height="5" rx="2" fill={skin.barrelSecondary} opacity="0.88" />
          <rect x="144" y="17.5" width="8" height="5" fill="#D97706" />
        </>
      )}

      {/* Player Collar Accent */}
      {accentColor && <rect x="42" y="11.5" width="7" height="17" fill={accentColor} />}

      {/* Grip */}
      <rect x="134" y="11.5" width="35" height="17" fill={skin.gripColor} opacity="0.92" />
      {[140, 146, 152, 158, 164].map((x) => (
        <line key={x} x1={x} y1="12" x2={x} y2="28" stroke="rgba(0,0,0,0.28)" strokeWidth="1.2" />
      ))}

      {/* Tapered Tip or Fountain Nib */}
      {skin.style === 'fountain' ? (
        <>
          <polygon
            points="170,13 184,15 198,20 184,25 170,27"
            fill={skin.tipColor}
            stroke="#78350F"
            strokeWidth="1.2"
          />
          <line x1="181" y1="20" x2="196" y2="20" stroke="#451A03" strokeWidth="1.2" />
          <circle cx="180" cy="20" r="1.8" fill="#451A03" />
        </>
      ) : (
        <>
          <polygon
            points="170,11.5 192,17.5 192,22.5 170,28.5"
            fill={skin.tipColor}
            stroke="#334155"
            strokeWidth="1.1"
          />
          <polygon points="192,18 199,20 192,22" fill="#1E293B" />
        </>
      )}

      {/* Pocket Clip */}
      <rect x="24" y="6.5" width="52" height="5.5" rx="2.75" fill={skin.clipColor} stroke="#1F2937" strokeWidth="1" />

      {/* Specular Reflection */}
      <rect x="44" y="13" width="120" height="3.2" rx="1.6" fill="#FFFFFF" opacity="0.45" />
    </svg>
  );
}
