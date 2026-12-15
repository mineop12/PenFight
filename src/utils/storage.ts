import { computeUnlockedPens, DEFAULT_CUSTOM_COLORS } from '../game/pens';
import {
  CAMERA_ANGLE_OPTIONS,
  GRAPHICS_QUALITY_OPTIONS,
  PROFILE_COLORS,
  type CameraViewMode,
  type GraphicsQuality,
  type PlayerProfileData,
  type SettingsState,
} from '../game/types';

const PROFILE_KEY = 'penfight_profile_v1';
const SETTINGS_KEY = 'penfight_settings_v1';

export const DEFAULT_SETTINGS: SettingsState = {
  sfxVolume: 0.75,
  ambienceVolume: 0.25,
  muted: false,
  graphicsQuality: 'high',
  showAimGuide: true,
  dragSensitivity: 1.0,
  cameraAngle: 'angled',
};

export function createDefaultProfile(uid = 'local_player', displayName = 'Desk Champ'): PlayerProfileData {
  const base: PlayerProfileData = {
    uid,
    displayName,
    profileColor: PROFILE_COLORS[0],
    selectedPenId: 'classic_blue',
    unlockedPens: ['classic_blue', 'red_ballpoint', 'black_gel'],
    customPenColors: { ...DEFAULT_CUSTOM_COLORS },
    wins: 0,
    losses: 0,
    knockouts: 0,
    rankXp: 0,
    rankedWins: 0,
    rankedLosses: 0,
    rankedKnockouts: 0,
  };
  return {
    ...base,
    unlockedPens: computeUnlockedPens(base),
  };
}

export function loadLocalProfile(): PlayerProfileData {
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfileData>;
    const merged: PlayerProfileData = {
      ...createDefaultProfile(),
      ...parsed,
      customPenColors: {
        ...DEFAULT_CUSTOM_COLORS,
        ...(parsed.customPenColors ?? {}),
      },
    };
    merged.unlockedPens = computeUnlockedPens(merged);
    return merged;
  } catch {
    return createDefaultProfile();
  }
}

export function saveLocalProfile(profile: PlayerProfileData): void {
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore quota errors
  }
}

export function clearLocalProfile(): void {
  try {
    window.localStorage.removeItem(PROFILE_KEY);
  } catch {
    // ignore restricted storage errors
  }
}

export function loadLocalSettings(): SettingsState {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<SettingsState>;
    const validAngles = new Set<CameraViewMode>(CAMERA_ANGLE_OPTIONS.map((o) => o.id));
    const cameraAngle: CameraViewMode =
      parsed.cameraAngle && validAngles.has(parsed.cameraAngle)
        ? parsed.cameraAngle
        : DEFAULT_SETTINGS.cameraAngle;
    const validQualities = new Set<GraphicsQuality>(GRAPHICS_QUALITY_OPTIONS.map((o) => o.id));
    const graphicsQuality: GraphicsQuality =
      parsed.graphicsQuality && validQualities.has(parsed.graphicsQuality)
        ? parsed.graphicsQuality
        : DEFAULT_SETTINGS.graphicsQuality;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      graphicsQuality,
      cameraAngle,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveLocalSettings(settings: SettingsState): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}
