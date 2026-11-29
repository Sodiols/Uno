"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Panel } from "@/components/layout/Page";
import { StateScreen } from "@/components/layout/StateScreen";
import { AvatarPicker } from "@/components/profile/AvatarPicker";
import { Button } from "@/components/ui/Button";
import { Field, FormError } from "@/components/ui/Field";
import { isSupabaseConfigured } from "@/config/env";
import { useAuth } from "@/features/authentication/useAuth";

/** Renders children once there is a real Supabase identity; otherwise offers guest entry. */
export function GuestGate({ children, purpose }: { children: ReactNode; purpose: string }) {
  const { user, loading, ensureSession, busy } = useAuth();
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState("blue-ring");
  const [err, setErr] = useState<string | null>(null);
  if (!isSupabaseConfigured()) return <StateScreen kind="not-configured" />;
  if (loading) return <p className="text-muted" role="status">Checking your session…</p>;
  if (user) return <>{children}</>;
  const valid = name.trim().length >= 1 && name.trim().length <= 24;
  return (
    <Panel className="max-w-[560px]">
      <h2 className="text-[18px] font-semibold">Pick a name to {purpose}</h2>
      <p className="mt-1 text-[14px] text-muted">
        You play as a guest straight away. Guest progress lives in this browser: clearing it or switching devices loses the account. Add an email on your profile later to keep it,
        or{" "}
        <Link href="/login" className="text-white underline underline-offset-4">
          sign in
        </Link>
        .
      </p>
      <form
        className="mt-6 flex flex-col gap-6"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid) return setErr("Use 1 to 24 characters.");
          try {
            await ensureSession({ displayName: name.trim(), avatar });
          } catch (x) {
            setErr(x instanceof Error ? x.message : "Could not start a guest session.");
          }
        }}
      >
        <Field label="Display name" value={name} maxLength={24} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
        <AvatarPicker value={avatar} onChange={setAvatar} name={name} />
        <FormError>{err}</FormError>
        <Button type="submit" variant="primary" size="lg" busy={busy} disabled={!valid} className="self-start">
          Continue as guest
        </Button>
      </form>
    </Panel>
  );
}
