import {
  DESK_BOTTOM,
  DESK_HEIGHT,
  DESK_LEFT,
  DESK_RIGHT,
  DESK_TOP,
  DESK_WIDTH,
  MIN_FLICK_SPEED,
  PEN_FRICTION_AIR,
  PEN_MASS,
  PEN_RESTITUTION,
} from './rules';
import type {
  DeskStageId,
  DeskStageSpec,
  FlickImpulse,
  FriendlyMatchConfig,
  KoCallout,
  PenClassId,
  PenClassProfile,
  PenId,
  PenPhysicsState,
  PlayerSlot,
} from './types';

const DESK_CX = DESK_LEFT + DESK_WIDTH * 0.5; // 640
const DESK_CY = DESK_TOP + DESK_HEIGHT * 0.5; // 372

export const RANKED_TURN_SHOT_CLOCK_SECONDS = 20;

export const DEFAULT_FRIENDLY_CONFIG: FriendlyMatchConfig = {
  stageId: 'classic',
  penClassesEnabled: false,
};

/**
 * 4 playable classroom desk stages.
 * Competitive Ranked matches ALWAYS use 'classic' (zero obstacles).
 * Practice, Local 2P, and Private Friendly Rooms can choose any stage.
 */
export const DESK_STAGES: readonly DeskStageSpec[] = [
  {
    id: 'classic',
    shortCode: 'cl',
    name: 'Classic Clean Desk',
    shortName: 'Classic',
    tagline: 'Pure honey-oak tournament desk with zero obstacles',
    obstacles: [],
  },
  {
    id: 'eraser_bumpers',
    shortCode: 'eb',
    name: 'Eraser Bounce',
    shortName: 'Erasers',
    tagline: 'Bouncy pink-blue rubber erasers built for wild bank shots',
    obstacles: [
      {
        id: 'eraser_nw',
        kind: 'eraser',
        x: DESK_CX - 92,
        y: DESK_CY - 122,
        width: 82,
        height: 40,
        angle: -0.34,
        restitution: 1.06,
        label: 'Rubber Eraser',
      },
      {
        id: 'eraser_se',
        kind: 'eraser',
        x: DESK_CX + 92,
        y: DESK_CY + 122,
        width: 82,
        height: 40,
        angle: -0.34,
        restitution: 1.06,
        label: 'Rubber Eraser',
      },
    ],
  },
  {
    id: 'ruler_alley',
    shortCode: 'ra',
    name: 'Ruler Alley',
    shortName: 'Rulers',
    tagline: 'Two 30cm wooden rulers framing high-speed deflection lanes',
    obstacles: [
      {
        id: 'ruler_top',
        kind: 'ruler',
        x: DESK_CX,
        y: DESK_TOP + 104,
        width: 290,
        height: 30,
        angle: 0,
        restitution: 0.84,
        label: 'Wooden Ruler',
      },
      {
        id: 'ruler_bottom',
        kind: 'ruler',
        x: DESK_CX,
        y: DESK_BOTTOM - 104,
        width: 290,
        height: 30,
        angle: 0,
        restitution: 0.84,
        label: 'Wooden Ruler',
      },
    ],
  },
  {
    id: 'pencil_fortress',
    shortCode: 'pf',
    name: 'Study Desk Chaos',
    shortName: 'Fortress',
    tagline: 'Center pencil case barricade + corner rubber bumpers for spin curves',
    obstacles: [
      {
        id: 'case_center',
        kind: 'pencil_case',
        x: DESK_CX,
        y: DESK_CY,
        width: 112,
        height: 146,
        angle: 0.06,
        restitution: 0.68,
        label: 'Pencil Case',
      },
      {
        id: 'eraser_top_right',
        kind: 'eraser',
        x: DESK_RIGHT - 135,
        y: DESK_TOP + 88,
        width: 68,
        height: 36,
        angle: 0.52,
        restitution: 1.04,
        label: 'Corner Eraser',
      },
      {
        id: 'eraser_bottom_left',
        kind: 'eraser',
        x: DESK_LEFT + 135,
        y: DESK_BOTTOM - 88,
        width: 68,
        height: 36,
        angle: 0.52,
        restitution: 1.04,
        label: 'Corner Eraser',
      },
    ],
  },
] as const;

