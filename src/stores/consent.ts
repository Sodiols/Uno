"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Analytics consent. null = not asked yet. Essential storage (session, settings, saved game) needs no consent. */
export const useConsent = create<{ analytics: "granted" | "denied" | null; set: (v: "granted" | "denied") => void }>()(
  persist((set) => ({ analytics: null, set: (analytics) => set({ analytics }) }), { name: "uno.consent.v1", version: 1 }),
);
