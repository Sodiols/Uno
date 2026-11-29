"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PasswordForm, UpgradeForm } from "@/components/auth/AuthForms";
import { Panel } from "@/components/layout/Page";
import { StateScreen } from "@/components/layout/StateScreen";
import { AvatarPicker } from "@/components/profile/AvatarPicker";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, FormError } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { isSupabaseConfigured } from "@/config/env";
import { refreshProfile, useAuth, type Profile } from "@/features/authentication/useAuth";
import { useHydrated } from "@/hooks/useHydrated";
import { api } from "@/features/multiplayer/api";
import { readOfflineStats, type OfflineStats } from "@/features/single-player/useLocalGame";
import { getBrowserClient } from "@/lib/supabase/client";
import { profileSchema } from "@/lib/validation/api";

interface StatsRow {
  mode: "online" | "offline";
  matches_played: number;
  matches_won: number;
  matches_lost: number;
  rounds_won: number;
  points: number;
  current_streak: number;
  longest_streak: number;
}
interface MatchRow {
  game_id: string;
  result: "win" | "loss" | "forfeit";
  points: number;
  rounds_won: number;
  players: number;
  created_at: string;
}

function StatGrid({ s }: { s: Pick<StatsRow, "matches_played" | "matches_won" | "matches_lost" | "rounds_won" | "points" | "current_streak" | "longest_streak"> }) {
  const rate = s.matches_played ? `${Math.round((s.matches_won / s.matches_played) * 100)}%` : "–";
  const items: [string, string | number][] = [
    ["Played", s.matches_played],
    ["Won", s.matches_won],
    ["Lost", s.matches_lost],
    ["Win rate", rate],
    ["Rounds won", s.rounds_won],
    ["Points", s.points],
    ["Streak", s.current_streak],
    ["Best streak", s.longest_streak],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[14px] bg-line sm:grid-cols-4">
      {items.map(([k, v]) => (
        <div key={k} className="bg-raised px-4 py-3">
          <dt className="text-[12px] text-muted">{k}</dt>
          <dd className="num mt-0.5 text-[22px] font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const fromLocal = (o: OfflineStats) => ({
  matches_played: o.played,
  matches_won: o.won,
  matches_lost: o.lost,
  rounds_won: o.roundsWon,
  points: o.points,
  current_streak: o.currentStreak,
  longest_streak: o.longestStreak,
});
const ZERO = { matches_played: 0, matches_won: 0, matches_lost: 0, rounds_won: 0, points: 0, current_streak: 0, longest_streak: 0 };

export function ProfileView() {
  const router = useRouter();
  const { user, profile, loading, isGuest, signOut } = useAuth();
  const [stats, setStats] = useState<StatsRow[]>([]);
  const [history, setHistory] = useState<MatchRow[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  const hydrated = useHydrated();
  const local = useMemo(() => (hydrated ? fromLocal(readOfflineStats()) : ZERO), [hydrated]);
  useEffect(() => {
    const supabase = getBrowserClient();
    if (!supabase || !user) return;
    void supabase.from("player_stats").select("*").eq("user_id", user.id).then(({ data }) => setStats((data ?? []) as StatsRow[]));
    void supabase
      .from("match_results")
      .select("game_id, result, points, rounds_won, players, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data }) => setHistory((data ?? []) as MatchRow[]));
  }, [user]);

  if (!isSupabaseConfigured())
    return (
      <Panel>
        <h2 className="text-[16px] font-semibold">Bot games on this device</h2>
        <div className="mt-4">
          <StatGrid s={local} />
        </div>
        <p className="mt-4 text-[14px] text-muted">Online accounts are not configured on this server.</p>
      </Panel>
    );
  if (loading) return <p className="text-muted" role="status">Loading your profile…</p>;
  if (!user || !profile) return <StateScreen kind="unauthorized" />;

  const online = stats.find((s) => s.mode === "online") ?? ZERO;
  const offlineServer = stats.find((s) => s.mode === "offline");

  return (
    <div className="flex flex-col gap-4">
      <Panel className="flex flex-wrap items-center gap-4">
        <Avatar avatar={profile.avatar} name={profile.display_name} size={64} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[24px] font-bold">{profile.display_name}</h2>
          <p className="text-[14px] text-muted">
            {isGuest ? "Guest account" : `Registered · ${user.email}`} · joined {new Date(profile.created_at).toLocaleDateString()}
          </p>
        </div>
        <Button
          variant="ghost"
          onClick={async () => {
            await signOut();
            router.push("/");
          }}
        >
          Sign out
        </Button>
      </Panel>

      <Panel>
        <h2 className="text-[16px] font-semibold">Online</h2>
        <p className="mb-4 text-[13px] text-muted">Counts toward the leaderboard. A forfeit counts as a loss; abandoned matches do not count.</p>
        <StatGrid s={online} />
        <h2 className="mt-8 text-[16px] font-semibold">Against bots</h2>
        <p className="mb-4 text-[13px] text-muted">Never ranked. {isGuest ? "Kept in this browser." : "Synced to your account."}</p>
        <StatGrid s={offlineServer ?? local} />
      </Panel>

      <Panel>
        <h2 className="text-[16px] font-semibold">Recent online matches</h2>
        {history.length ? (
          <table className="mt-3 w-full text-[14px]">
            <thead>
              <tr className="text-left text-[12px] text-muted">
                <th className="pb-2 font-normal">Date</th>
                <th className="pb-2 font-normal">Result</th>
                <th className="num pb-2 text-right font-normal">Players</th>
                <th className="num pb-2 text-right font-normal">Rounds won</th>
                <th className="num pb-2 text-right font-normal">Points</th>
              </tr>
            </thead>
            <tbody>
              {history.map((m) => (
                <tr key={m.game_id} className="border-t border-line">
                  <td className="py-2.5">{new Date(m.created_at).toLocaleDateString()}</td>
                  <td className={`py-2.5 font-medium ${m.result === "win" ? "text-positive" : "text-muted"}`}>{m.result === "win" ? "Won" : m.result === "forfeit" ? "Forfeited" : "Lost"}</td>
                  <td className="num py-2.5 text-right">{m.players}</td>
                  <td className="num py-2.5 text-right">{m.rounds_won}</td>
                  <td className="num py-2.5 text-right">{m.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-2 text-[14px] text-muted">
            No online matches yet.{" "}
            <Link href="/play/online" className="text-white underline underline-offset-4">
              Find one
            </Link>
            .
          </p>
        )}
      </Panel>

      <IdentityForm key={profile.id + profile.display_name + profile.avatar} profile={profile} />

      <Panel>
        {isGuest ? (
          <>
            <h2 className="text-[16px] font-semibold">Keep this guest account</h2>
            <p className="mb-4 text-[13px] text-muted">Guests live in this browser only. Add an email to keep your name, stats and history everywhere.</p>
            <UpgradeForm />
          </>
        ) : (
          <>
            <h2 className="mb-4 text-[16px] font-semibold">Change password</h2>
            <PasswordForm submitLabel="Update password" />
          </>
        )}
        <div className="mt-8 border-t border-line pt-6">
          <h2 className="text-[16px] font-semibold">Delete account</h2>
          <p className="mt-1 text-[13px] text-muted">Removes your profile, stats and settings for good. Past matches keep your seat without your name.</p>
          <Button variant="danger" className="mt-3" onClick={() => setDeleting(true)}>
            Delete account
          </Button>
        </div>
      </Panel>

      <Dialog open={deleting} onOpenChange={setDeleting} title="Delete your account?" description="This cannot be undone. Type DELETE to confirm.">
        <Field label="Confirmation" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
        <div className="mt-5 flex gap-2.5">
          <Button className="flex-1" onClick={() => setDeleting(false)}>
            Keep it
          </Button>
          <Button
            variant="danger"
            className="flex-1"
            disabled={confirmText !== "DELETE"}
            onClick={async () => {
              try {
                await api("/api/account", { method: "DELETE", headers: { "x-confirm-delete": "DELETE" } });
                await signOut();
                router.push("/");
              } catch (e) {
                toast(e instanceof Error ? e.message : "Could not delete.", "error");
              }
            }}
          >
            Delete forever
          </Button>
        </div>
      </Dialog>
      <ButtonLink href="/settings" variant="ghost" className="self-start">
        Settings
      </ButtonLink>
    </div>
  );
}

function IdentityForm({ profile }: { profile: Profile }) {
  const [name, setName] = useState(profile.display_name);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
      <Panel>
        <h2 className="text-[16px] font-semibold">Name and avatar</h2>
        <form
          className="mt-4 flex flex-col gap-6"
          onSubmit={async (e) => {
            e.preventDefault();
            const parsed = profileSchema.safeParse({ displayName: name, avatar });
            if (!parsed.success) return setErr("Use 1 to 24 characters.");
            setSaving(true);
            const { error } = await getBrowserClient()!.from("profiles").update({ display_name: parsed.data.displayName, avatar }).eq("id", profile.id);
            setSaving(false);
            if (error) return setErr("Could not save.");
            setErr(null);
            await refreshProfile();
            toast("Profile saved.");
          }}
        >
          <Field label="Display name" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
          <AvatarPicker value={avatar} onChange={setAvatar} name={name} />
          <FormError>{err}</FormError>
          <Button type="submit" variant="primary" busy={saving} className="self-start">
            Save
          </Button>
        </form>
      </Panel>
  );
}