export function getDeskStageById(stageId: DeskStageId | string | null | undefined): DeskStageSpec {
  return DESK_STAGES.find((s) => s.id === stageId) ?? DESK_STAGES[0];
}

export function isValidDeskStageId(value: string | null | undefined): value is DeskStageId {
  return DESK_STAGES.some((s) => s.id === value);
}

/**
 * Encodes Friendly Room config into a compact <= 12-char tag (`cfg:eb:1`) that
 * passes existing Firestore `isValidReaction` bounds cleanly without changing room schema.
 */
export function encodeFriendlyRoomConfig(config: FriendlyMatchConfig): string {
  const stage = getDeskStageById(config.stageId);
  return `cfg:${stage.shortCode}:${config.penClassesEnabled ? '1' : '0'}`;
}

export function isConfigReactionTag(emoji: string | null | undefined): boolean {
  return typeof emoji === 'string' && emoji.startsWith('cfg:');
}

export function decodeFriendlyRoomConfig(tag: string | null | undefined): FriendlyMatchConfig | null {
  if (!isConfigReactionTag(tag) || !tag) return null;
  const parts = tag.split(':');
  if (parts.length !== 3) return null;
  const stage = DESK_STAGES.find((s) => s.shortCode === parts[1]);
  if (!stage) return null;
  return {
    stageId: stage.id,
    penClassesEnabled: parts[2] === '1',
  };
}

/**
 * Optional Friendly Pen Physics Classes.
 * Ranked always uses equal baseline stats; Friendly modes can toggle Pen Classes on.
 */
export const PEN_CLASSES: Record<PenClassId, PenClassProfile> = {
  balanced: {
    id: 'balanced',
    label: 'All-Rounder',
    summary: 'Balanced mass, glide, and spin for steady desk control',
    massMultiplier: 1.0,
    frictionAirMultiplier: 1.0,
    restitutionMultiplier: 1.0,
    speedMultiplier: 1.0,
    spinMultiplier: 1.0,
    bars: { weight: 3, speed: 3, spin: 3 },
  },
  agile: {
    id: 'agile',
    label: 'Speedster',
    summary: 'Light body with quick launch speed and long low-drag glide',
    massMultiplier: 0.84,
    frictionAirMultiplier: 0.9,
    restitutionMultiplier: 0.98,
    speedMultiplier: 1.12,
    spinMultiplier: 1.04,
    bars: { weight: 2, speed: 5, spin: 3 },
  },
  trickster: {
    id: 'trickster',
    label: 'Whip Spinner',
    summary: 'High-torque off-center spin for curving shots around cover',
    massMultiplier: 0.94,
    frictionAirMultiplier: 0.96,
    restitutionMultiplier: 1.02,
    speedMultiplier: 1.04,
    spinMultiplier: 1.35,
    bars: { weight: 3, speed: 4, spin: 5 },
  },
  heavy: {
    id: 'heavy',
    label: 'Heavy Bruiser',
    summary: 'High-mass metal frame that resists knockback and slams hard',
    massMultiplier: 1.26,
    frictionAirMultiplier: 1.06,
    restitutionMultiplier: 1.08,
    speedMultiplier: 0.93,
    spinMultiplier: 0.88,
    bars: { weight: 5, speed: 2, spin: 2 },
  },
};

const PEN_TO_CLASS: Record<PenId, PenClassId> = {
  classic_blue: 'balanced',
  custom_colorful: 'balanced',
  red_ballpoint: 'agile',
  mechanical_pencil: 'agile',
  black_gel: 'trickster',
  fountain_pen: 'trickster',
  premium_metallic: 'heavy',
  golden_chalk: 'heavy',
};

export function getPenClassForPen(penId: PenId): PenClassProfile {
  return PEN_CLASSES[PEN_TO_CLASS[penId] ?? 'balanced'];
}

export interface EffectivePenPhysics {
  classProfile: PenClassProfile;
  mass: number;
  frictionAir: number;
  restitution: number;
  speedMultiplier: number;
  spinMultiplier: number;
}

