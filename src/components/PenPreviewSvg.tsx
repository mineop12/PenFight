import { useId } from 'react';
import type { PenSkin } from '../game/types';

interface Props {
  skin: PenSkin;
  className?: string;
  accentColor?: string;
}

export function PenPreviewSvg({ skin, className = 'w-44 h-9', accentColor }: Props) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');

  const isClassicBlue = skin.id === 'classic_blue';
  const isRedClicker = skin.id === 'red_ballpoint';
  const isBlackGel = skin.id === 'black_gel';
  const isPencil = skin.id === 'mechanical_pencil' || skin.style === 'pencil';
  const isFountain = skin.id === 'fountain_pen' || skin.style === 'fountain';
  const isTitanium = skin.id === 'premium_metallic';
  const isVarsityGold = skin.id === 'golden_chalk';
  const isCustom = skin.id === 'custom_colorful' || skin.style === 'custom';

  const barrelGradId = `barrel-${uid}`;
  const chromeGradId = `chrome-${uid}`;
  const goldGradId = `gold-${uid}`;
  const gripGradId = `grip-${uid}`;
  const knurlPatId = `knurl-${uid}`;
  const customClipId = `custom-clip-${uid}`;

  return (
    <svg viewBox="0 0 220 44" className={className} role="img" aria-label={skin.name}>
      <defs>
        {/* Main cylindrical body shading gradient */}
        <linearGradient id={barrelGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity={isBlackGel ? 0.22 : 0.52} />
          <stop offset="22%" stopColor={skin.barrelColor} stopOpacity="1" />
          <stop offset="68%" stopColor={skin.barrelSecondary} stopOpacity="1" />
          <stop offset="100%" stopColor="#090D16" stopOpacity={isClassicBlue ? 0.28 : 0.56} />
        </linearGradient>

        {/* Mirror chrome gradient */}
        <linearGradient id={chromeGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="28%" stopColor="#E2E8F0" />
          <stop offset="52%" stopColor="#94A3B8" />
          <stop offset="78%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>

        {/* Rich 24k gold gradient */}
        <linearGradient id={goldGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FEF9C3" />
          <stop offset="26%" stopColor="#FDE047" />
          <stop offset="56%" stopColor="#D97706" />
          <stop offset="82%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#78350F" />
        </linearGradient>

        {/* Grip shading gradient */}
        <linearGradient id={gripGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="30%" stopColor={skin.gripColor} stopOpacity="1" />
          <stop offset="100%" stopColor="#020617" stopOpacity="0.6" />
        </linearGradient>

        {/* Diamond cross-hatch knurling pattern for pencil, titanium & varsity gold */}
        <pattern id={knurlPatId} width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 3 L3 0 L6 3 L3 6 Z" fill="none" stroke="rgba(15,23,42,0.42)" strokeWidth="0.9" />
          <path d="M0 3 L3 0 L6 3" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.5" />
        </pattern>

        {/* Clip path for custom chevron barrel */}
        <clipPath id={customClipId}>
          <rect x="36" y="13" width="100" height="18" rx="3" />
        </clipPath>
      </defs>

      {/* Soft desk contact shadow */}
      <ellipse cx="110" cy="35.5" rx="92" ry="4.2" fill="rgba(28, 25, 23, 0.17)" />

      {/* =================================================================== */}
      {/* 1. CLASSIC BLUE — Crystal Hex Translucent Barrel + Inner Ink & Spring */}
      {/* =================================================================== */}
      {isClassicBlue && (
        <g>
          {/* Vented hex navy rear cap & air-vent end plug */}
          <rect x="10" y="16" width="6" height="12" rx="2" fill="#0F172A" />
          <rect x="14" y="13.5" width="22" height="17" rx="3" fill={skin.capColor} stroke="#1E3A8A" strokeWidth="1" />
          <line x1="16" y1="18.5" x2="34" y2="18.5" stroke="rgba(255,255,255,0.25)" strokeWidth="1" />

          {/* Crystal translucent 6-sided barrel */}
          <rect x="36" y="13.5" width="102" height="17" rx="1.5" fill="#EFF6FF" fillOpacity="0.88" stroke="#60A5FA" strokeWidth="1.1" />
          {/* Hexagonal longitudinal facet shading */}
          <rect x="36" y="13.5" width="102" height="4.5" fill="#FFFFFF" fillOpacity="0.65" />
          <rect x="36" y="25.5" width="102" height="5" fill="#93C5FD" fillOpacity="0.35" />

          {/* Visible inner cobalt ink tube + brass crimp + nose spring */}
          <rect x="42" y="19.2" width="90" height="5.6" rx="2.2" fill="#1D4ED8" />
          <rect x="44" y="20.1" width="84" height="1.5" rx="0.7" fill="#60A5FA" opacity="0.7" />
          <rect x="131" y="19" width="9" height="6" rx="1" fill="#D97706" stroke="#92400E" strokeWidth="0.7" />
          {/* Coiled metallic spring visible inside clear grip */}
          <path
            d="M142 19 L144 25 L147 19 L150 25 L153 19 L156 25 L159 19 L162 25"
            fill="none"
            stroke="#64748B"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Player identity accent collar */}
          {accentColor && <rect x="38" y="13.5" width="5.5" height="17" fill={accentColor} />}

          {/* Frosted translucent ribbed finger grip */}
          <rect x="138" y="13" width="32" height="18" rx="1.5" fill="#3B82F6" fillOpacity="0.45" stroke="#2563EB" strokeWidth="0.9" />
          {[143, 148, 153, 158, 163, 167].map((x) => (
            <line key={x} x1={x} y1="14" x2={x} y2="30" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" />
          ))}

          {/* Clear/silver tapered nose cone + tungsten ballpoint tip */}
          <polygon points="170,13.5 196,19.3 196,24.7 170,30.5" fill={`url(#${chromeGradId})`} stroke="#475569" strokeWidth="0.9" />
          <polygon points="196,19.8 204,22 196,24.2" fill="#1E293B" />
          <circle cx="204.2" cy="22" r="1.1" fill="#94A3B8" />

          {/* Iconic blue pocket clip */}
          <path d="M22 13.5 L22 9.2 Q22 7.5 25 7.5 L72 7.5 Q75 7.5 75 9.6 L75 11.4 Q75 12.2 72 12.2 L29 12.2 L29 13.5 Z" fill={skin.clipColor} stroke="#1E3A8A" strokeWidth="0.9" />
          <line x1="26" y1="9.2" x2="71" y2="9.2" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
        </g>
      )}

      {/* =================================================================== */}
      {/* 2. RED CLICKER — Glossy Crimson, Stripes, Ink Window & Side Button   */}
      {/* =================================================================== */}
      {isRedClicker && (
        <g>
          {/* Retractable chrome click plunger */}
          <rect x="8" y="16.5" width="12" height="11" rx="3" fill={`url(#${chromeGradId})`} stroke="#475569" strokeWidth="0.9" />
          {/* Crimson tail cap */}
          <rect x="18" y="13.5" width="20" height="17" rx="3" fill={skin.capColor} stroke="#7F1D1D" strokeWidth="1" />
          {/* Iconic side-release chrome thumb button */}
          <rect x="24" y="29.5" width="11" height="4.2" rx="1.8" fill={`url(#${chromeGradId})`} stroke="#475569" strokeWidth="0.8" />

          {/* Glossy crimson barrel with racing pinstripes */}
          <rect x="36" y="13.5" width="102" height="17" rx="2" fill={`url(#${barrelGradId})`} stroke="#7F1D1D" strokeWidth="1" />
          <line x1="40" y1="16.3" x2="134" y2="16.3" stroke="#FEF2F2" strokeWidth="1.2" opacity="0.88" />
          <line x1="40" y1="27.7" x2="134" y2="27.7" stroke="#FEF2F2" strokeWidth="1.1" opacity="0.7" />
          {/* Dark translucent ink-level window slot */}
          <rect x="74" y="19.7" width="42" height="4.6" rx="2.3" fill="#450A0A" stroke="#FCA5A5" strokeWidth="0.6" />
          <rect x="76" y="20.7" width="27" height="2.4" rx="1.2" fill="#EF4444" opacity="0.8" />

          {accentColor && <rect x="40" y="13.5" width="5.5" height="17" fill={accentColor} />}

          {/* Chrome separator collar + ribbed charcoal rubber grip */}
          <rect x="136" y="12.8" width="4.5" height="18.4" fill={`url(#${chromeGradId})`} />
          <rect x="140.5" y="13.2" width="31" height="17.6" rx="1.5" fill={`url(#${gripGradId})`} stroke="#1F2937" strokeWidth="0.9" />
          {[145, 149.5, 154, 158.5, 163, 167.5].map((x) => (
            <line key={x} x1={x} y1="14" x2={x} y2="30" stroke="rgba(255,255,255,0.16)" strokeWidth="1.1" />
          ))}

          {/* Chrome nose cone + red-ink point */}
          <polygon points="171.5,13.5 196,19.3 196,24.7 171.5,30.5" fill={`url(#${chromeGradId})`} stroke="#475569" strokeWidth="0.9" />
          <polygon points="196,19.9 204,22 196,24.1" fill="#991B1B" />

          {/* Tapered arched chrome clip with ball tip */}
          <path d="M22 13.5 L22 9.4 Q22 7.4 25.5 7.4 L75 8.1 Q78 8.3 78 10.2 Q78 12.1 74.5 12.1 L28 11.7 L28 13.5 Z" fill={`url(#${chromeGradId})`} stroke="#475569" strokeWidth="0.85" />
          {/* Specular gloss highlight */}
          <rect x="44" y="14.6" width="88" height="2.2" rx="1.1" fill="#FFFFFF" opacity="0.45" />
        </g>
      )}

      {/* =================================================================== */}
      {/* 3. BLACK GEL — Stealth Matte Onyx, Hourglass Grip & Cutout Clip     */}
      {/* =================================================================== */}
      {isBlackGel && (
        <g>
          {/* Brushed chrome clicker dome */}
          <rect x="9" y="16" width="11" height="12" rx="3.5" fill={`url(#${chromeGradId})`} stroke="#334155" strokeWidth="0.9" />
          {/* Matte onyx tail & sleek body */}
          <rect x="18" y="13.5" width="116" height="17" rx="3" fill={`url(#${barrelGradId})`} stroke="#020617" strokeWidth="1.1" />
          {/* Minimalist brushed silver micro rings */}
          <rect x="34" y="13.5" width="2.5" height="17" fill={`url(#${chromeGradId})`} />
          {accentColor && <rect x="38" y="13.5" width="5.5" height="17" fill={accentColor} />}
          <rect x="131" y="13" width="4" height="18" fill={`url(#${chromeGradId})`} />

          {/* Sculpted hourglass cushioned rubber grip */}
          <path
            d="M135 13.2 Q144 11.8 153 14.3 Q162 11.9 172 13.5 L172 30.5 Q162 32.1 153 29.7 Q144 32.2 135 30.8 Z"
            fill="#1F2937"
            stroke="#020617"
            strokeWidth="1"
          />
          {[141, 146, 151, 156, 161, 166].map((x) => (
            <line key={x} x1={x} y1="15" x2={x} y2="29" stroke="rgba(255,255,255,0.14)" strokeWidth="1.3" strokeLinecap="round" />
          ))}

          {/* Mirror-chrome cone + ultra-fine needle gel tip */}
          <polygon points="172,13.8 193,19.4 193,24.6 172,30.2" fill={`url(#${chromeGradId})`} stroke="#334155" strokeWidth="0.9" />
          <rect x="193" y="20.7" width="8" height="2.6" fill="#CBD5E1" stroke="#475569" strokeWidth="0.6" />
          <polygon points="201,20.9 207,22 201,23.1" fill="#0F172A" />

          {/* Architectural twin-rail cutout chrome clip */}
          <path d="M22 13.5 L22 7.5 L78 7.8 Q81 7.9 81 10 Q81 12 78 12.1 L28 12.1 L28 13.5 Z" fill={`url(#${chromeGradId})`} stroke="#334155" strokeWidth="0.85" />
          <rect x="33" y="9.1" width="38" height="1.6" rx="0.8" fill="#0F172A" />
          {/* Subtle satin highlight */}
          <rect x="46" y="15.2" width="80" height="2" rx="1" fill="#FFFFFF" opacity="0.2" />
        </g>
      )}

      {/* =================================================================== */}
      {/* 4. MECHANICAL PENCIL — Pink Eraser, Ferrule, Hex Yellow & Knurl     */}
      {/* =================================================================== */}
      {isPencil && (
        <g>
          {/* Beveled pink eraser */}
          <rect x="8" y="14.5" width="17" height="15" rx="4" fill="#F472B6" stroke="#9D174D" strokeWidth="1" />
          <rect x="11" y="16" width="11" height="3.2" rx="1.5" fill="#FBCFE8" opacity="0.7" />

          {/* Triple-crimped brushed aluminum ferrule */}
          <rect x="23" y="13.5" width="15" height="17" rx="1" fill={`url(#${chromeGradId})`} stroke="#475569" strokeWidth="1" />
          {[26.5, 30.5, 34.5].map((x) => (
            <line key={x} x1={x} y1="14" x2={x} y2="30" stroke="#64748B" strokeWidth="1.2" />
          ))}

          {/* Hexagonal 3-facet golden drafting barrel */}
          <rect x="38" y="13.8" width="96" height="16.4" fill="#FACC15" stroke="#854D0E" strokeWidth="1" />
          <rect x="38" y="13.8" width="96" height="5" fill="#FEF08A" />
          <rect x="38" y="25.2" width="96" height="5" fill="#CA8A04" />
          {/* Black lead-grade indicator collar (HB) */}
          <rect x="45" y="13.5" width="9" height="17" fill="#0F172A" />
          <line x1="47.5" y1="13.5" x2="47.5" y2="30.5" stroke="#E2E8F0" strokeWidth="0.9" />
          <line x1="51.5" y1="13.5" x2="51.5" y2="30.5" stroke="#E2E8F0" strokeWidth="0.9" />
          {accentColor && <rect x="56" y="13.8" width="5" height="16.4" fill={accentColor} />}

          {/* Diamond-knurled gunmetal drafting grip */}
          <rect x="134" y="13" width="35" height="18" rx="1.2" fill={`url(#${gripGradId})`} stroke="#1E293B" strokeWidth="1" />
          <rect x="134" y="13" width="35" height="18" rx="1.2" fill={`url(#${knurlPatId})`} />

          {/* 3-step telescopic drafting cone + 0.5mm lead pipe + graphite lead */}
          <polygon points="169,13.5 185,17.2 185,26.8 169,30.5" fill={`url(#${chromeGradId})`} stroke="#475569" strokeWidth="0.9" />
          <polygon points="185,17.8 195,20.2 195,23.8 185,26.2" fill={`url(#${chromeGradId})`} stroke="#475569" strokeWidth="0.8" />
          <rect x="195" y="21" width="8.5" height="2" fill="#CBD5E1" stroke="#475569" strokeWidth="0.5" />
          <polygon points="203.5,21.2 209,22 203.5,22.8" fill="#0F172A" />

          {/* Industrial chrome drafting clip */}
          <path d="M29 13.5 L29 8.2 L76 8.2 Q79 8.2 79 10.2 Q79 11.8 75 11.8 L34 11.8 L34 13.5 Z" fill={`url(#${chromeGradId})`} stroke="#475569" strokeWidth="0.85" />
        </g>
      )}

      {/* =================================================================== */}
      {/* 5. VINTAGE FOUNTAIN PEN — Cigar Lacquer, Gold Bands & Calligraphy Nib */}
      {/* =================================================================== */}
      {isFountain && (
        <g>
          {/* Sculpted cigar-profile burgundy piano-lacquer barrel & rounded finial */}
          <path
            d="M14 22 C14 14.2 26 12.6 46 12.6 L134 13.2 L134 30.8 L46 31.4 C26 31.4 14 29.8 14 22 Z"
            fill={`url(#${barrelGradId})`}
            stroke="#450A0A"
            strokeWidth="1.1"
          />
          {/* Gleaming gold finial crown jewel */}
          <ellipse cx="14" cy="22" rx="3.2" ry="5.5" fill={`url(#${goldGradId})`} stroke="#78350F" strokeWidth="0.8" />

          {/* Iconic triple gold cap bands */}
          <rect x="52" y="12.6" width="3.8" height="18.8" fill={`url(#${goldGradId})`} />
          <rect x="57.8" y="12.6" width="2.2" height="18.8" fill={`url(#${goldGradId})`} />
          <rect x="61.8" y="12.6" width="2.2" height="18.8" fill={`url(#${goldGradId})`} />

          {accentColor && <rect x="44" y="12.7" width="5.2" height="18.6" fill={accentColor} />}

          {/* Concave gloss-black lacquer grip section */}
          <path
            d="M134 13.4 Q150 15.8 166 15 L166 29 Q150 28.2 134 30.6 Z"
            fill="#1C1917"
            stroke="#0C0A09"
            strokeWidth="1"
          />
          {/* Gold nib collar band */}
          <rect x="164" y="14.6" width="4" height="14.8" fill={`url(#${goldGradId})`} stroke="#78350F" strokeWidth="0.6" />

          {/* Two-tone flared gold calligraphy nib with slit, breather hole & iridium point */}
          <path
            d="M168 15.5 Q180 12.2 187 15.5 L208 22 L187 28.5 Q180 31.8 168 28.5 Z"
            fill={`url(#${goldGradId})`}
            stroke="#78350F"
            strokeWidth="1"
          />
          {/* Engraved scrollwork accent & silver rhodium iridium tip */}
          <path d="M172 17.8 Q179 16 184 18.2 M172 26.2 Q179 28 184 25.8" fill="none" stroke="#92400E" strokeWidth="0.8" opacity="0.7" />
          <line x1="181" y1="22" x2="205.5" y2="22" stroke="#451A03" strokeWidth="1.1" />
          <circle cx="180.5" cy="22" r="1.85" fill="#451A03" />
          <circle cx="207.2" cy="22" r="1.4" fill="#E2E8F0" stroke="#475569" strokeWidth="0.5" />

          {/* Tapered beveled gold spear/arrow pocket clip */}
          <path d="M23 13.6 L23 8.2 L72 7.5 L81 9.7 L72 11.7 L29 11.4 L29 13.4 Z" fill={`url(#${goldGradId})`} stroke="#78350F" strokeWidth="0.85" />
          <line x1="27" y1="9.6" x2="77" y2="9.6" stroke="#FEF9C3" strokeWidth="0.9" opacity="0.7" />
          {/* Piano-lacquer curved specular reflection */}
          <path d="M36 15.2 L128 15.5" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" opacity="0.46" />
        </g>
      )}

      {/* =================================================================== */}
      {/* 6. TITANIUM EXECUTIVE — Machined Octagonal Brushed Metal & Cutout   */}
      {/* =================================================================== */}
      {isTitanium && (
        <g>
          {/* Knurled dark gunmetal twist-action finial */}
          <rect x="10" y="14" width="19" height="16" rx="2.5" fill="#334155" stroke="#0F172A" strokeWidth="1" />
          {[14, 17, 20, 23, 26].map((x) => (
            <line key={x} x1={x} y1="15" x2={x} y2="29" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
          ))}

          {/* Precision-machined faceted brushed titanium barrel */}
          <rect x="29" y="13" width="105" height="18" rx="1.2" fill={`url(#${chromeGradId})`} stroke="#334155" strokeWidth="1" />
          <line x1="29" y1="17.2" x2="134" y2="17.2" stroke="rgba(255,255,255,0.62)" strokeWidth="1.2" />
          <line x1="29" y1="26.8" x2="134" y2="26.8" stroke="rgba(15,23,42,0.28)" strokeWidth="1.2" />

          {accentColor && <rect x="34" y="13" width="5.5" height="18" fill={accentColor} />}

          {/* Diamond-knurled executive grip with twin recessed mirror rings */}
          <rect x="134" y="12.8" width="37" height="18.4" rx="1.2" fill={`url(#${gripGradId})`} stroke="#1E293B" strokeWidth="1" />
          <rect x="134" y="12.8" width="37" height="18.4" rx="1.2" fill={`url(#${knurlPatId})`} />
          <rect x="143" y="12.8" width="2.6" height="18.4" fill={`url(#${chromeGradId})`} />
          <rect x="160" y="12.8" width="2.6" height="18.4" fill={`url(#${chromeGradId})`} />

          {/* Precision stepped mirror-chrome nose cone */}
          <polygon points="171,13.2 187,17.2 187,26.8 171,30.8" fill={`url(#${chromeGradId})`} stroke="#334155" strokeWidth="0.9" />
          <polygon points="187,17.4 198,20 198,24 187,26.6" fill={`url(#${chromeGradId})`} stroke="#334155" strokeWidth="0.85" />
          <polygon points="198,20.3 206,22 198,23.7" fill="#0F172A" />

          {/* Architectural cutout chrome clip */}
          <path d="M23 13.5 L23 7.4 L82 7.8 Q85 8 85 10 Q85 12 82 12.1 L29 12.1 L29 13.5 Z" fill={`url(#${chromeGradId})`} stroke="#334155" strokeWidth="0.85" />
          <rect x="35" y="9" width="40" height="1.7" rx="0.85" fill="#1E293B" />
        </g>
      )}

      {/* =================================================================== */}
      {/* 7. VARSITY GOLD — Fluted 24k Gold & Emerald Royal Pen + Jewel       */}
      {/* =================================================================== */}
      {isVarsityGold && (
        <g>
          {/* Faceted emerald cabochon jewel at finial tip */}
          <polygon points="8,22 13,16.5 18,22 13,27.5" fill="#10B981" stroke="#064E3B" strokeWidth="0.9" />
          <polygon points="10.5,22 13,18.8 15.5,22 13,25.2" fill="#A7F3D0" opacity="0.65" />

          {/* Crowned emerald & gold tail cap */}
          <rect x="17" y="13.2" width="19" height="17.6" rx="2.5" fill="#065F46" stroke="#78350F" strokeWidth="1" />
          <rect x="20" y="13" width="3" height="18" fill={`url(#${goldGradId})`} />
          <rect x="32" y="13" width="3.5" height="18" fill={`url(#${goldGradId})`} />

          {/* Royal fluted 24k gold & deep emerald barrel */}
          <rect x="35.5" y="13" width="99.5" height="18" rx="1.5" fill={`url(#${goldGradId})`} stroke="#78350F" strokeWidth="1" />
          {/* Longitudinal luxury gold fluting grooves + emerald center inlay */}
          <line x1="38" y1="15.8" x2="132" y2="15.8" stroke="#FEF9C3" strokeWidth="1.3" opacity="0.85" />
          <rect x="44" y="19.3" width="84" height="5.4" rx="2" fill="#065F46" stroke="#B45309" strokeWidth="0.7" />
          <line x1="48" y1="21.4" x2="124" y2="21.4" stroke="#34D399" strokeWidth="1.1" opacity="0.55" />
          <line x1="38" y1="28.2" x2="132" y2="28.2" stroke="#92400E" strokeWidth="1.2" opacity="0.65" />

          {accentColor && <rect x="38" y="13" width="5" height="18" fill={accentColor} />}

          {/* Twin crown-gold center collar */}
          <rect x="133" y="12.4" width="5.5" height="19.2" fill={`url(#${goldGradId})`} stroke="#78350F" strokeWidth="0.8" />

          {/* Diamond-knurled gold grip */}
          <rect x="138.5" y="13" width="32.5" height="18" rx="1.2" fill={`url(#${goldGradId})`} stroke="#78350F" strokeWidth="0.9" />
          <rect x="138.5" y="13" width="32.5" height="18" rx="1.2" fill={`url(#${knurlPatId})`} />

          {/* Stepped 24k gold nose cone */}
          <polygon points="171,13.4 187,17.3 187,26.7 171,30.6" fill={`url(#${goldGradId})`} stroke="#78350F" strokeWidth="0.9" />
          <polygon points="187,17.5 198,20.1 198,23.9 187,26.5" fill={`url(#${goldGradId})`} stroke="#78350F" strokeWidth="0.8" />
          <polygon points="198,20.4 206,22 198,23.6" fill="#451A03" />

          {/* Beveled spear-tip royal gold clip */}
          <path d="M22 13.4 L22 7.8 L74 7.5 L83 9.7 L74 11.8 L28 11.6 L28 13.4 Z" fill={`url(#${goldGradId})`} stroke="#78350F" strokeWidth="0.85" />
        </g>
      )}

      {/* =================================================================== */}
      {/* 8. CUSTOM STUDIO PEN — Dynamic Tri-Tone Diagonal Chevron Graphic    */}
      {/* =================================================================== */}
      {isCustom && (
        <g>
          {/* Color-matched clicker plunger + cap */}
          <rect x="9" y="16" width="11" height="12" rx="3.5" fill={skin.clipColor} stroke="#1E293B" strokeWidth="0.9" />
          <rect x="18" y="13" width="20" height="18" rx="3.5" fill={skin.capColor} stroke="#1E293B" strokeWidth="1" />

          {/* Main dynamic barrel with bold tri-tone diagonal chevron wrap */}
          <rect x="36" y="13" width="100" height="18" rx="2.5" fill={skin.barrelColor} stroke="#1E293B" strokeWidth="1" />
          <g clipPath={`url(#${customClipId})`}>
            {[44, 68, 92, 116].map((x) => (
              <polygon
                key={x}
                points={`${x},12 ${x + 12},12 ${x + 4},32 ${x - 8},32`}
                fill={skin.capColor}
                opacity="0.85"
              />
            ))}
            {[54, 78, 102].map((x) => (
              <polygon
                key={x}
                points={`${x},12 ${x + 6},12 ${x - 2},32 ${x - 8},32`}
                fill={skin.clipColor}
                opacity="0.72"
              />
            ))}
          </g>
          <rect x="36" y="13" width="100" height="18" rx="2.5" fill={`url(#${barrelGradId})`} opacity="0.38" />

          {accentColor && <rect x="39" y="13" width="5.5" height="18" fill={accentColor} />}

          {/* Wavy sculpted hourglass grip */}
          <path
            d="M135 13 Q144 11.8 153 14.1 Q162 11.9 172 13.4 L172 30.6 Q162 32.1 153 29.9 Q144 32.2 135 31 Z"
            fill={`url(#${gripGradId})`}
            stroke="#1E293B"
            strokeWidth="1"
          />
          {[142, 148, 154, 160, 166].map((x) => (
            <path key={x} d={`M${x} 14.5 Q${x + 2} 22 ${x} 29.5`} fill="none" stroke="rgba(255,255,255,0.34)" strokeWidth="1.2" />
          ))}

          {/* Sleek metallic nose cone */}
          <polygon points="172,13.6 196,19.3 196,24.7 172,30.4" fill={`url(#${chromeGradId})`} stroke="#334155" strokeWidth="0.9" />
          <polygon points="196,19.9 204,22 196,24.1" fill="#1E293B" />

          {/* Modern rounded custom pocket clip */}
          <rect x="22" y="7.4" width="56" height="5" rx="2.5" fill={skin.clipColor} stroke="#1E293B" strokeWidth="0.9" />
          <rect x="42" y="14.5" width="90" height="2.4" rx="1.2" fill="#FFFFFF" opacity="0.4" />
        </g>
      )}
    </svg>
  );
}
