"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useId, useState } from "react";
import { Panel } from "@/components/layout/Page";
import { Button } from "@/components/ui/Button";
import { Field, FormError } from "@/components/ui/Field";
import { Turnstile, turnstileEnabled } from "@/components/ui/Turnstile";
import { useAuth } from "@/features/authentication/useAuth";
import { api } from "@/features/multiplayer/api";
import { emailSchema } from "@/lib/validation/api";

const TOPICS = [
  { value: "general", label: "General question" },
  { value: "bug", label: "Report a bug" },
  { value: "feedback", label: "Feedback or a review" },
  { value: "account", label: "My account or data" },
] as const;

export function ContactForm() {
  const router = useRouter();
  const { profile, user } = useAuth();
  const ids = { topic: useId(), message: useId(), quote: useId() };
  const [name, setName] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [topic, setTopic] = useState<(typeof TOPICS)[number]["value"]>("general");
  const [message, setMessage] = useState("");
  const [mayQuote, setMayQuote] = useState(false);
  const [website, setWebsite] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [reset, setReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const onToken = useCallback((t: string | null) => setToken(t), []);

  // Prefill from the account until the visitor types their own.
  const nameValue = name ?? profile?.display_name ?? "";
  const emailValue = email ?? (user?.email || "");

  return (
    <Panel>
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={async (e) => {
          e.preventDefault();
          const errs: Record<string, string> = {};
          if (!nameValue.trim()) errs.name = "Tell us what to call you.";
          if (!emailSchema.safeParse(emailValue.trim()).success) errs.email = "Enter a valid email so we can reply.";
          if (message.trim().length < 10) errs.message = "Write at least 10 characters.";
          setFieldErr(errs);
          if (Object.keys(errs).length) return;
          if (turnstileEnabled && !token) return setErr("Please complete the spam check.");
          setBusy(true);
          setErr(null);
          try {
            await api("/api/contact", { body: { name: nameValue.trim(), email: emailValue.trim(), topic, message: message.trim(), mayQuote, token: token ?? undefined, website } });
            router.push(`/contact/thanks?topic=${topic}`);
          } catch (x) {
            setErr(x instanceof Error ? x.message : "Your message could not be sent.");
            setReset((r) => r + 1);
            setToken(null);
            setBusy(false);
          }
        }}
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label="Your name" autoComplete="name" maxLength={80} value={nameValue} onChange={(e) => setName(e.target.value)} error={fieldErr.name} />
          <Field label="Email" type="email" autoComplete="email" maxLength={254} value={emailValue} onChange={(e) => setEmail(e.target.value)} error={fieldErr.email} hint="Only used to reply to you." />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor={ids.topic} className="text-sm font-medium">
            Topic
          </label>
          <select id={ids.topic} value={topic} onChange={(e) => setTopic(e.target.value as typeof topic)} className="h-11 rounded-[12px] bg-raised px-3 text-[15px] ring-1 ring-line focus:ring-2 focus:ring-white">
            {TOPICS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor={ids.message} className="text-sm font-medium">
            Message
          </label>
          <textarea
            id={ids.message}
            rows={6}
            maxLength={4000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            aria-invalid={fieldErr.message ? true : undefined}
            aria-describedby={fieldErr.message ? `${ids.message}-err` : undefined}
            className="rounded-[12px] bg-raised px-3.5 py-3 text-[15px] ring-1 ring-line outline-none focus:ring-2 focus:ring-white aria-invalid:ring-negative"
          />
          {fieldErr.message ? (
            <p id={`${ids.message}-err`} role="alert" className="text-[13px] text-negative">
              {fieldErr.message}
            </p>
          ) : null}
        </div>
        {topic === "feedback" ? (
          <label htmlFor={ids.quote} className="flex items-start gap-3 text-[14px]">
            <input id={ids.quote} type="checkbox" checked={mayQuote} onChange={(e) => setMayQuote(e.target.checked)} className="mt-1 size-4 accent-white" />
            <span>You may quote this message on the site with my first name.</span>
          </label>
        ) : null}
        {/* Honeypot: hidden from people and assistive technology; bots that fill it are dropped. */}
        <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Website
            <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </label>
        </div>
        <Turnstile onToken={onToken} resetKey={reset} />
        <FormError>{err}</FormError>
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" variant="primary" size="lg" busy={busy}>
            Send message
          </Button>
          <span className="text-[13px] text-muted">
            See how we handle messages in the{" "}
            <Link href="/privacy" className="text-white underline underline-offset-4">
              privacy policy
            </Link>
            .
          </span>
        </div>
      </form>
    </Panel>
  );
}
