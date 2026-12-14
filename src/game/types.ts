export type GameMode = 'practice' | 'local' | 'online';
export type MatchFormat = 'classic' | 'bo3' | 'bo5';
export type PlayerSlot = 'p1' | 'p2';
export type GameShellState = 'title' | 'lobby' | 'waiting' | 'playing' | 'paused' | 'gameover';
export type RoundPhase = 'aiming' | 'resolving' | 'round_over' | 'match_over';

export type PenId =
  | 'classic_blue'
  | 'red_ballpoint'
  | 'black_gel'
  | 'fountain_pen'
  | 'mechanical_pencil'
  | 'premium_metallic'
  | 'custom_colorful'
  | 'golden_chalk';

export interface CustomPenColors {
  barrel: string;
  cap: string;
  trim: string;
}

export interface PenSkin {
  id: PenId;
  name: string;
  subtitle: string;
  barrelColor: string;
  barrelSecondary: string;
  capColor: string;
  gripColor: string;
  clipColor: string;
  tipColor: string;
  style: 'ballpoint' | 'gel' | 'fountain' | 'pencil' | 'metallic' | 'custom';
  unlockRequirement: {
    type: 'default' | 'wins' | 'knockouts';
    count: number;
    label: string;
  };
}

export interface PenPhysicsState {
  x: number;
  y: number;
  angle: number;
}

export interface FlickImpulse {
  vx: number;
  vy: number;
  spin: number;
  hitX: number;
  hitY: number;
  power: number; // 0..1
}

export interface ShotPayload extends FlickImpulse {
  seq: number;
  by: PlayerSlot;
}

export interface ReactionPayload {
  by: PlayerSlot;
  emoji: string;
  seq: number;
}

export interface MatchStats {
  totalShots: number;
  collisions: number;
  hardestFlick: number; // 0..100 scale
}

export type RankTier =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'master'
  | 'desk_legend';

export type RankDivision = 1 | 2 | 3;

export interface ParticipantProfile {
  uid: string;
  displayName: string;
  profileColor: string;
  penId: PenId;
  customPenColors: CustomPenColors;
  rankXp: number;
  ready: boolean;
  connected: boolean;
  lastSeen: number;
}

export interface RoomState {
  roomCode: string;
  hostId: string;
  guestId: string;
  isRanked: boolean;
  matchNumber: number;
  status: 'waiting' | 'playing' | 'finished';
  format: MatchFormat;
  targetWins: number;
  turn: PlayerSlot;
  turnSeq: number;
  phase: RoundPhase;
  roundNumber: number;
  scores: { p1: number; p2: number };
  hostProfile: ParticipantProfile;
  guestProfile: ParticipantProfile | null;
  penStates: { p1: PenPhysicsState; p2: PenPhysicsState };
  lastShot: ShotPayload | null;
  lastReaction: ReactionPayload | null;
  winner: PlayerSlot | null;
  rematchVotes: { p1: boolean; p2: boolean };
  stats: MatchStats;
}

export interface PlayerProfileData {
  uid: string;
  displayName: string;
  profileColor: string;
  selectedPenId: PenId;
  unlockedPens: PenId[];
  customPenColors: CustomPenColors;
  wins: number;
  losses: number;
  knockouts: number;
  rankXp: number;
  rankedWins: number;
  rankedLosses: number;
  rankedKnockouts: number;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  profileColor: string;
  selectedPenId: PenId;
  rankXp: number;
  rankTier: RankTier;
  rankDivision: RankDivision;
  rankedWins: number;
  rankedLosses: number;
  rankedKnockouts: number;
  lastClaimId: string;
  isPublic: boolean;
}

export interface MatchmakingTicket {
  uid: string;
  displayName: string;
  profileColor: string;
  penId: PenId;
  rankXp: number;
  rankTier: RankTier;
  rankDivision: RankDivision;
  format: MatchFormat;
  status: 'searching' | 'matched';
  matchedRoomCode: string;
  matchedBy: string;
  heartbeatMs: number;
}

export type CameraViewMode = 'angled' | 'overhead' | 'low' | 'isometric' | 'behind';

export interface CameraAngleOption {
  id: CameraViewMode;
  shortLabel: string;
  label: string;
  description: string;
}

export const CAMERA_ANGLE_OPTIONS: readonly CameraAngleOption[] = [
  {
    id: 'angled',
    shortLabel: '3D',
    label: 'Classroom 3D',
    description: 'Balanced classroom desk angle',
  },
  {
    id: 'overhead',
    shortLabel: 'Top',
    label: 'Top-Down',
    description: 'High overhead tactical view',
  },
  {
    id: 'low',
    shortLabel: 'Low',
    label: 'Tabletop Low',
    description: 'Close desk-level perspective',
  },
  {
    id: 'isometric',
    shortLabel: 'Iso',
    label: 'Corner Isometric',
    description: 'Diagonal 3/4 corner view',
  },
  {
    id: 'behind',
    shortLabel: 'Side',
    label: 'Behind Pen',
    description: 'Lengthwise over-the-shoulder aim',
  },
] as const;

export type GraphicsQuality = 'high' | 'balanced' | 'low';

export const GRAPHICS_QUALITY_OPTIONS: ReadonlyArray<{
  id: GraphicsQuality;
  label: string;
  description: string;
}> = [
  {
    id: 'high',
    label: 'High',
    description: 'Full shadows, retina crispness, sunlit dust & full impact FX',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Smooth shadows, tuned resolution & moderate FX',
  },
  {
    id: 'low',
    label: 'Low',
    description: 'Best FPS & battery — lightweight lighting & minimal FX',
  },
] as const;

export interface SettingsState {
  sfxVolume: number; // 0..1
  ambienceVolume: number; // 0..1
  muted: boolean;
  graphicsQuality: GraphicsQuality;
  showAimGuide: boolean;
  dragSensitivity: number; // 0.7..1.4
  cameraAngle: CameraViewMode;
}

export const PROFILE_COLORS = [
  '#2563EB', // Ink Blue
  '#DC2626', // Teacher Red
  '#15803D', // Chalkboard Green
  '#D97706', // Pencil Amber
  '#7C3AED', // Gel Violet
  '#0F766E', // Fountain Teal
] as const;

export const QUICK_EMOJIS = ['🔥', '😂', '😱', '👏', '💪', '🎯'] as const;
