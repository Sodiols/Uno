"use client";
import Link from "next/link";
import { Panel } from "@/components/layout/Page";
import { Button } from "@/components/ui/Button";
import { Range, Segmented, Switch } from "@/components/ui/Choice";
import { useAuth } from "@/features/authentication/useAuth";
import { useHydrated } from "@/hooks/useHydrated";
import { playSound } from "@/lib/sound";
import { useConsent } from "@/stores/consent";
import { useSettings } from "@/stores/settings";

export function SettingsForm() {
  const s = useSettings();
  const { user, isGuest } = useAuth();
  const mounted = useHydrated();
  const consent = useConsent();
  if (!mounted) return <p className="text-muted" role="status">Loading settings…</p>;
  return (
    <div className="flex flex-col gap-4">
      <Panel>
        <h2 className="text-[16px] font-semibold">Sound</h2>
        <p className="text-[13px] text-muted">Effects are generated in the browser. There is no music.</p>
        <div className="mt-2 divide-y divide-line">
          <Switch label="Mute all sound" checked={s.muted} onChange={(v) => s.set({ muted: v })} />
          <Range label="Master volume" value={s.masterVolume} disabled={s.muted} onChange={(v) => s.set({ masterVolume: v })} />
          <Range label="Effects volume" value={s.sfxVolume} disabled={s.muted} onChange={(v) => s.set({ sfxVolume: v })} />
        </div>
        <Button size="sm" className="mt-2" onClick={() => playSound("uno")} disabled={s.muted}>
          Test sound
        </Button>
      </Panel>
      <Panel>
        <h2 className="text-[16px] font-semibold">Motion and cards</h2>
        <div className="mt-4">
          <Segmented
            label="Reduce motion"
            value={s.reducedMotion}
            onChange={(v) => s.set({ reducedMotion: v })}
            options={[
              { value: "system", label: "Follow system" },
              { value: "on", label: "Reduce" },
              { value: "off", label: "Full motion" },
            ]}
          />
        </div>
        <div className="mt-2 divide-y divide-line">
          <Switch label="Card animations" description="Cards fly between hand and pile. Off: they appear in place." checked={s.cardAnimations} onChange={(v) => s.set({ cardAnimations: v })} />
          <Switch label="Sort my hand" description="By colour, then number and symbol." checked={s.autoSort} onChange={(v) => s.set({ autoSort: v })} />
          <Switch label="Tap to select, tap again to play" description="On touch screens. Off: one tap plays." checked={s.touchSelectToPlay} onChange={(v) => s.set({ touchSelectToPlay: v })} />
        </div>
      </Panel>
      <Panel>
        <h2 className="text-[16px] font-semibold">Confirmations</h2>
        <div className="mt-2 divide-y divide-line">
          <Switch label="Confirm before leaving a match" checked={s.confirmLeave} onChange={(v) => s.set({ confirmLeave: v })} />
          <Switch label="Warn before a Wild Draw Four bluff" description="Only you see this warning; it is your choice to bluff." checked={s.confirmWildDrawFour} onChange={(v) => s.set({ confirmWildDrawFour: v })} />
        </div>
        <Button size="sm" variant="ghost" className="mt-3" onClick={() => s.reset()}>
          Restore defaults
        </Button>
      </Panel>
      <Panel>
        <h2 className="text-[16px] font-semibold">Privacy</h2>
        <div className="mt-2 divide-y divide-line">
          <Switch
            label="Analytics cookies"
            description="Google Analytics, to learn which pages are used. Off removes its cookies."
            checked={consent.analytics === "granted"}
            onChange={(v) => consent.set(v ? "granted" : "denied")}
          />
        </div>
        <p className="mt-2 text-[13px] text-muted">
          <Link href="/privacy" className="text-white underline underline-offset-4">
            Read the privacy policy
          </Link>
          .
        </p>
      </Panel>
      <Panel>
        <h2 className="text-[16px] font-semibold">Account</h2>
        <p className="mt-1 text-[14px] text-muted">
          {user ? (isGuest ? "You play as a guest. " : "You are signed in. ") : "You are not signed in. "}
          <Link href={user ? "/profile" : "/login"} className="text-white underline underline-offset-4">
            {user ? "Manage your account" : "Sign in"}
          </Link>
          .
        </p>
      </Panel>
    </div>
  );
}
