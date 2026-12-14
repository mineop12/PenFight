import type { CustomPenColors, PenId, PenSkin, PlayerProfileData } from './types';

export const DEFAULT_CUSTOM_COLORS: CustomPenColors = {
  barrel: '#0EA5E9',
  cap: '#F97316',
  trim: '#FACC15',
};

export const CUSTOM_COLOR_SWATCHES = [
  '#0EA5E9',
  '#F97316',
  '#10B981',
  '#E11D48',
  '#8B5CF6',
  '#FACC15',
  '#1E293B',
  '#EC4899',
];

export const PEN_CATALOG: PenSkin[] = [
  {
    id: 'classic_blue',
    name: 'Classic Blue Ballpoint',
    subtitle: 'Transparent school staple with navy cap',
    barrelColor: '#DBEAFE',
    barrelSecondary: '#1D4ED8',
    capColor: '#1E40AF',
    gripColor: '#93C5FD',
    clipColor: '#1E3A8A',
    tipColor: '#94A3B8',
    style: 'ballpoint',
    unlockRequirement: { type: 'default', count: 0, label: 'Starter Pen' },
  },
  {
    id: 'red_ballpoint',
    name: 'Red Ballpoint',
    subtitle: 'Teacher-grade crimson clicker pen',
    barrelColor: '#FEE2E2',
    barrelSecondary: '#DC2626',
    capColor: '#B91C1C',
    gripColor: '#FCA5A5',
    clipColor: '#991B1B',
    tipColor: '#94A3B8',
    style: 'ballpoint',
    unlockRequirement: { type: 'default', count: 0, label: 'Starter Pen' },
  },
  {
    id: 'black_gel',
    name: 'Black Gel Pen',
    subtitle: 'Matte onyx barrel with ribbed rubber grip',
    barrelColor: '#1F2937',
    barrelSecondary: '#111827',
    capColor: '#0F172A',
    gripColor: '#374151',
    clipColor: '#CBD5E1',
    tipColor: '#E2E8F0',
    style: 'gel',
    unlockRequirement: { type: 'default', count: 0, label: 'Starter Pen' },
  },
  {
    id: 'mechanical_pencil',
    name: 'Mechanical Pencil',
    subtitle: '0.5mm drafting lead with pink eraser cap',
    barrelColor: '#F59E0B',
    barrelSecondary: '#D97706',
    capColor: '#F472B6',
    gripColor: '#334155',
    clipColor: '#E2E8F0',
    tipColor: '#94A3B8',
    style: 'pencil',
    unlockRequirement: { type: 'knockouts', count: 1, label: '1 Knockout' },
  },
  {
    id: 'fountain_pen',
    name: 'Fountain Pen',
    subtitle: 'Burgundy lacquer body with gold calligraphy nib',
    barrelColor: '#7F1D1D',
    barrelSecondary: '#450A0A',
    capColor: '#991B1B',
    gripColor: '#1C1917',
    clipColor: '#FBBF24',
    tipColor: '#F59E0B',
    style: 'fountain',
    unlockRequirement: { type: 'wins', count: 1, label: '1 Match Win' },
  },
  {
    id: 'premium_metallic',
    name: 'Premium Metallic',
    subtitle: 'Brushed titanium executive barrel with chrome clip',
    barrelColor: '#94A3B8',
    barrelSecondary: '#475569',
    capColor: '#334155',
    gripColor: '#1E293B',
    clipColor: '#F8FAFC',
    tipColor: '#E2E8F0',
    style: 'metallic',
    unlockRequirement: { type: 'wins', count: 3, label: '3 Match Wins' },
  },
  {
    id: 'custom_colorful',
    name: 'Custom Colourful Pen',
    subtitle: 'Paint your own barrel, cap, and trim combination',
    barrelColor: DEFAULT_CUSTOM_COLORS.barrel,
    barrelSecondary: DEFAULT_CUSTOM_COLORS.cap,
    capColor: DEFAULT_CUSTOM_COLORS.cap,
    gripColor: DEFAULT_CUSTOM_COLORS.trim,
    clipColor: DEFAULT_CUSTOM_COLORS.trim,
    tipColor: '#E2E8F0',
    style: 'custom',
    unlockRequirement: { type: 'knockouts', count: 3, label: '3 Knockouts' },
  },
  {
    id: 'golden_chalk',
    name: 'Varsity Gold Pen',
    subtitle: 'Championship desk-king brass & emerald finish',
    barrelColor: '#D97706',
    barrelSecondary: '#92400E',
    capColor: '#065F46',
    gripColor: '#FDE68A',
    clipColor: '#FEF08A',
    tipColor: '#FBBF24',
    style: 'metallic',
    unlockRequirement: { type: 'wins', count: 5, label: '5 Match Wins' },
  },
];

export function getPenById(penId: PenId, customColors?: CustomPenColors): PenSkin {
  const base = PEN_CATALOG.find((p) => p.id === penId) ?? PEN_CATALOG[0];
  if (base.id === 'custom_colorful' && customColors) {
    return {
      ...base,
      barrelColor: customColors.barrel,
      barrelSecondary: customColors.cap,
      capColor: customColors.cap,
      gripColor: customColors.trim,
      clipColor: customColors.trim,
    };
  }
  return base;
}

export function computeUnlockedPens(profile: Pick<PlayerProfileData, 'wins' | 'knockouts' | 'unlockedPens'>): PenId[] {
  const unlocked = new Set<PenId>(profile.unlockedPens);
  for (const pen of PEN_CATALOG) {
    if (pen.unlockRequirement.type === 'default') {
      unlocked.add(pen.id);
    } else if (pen.unlockRequirement.type === 'wins' && profile.wins >= pen.unlockRequirement.count) {
      unlocked.add(pen.id);
    } else if (pen.unlockRequirement.type === 'knockouts' && profile.knockouts >= pen.unlockRequirement.count) {
      unlocked.add(pen.id);
    }
  }
  return Array.from(unlocked);
}