export function getEffectivePenPhysics(
  penId: PenId,
  penClassesEnabled: boolean
): EffectivePenPhysics {
  const classProfile = getPenClassForPen(penId);
  if (!penClassesEnabled) {
    return {
      classProfile: PEN_CLASSES.balanced,
      mass: PEN_MASS,
      frictionAir: PEN_FRICTION_AIR,
      restitution: PEN_RESTITUTION,
      speedMultiplier: 1.0,
      spinMultiplier: 1.0,
    };
  }
  return {
    classProfile,
    mass: Number((PEN_MASS * classProfile.massMultiplier).toFixed(3)),
    frictionAir: Number((PEN_FRICTION_AIR * classProfile.frictionAirMultiplier).toFixed(4)),
    restitution: Number(Math.min(0.95, PEN_RESTITUTION * classProfile.restitutionMultiplier).toFixed(3)),
    speedMultiplier: classProfile.speedMultiplier,
    spinMultiplier: classProfile.spinMultiplier,
  };
}

/**
 * Generates a gentle, strictly valid auto-nudge flick when a player's Ranked shot clock expires.
 * Nudges slightly toward the desk center so the turn hands over cleanly without cheating or self-KOing.
 */
export function computeTimeoutNudgeImpulse(
  activePen: PenPhysicsState,
  opponentPen?: PenPhysicsState
): FlickImpulse {
  const targetX = opponentPen ? (DESK_CX * 0.7 + opponentPen.x * 0.3) : DESK_CX;
  const targetY = opponentPen ? (DESK_CY * 0.7 + opponentPen.y * 0.3) : DESK_CY;
  const dx = targetX - activePen.x;
  const dy = targetY - activePen.y;
  const dist = Math.hypot(dx, dy);
  const dirX = dist > 1 ? dx / dist : 1;
  const dirY = dist > 1 ? dy / dist : 0;
  const speed = MIN_FLICK_SPEED + 1.1; // Gentle 3.7 px/step nudge

  return {
    vx: Number((dirX * speed).toFixed(4)),
    vy: Number((dirY * speed).toFixed(4)),
    spin: 0.02,
    hitX: 0,
    hitY: 0,
    power: 0.12,
  };
}

/**
 * Computes a punchy style callout banner when a knockout occurs.
 */
export function computeKoCallout(params: {
  knockedOut: 'none' | 'p1' | 'p2' | 'both';
  activeTurn: PlayerSlot;
  roundWinner: PlayerSlot | null;
  winnerName: string;
  collisionsThisTurn: number;
  obstacleHitsThisTurn: number;
  hardestFlickPower: number; // 0..100
  absSpin: number;
  isMatchPoint?: boolean;
}): KoCallout | null {
  const {
    knockedOut,
    activeTurn,
    roundWinner,
    winnerName,
    collisionsThisTurn,
    obstacleHitsThisTurn,
    hardestFlickPower,
    absSpin,
    isMatchPoint = false,
  } = params;

  if (knockedOut === 'none' || !roundWinner) return null;

  const pointTag = isMatchPoint ? `Match Point · ${winnerName}` : `${winnerName} scores!`;

  if (knockedOut === 'both') {
    return {
      headline: 'DOUBLE DROP!',
      subtitle: `Mutual edge fall · ${pointTag}`,
      tone: 'crimson',
    };
  }

  if (knockedOut === activeTurn) {
    return {
      headline: 'OWN GOAL!',
      subtitle: `Overshot the desk · ${pointTag}`,
      tone: 'crimson',
    };
  }

  if (obstacleHitsThisTurn > 0) {
    return {
      headline: 'BANK SHOT KO!',
      subtitle: `Ricochet off classroom gear · ${pointTag}`,
      tone: 'sky',
    };
  }

  if (absSpin >= 0.16 && collisionsThisTurn > 0) {
    return {
      headline: 'WHIP SPIN KO!',
      subtitle: `Curved strike · ${pointTag}`,
      tone: 'emerald',
    };
  }

  if (collisionsThisTurn >= 2) {
    return {
      headline: 'COMBO KNOCKOUT!',
      subtitle: `Multi-hit slam · ${pointTag}`,
      tone: 'gold',
    };
  }

  if (hardestFlickPower >= 82 && collisionsThisTurn > 0) {
    return {
      headline: 'POWER SMASH!',
      subtitle: `Full-force desk launch · ${pointTag}`,
      tone: 'gold',
    };
  }

  return {
    headline: 'CLEAN KNOCKOUT!',
    subtitle: pointTag,
    tone: 'gold',
  };
}
