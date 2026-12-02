"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Panel } from "@/components/layout/Page";
import { StateScreen } from "@/components/layout/StateScreen";
import { Button } from "@/components/ui/Button";
import { Field, FormError } from "@/components/ui/Field";
import { isSupabaseConfigured, publicEnv } from "@/config/env";
import { refreshProfile, useAuth } from "@/features/authentication/useAuth";
import { getBrowserClient } from "@/lib/supabase/client";
import { emailSchema, passwordSchema } from "@/lib/validation/api";

const callback = (next = "/profile") => `${publicEnv.appUrl || window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

/** Auth errors as plain sentences; never echoes server internals. */
function explain(message: string): string {
  if (/invalid login/i.test(message)) return "Email or password is wrong.";
  if (/not confirmed/i.test(message)) return "Confirm your email first: check your inbox for the link.";
  if (/already (registered|been registered)|exists/i.test(message)) return "An account already uses that email. Sign in instead, or reset the password.";
  if (/rate limit|too many/i.test(message)) return "Too many attempts. Wait a minute and try again.";
  if (/weak|password/i.test(message)) return "Choose a stronger password (at least 8 characters).";
  return "That did not work. Please try again.";
}

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const run = (fn: () => Promise<string | void>) => async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const msg = await fn();
      if (msg) setDone(msg);
    } catch (x) {
      setError(x instanceof Error ? x.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, done, setError, run };
}

function Shell({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  if (!isSupabaseConfigured()) return <StateScreen kind="not-configured" />;
  return (
    <div className="max-w-[460px]">
      <Panel>{children}</Panel>
      {footer ? <p className="mt-4 text-[14px] text-muted">{footer}</p> : null}
    </div>
  );
}

function Done({ text }: { text: string }) {
  return (
    <p role="status" className="rounded-[12px] bg-[#13261b] px-3.5 py-3 text-[14px] text-[#c8f0d6]">
      {text}
    </p>
  );
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const linkError = params.get("error") === "link_invalid" ? "That link is invalid or has expired. Request a new one." : null;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useSubmit();
  return (
    <Shell
      footer={
        <>
          New here?{" "}
          <Link className="text-white underline underline-offset-4" href="/register">
            Create an account
          </Link>{" "}
          or play as a guest from{" "}
          <Link className="text-white underline underline-offset-4" href="/play">
            Play
          </Link>
          .
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        noValidate
        onSubmit={run(async () => {
          const { error: e } = await getBrowserClient()!.auth.signInWithPassword({ email: email.trim(), password });
          if (e) throw new Error(explain(e.message));
          await refreshProfile();
          // Only same-site paths: "//evil.com" also starts with "/" but leaves the site.
          const next = params.get("next");
          router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
        })}
      >
        <Field label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <FormError>{error ?? linkError}</FormError>
        <div className="flex items-center justify-between gap-3">
          <Button type="submit" variant="primary" size="lg" busy={busy}>
            Sign in
          </Button>
          <Link href="/forgot-password" className="text-[14px] text-muted hover:text-white">
            Forgot password?
          </Link>
        </div>
      </form>
    </Shell>
  );
}

export function RegisterForm() {
  const { user } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErr, setFieldErr] = useState<{ email?: string; password?: string }>({});
  const { busy, error, done, run } = useSubmit();
  return (
    <Shell
      footer={
        <>
          Already have an account?{" "}
          <Link className="text-white underline underline-offset-4" href="/login">
            Sign in
          </Link>
          .
        </>
      }
    >
      {user?.is_anonymous ? (
        <p className="mb-5 rounded-[12px] bg-raised px-3.5 py-3 text-[14px] text-muted">
          You are playing as a guest. To keep this guest&apos;s history, upgrade it from your{" "}
          <Link href="/profile" className="text-white underline underline-offset-4">
            profile
          </Link>{" "}
          instead of creating a new account.
        </p>
      ) : null}
      {done ? (
        <Done text={done} />
      ) : (
        <form
          className="flex flex-col gap-5"
          noValidate
          onSubmit={run(async () => {
            const e1 = emailSchema.safeParse(email.trim());
            const p1 = passwordSchema.safeParse(password);
            setFieldErr({ email: e1.success ? undefined : e1.error.issues[0].message, password: p1.success ? undefined : p1.error.issues[0].message });
            if (!e1.success || !p1.success) return;
            const { data, error: e } = await getBrowserClient()!.auth.signUp({ email: e1.data, password, options: { emailRedirectTo: callback() } });
            if (e) throw new Error(explain(e.message));
            // Supabase hides whether an email exists; an empty identities list means it does.
            if (data.user && data.user.identities?.length === 0) throw new Error(explain("already registered"));
            return "Check your inbox to confirm your email. The link signs you in.";
          })}
        >
          <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={fieldErr.email} />
          <Field label="Password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 8 characters." error={fieldErr.password} />
          <FormError>{error}</FormError>
          <Button type="submit" variant="primary" size="lg" busy={busy} className="self-start">
            Create account
          </Button>
        </form>
      )}
    </Shell>
  );
}

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const { busy, error, done, run } = useSubmit();
  return (
    <Shell>
      {done ? (
        <Done text={done} />
      ) : (
        <form
          className="flex flex-col gap-5"
          noValidate
          onSubmit={run(async () => {
            const parsed = emailSchema.safeParse(email.trim());
            if (!parsed.success) throw new Error(parsed.error.issues[0].message);
            const { error: e } = await getBrowserClient()!.auth.resetPasswordForEmail(parsed.data, { redirectTo: callback("/reset-password") });
            if (e && /rate/i.test(e.message)) throw new Error(explain(e.message));
            return "If an account uses that email, a reset link is on its way.";
          })}
        >
          <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <FormError>{error}</FormError>
          <Button type="submit" variant="primary" size="lg" busy={busy} className="self-start">
            Send reset link
          </Button>
        </form>
      )}
    </Shell>
  );
}

/** Used both after a recovery link and from the profile to change the password. */
export function PasswordForm({ submitLabel = "Save new password", after }: { submitLabel?: string; after?: () => void }) {
  const { user, loading } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const { busy, error, done, run } = useSubmit();
  if (!loading && !user) return <FormError>This link has expired or was already used. Request a new reset link.</FormError>;
  return done ? (
    <Done text={done} />
  ) : (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={run(async () => {
        const p = passwordSchema.safeParse(password);
        if (!p.success) throw new Error(p.error.issues[0].message);
        if (password !== confirm) throw new Error("The passwords do not match.");
        const { error: e } = await getBrowserClient()!.auth.updateUser({ password });
        if (e) throw new Error(explain(e.message));
        after?.();
        return "Password updated.";
      })}
    >
      <Field label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 8 characters." />
      <Field label="Repeat it" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <FormError>{error}</FormError>
      <Button type="submit" variant="primary" busy={busy} className="self-start">
        {submitLabel}
      </Button>
    </form>
  );
}

export function ResetForm() {
  return (
    <Shell>
      <PasswordForm />
    </Shell>
  );
}

/** Guest upgrade keeps the same user id, so history and stats carry over. */
export function UpgradeForm() {
  const [email, setEmail] = useState("");
  const { busy, error, done, run } = useSubmit();
  return done ? (
    <Done text={done} />
  ) : (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={run(async () => {
        const parsed = emailSchema.safeParse(email.trim());
        if (!parsed.success) throw new Error(parsed.error.issues[0].message);
        const { error: e } = await getBrowserClient()!.auth.updateUser({ email: parsed.data }, { emailRedirectTo: callback("/profile?upgraded=1") });
        if (e) throw new Error(explain(e.message));
        return "Confirm the link we emailed. Then come back here to set a password.";
      })}
    >
      <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} hint="Your guest name, stats and history stay with you. If the email already has an account, nothing is merged." />
      <FormError>{error}</FormError>
      <Button type="submit" variant="primary" busy={busy} className="self-start">
        Keep this account
      </Button>
    </form>
  );
}
