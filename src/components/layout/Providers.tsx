"use client";
import { MotionConfig } from "motion/react";
import { useEffect, type ReactNode } from "react";
import { Toaster } from "@/components/ui/Toast";
import { Analytics } from "./Analytics";
import { CookieBanner } from "./CookieBanner";
import { useSettingsSync } from "@/features/settings/useSettingsSync";
import { useHydrated } from "@/hooks/useHydrated";
import { useSettings } from "@/stores/settings";

export function Providers({ children }: { children: ReactNode }) {
  const reducedMotion = useSettings((s) => s.reducedMotion);
  // Persisted settings exist only in the browser; use them after hydration to avoid a mismatch.
  const hydrated = useHydrated();
  useEffect(() => {
    document.documentElement.dataset.reducedMotion = reducedMotion === "on" ? "true" : reducedMotion === "off" ? "false" : "system";
  }, [reducedMotion]);
  useSettingsSync();
  const mode = !hydrated || reducedMotion === "system" ? "user" : reducedMotion === "on" ? "always" : "never";
  return (
    <MotionConfig reducedMotion={mode}>
      {children}
      <Toaster />
      <CookieBanner />
      <Analytics />
    </MotionConfig>
  );
}
