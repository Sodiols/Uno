"use client";
import type { User } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { create } from "zustand";
import { getBrowserClient } from "@/lib/supabase/client";

export interface Profile {
  id: string;
  display_name: string;
  avatar: string;
  is_guest: boolean;
  created_at: string;
}

interface AuthState {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
}
const useAuthStore = create<AuthState>(() => ({ user: null, profile: null, loading: true }));

let started = false;
async function loadProfile(user: User | null) {
  const supabase = getBrowserClient();
  if (!supabase || !user) return useAuthStore.setState({ user, profile: null, loading: false });
  const { data } = await supabase.from("profiles").select("id, display_name, avatar, is_guest, created_at").eq("id", user.id).maybeSingle();
  useAuthStore.setState({ user, profile: (data as Profile) ?? null, loading: false });
}

function start() {
  if (started) return;
  started = true;
  const supabase = getBrowserClient();
  if (!supabase) return useAuthStore.setState({ loading: false });
  supabase.auth.onAuthStateChange((_event, session) => {
    // Defer: Supabase warns against awaiting other client calls inside this callback.
    setTimeout(() => void loadProfile(session?.user ?? null), 0);
  });
}

export async function refreshProfile() {
  const supabase = getBrowserClient();
  const { data } = (await supabase?.auth.getUser()) ?? { data: { user: null } };
  await loadProfile(data.user);
}

/** Session, profile, and a way to become a guest without leaving the page. */
export function useAuth() {
  useEffect(start, []);
  const state = useAuthStore();
  const [busy, setBusy] = useState(false);

  /** Ensures a real Supabase identity, creating an anonymous guest if needed. */
  const ensureSession = useCallback(async (profile?: { displayName: string; avatar: string }) => {
    const supabase = getBrowserClient();
    if (!supabase) throw new Error("Online play is not configured.");
    setBusy(true);
    try {
      let { data } = await supabase.auth.getUser();
      if (!data.user) {
        const res = await supabase.auth.signInAnonymously();
        if (res.error) throw new Error(res.error.message);
        data = { user: res.data.user! };
      }
      if (profile) {
        const { error } = await supabase.from("profiles").update({ display_name: profile.displayName, avatar: profile.avatar }).eq("id", data.user!.id);
        if (error) throw new Error("Could not save your name.");
      }
      await loadProfile(data.user);
      return data.user!;
    } finally {
      setBusy(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    await getBrowserClient()?.auth.signOut();
    useAuthStore.setState({ user: null, profile: null });
  }, []);

  return { ...state, isGuest: state.user?.is_anonymous ?? false, ensureSession, signOut, busy };
}
