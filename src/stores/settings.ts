"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Device preferences. UI state only: no game state ever lives here. */
export interface Settings {
  masterVolume: number;
  sfxVolume: number;
  muted: boolean;
  reducedMotion: "system" | "on" | "off";
  cardAnimations: boolean;
  autoSort: boolean;
  confirmLeave: boolean;
  confirmWildDrawFour: boolean;
  /** Touch: first tap selects, second tap plays. Pointer devices always play on click. */
  touchSelectToPlay: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  masterVolume: 0.8,
  sfxVolume: 0.8,
  muted: false,
  reducedMotion: "system",
  cardAnimations: true,
  autoSort: true,
  confirmLeave: true,
  confirmWildDrawFour: false,
  touchSelectToPlay: true,
};

interface SettingsStore extends Settings {
  set: (patch: Partial<Settings>) => void;
  reset: () => void;
}

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({ ...DEFAULT_SETTINGS, set: (patch) => set(patch), reset: () => set(DEFAULT_SETTINGS) }),
    { name: "uno.settings.v1", version: 1 },
  ),
);

export const pickSettings = (s: Settings): Settings => {
  const out = {} as Record<string, unknown>;
  for (const k of Object.keys(DEFAULT_SETTINGS)) out[k] = s[k as keyof Settings];
  return out as unknown as Settings;
};
