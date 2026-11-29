"use client";
import { useEffect, useRef } from "react";
import { useAuth } from "@/features/authentication/useAuth";
import { getBrowserClient } from "@/lib/supabase/client";
import { DEFAULT_SETTINGS, pickSettings, useSettings, type Settings } from "@/stores/settings";

/** Registered users' preferences follow them between devices; guests keep them on this device. */
export function useSettingsSync() {
  const { user } = useAuth();
  const loadedFor = useRef<string | null>(null);
  const registered = user && !user.is_anonymous ? user.id : null;

  useEffect(() => {
    const supabase = getBrowserClient();
    if (!supabase || !registered || loadedFor.current === registered) return;
    loadedFor.current = registered;
    void supabase
      .from("user_settings")
      .select("settings")
      .eq("user_id", registered)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.settings) {
          const remote = data.settings as Partial<Settings>;
          const merged: Partial<Settings> = {};
          for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[])
            if (typeof remote[k] === typeof DEFAULT_SETTINGS[k]) Object.assign(merged, { [k]: remote[k] });
          useSettings.getState().set(merged);
        }
      });
  }, [registered]);

  useEffect(() => {
    const supabase = getBrowserClient();
    if (!supabase || !registered) return;
    let timer: ReturnType<typeof setTimeout>;
    const unsub = useSettings.subscribe((s) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void supabase.from("user_settings").upsert({ user_id: registered, settings: pickSettings(s), updated_at: new Date().toISOString() });
      }, 800);
    });
    return () => {
      clearTimeout(timer);
      unsub();
    };
  }, [registered]);
}
