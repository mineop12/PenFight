import { computeUnlockedPens, DEFAULT_CUSTOM_COLORS } from '../game/pens';
import { PROFILE_COLORS, type PlayerProfileData, type SettingsState } from '../game/types';

const PROFILE_KEY = 'penfight_profile_v1';
const SETTINGS_KEY = 'penfight_settings_v1';

export const DEFAULT_SETTINGS: SettingsState = {
  sfxVolume: 0.75,
  ambienceVolume: 0.25,
  muted: false,
  graphicsQuality: 'high',
  showAimGuide: true,
  dragSensitivity: 1.0,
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

export function loadLocalSettings(): SettingsState {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<SettingsState>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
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
