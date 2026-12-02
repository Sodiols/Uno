import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { CardBack } from "@/components/game/CardFace";
import { Footer } from "./Footer";
import { TopBar } from "./TopBar";

type Kind = "not-configured" | "unauthorized" | "connection" | "custom";

const COPY: Record<Exclude<Kind, "custom">, { title: string; text: string; action: { href: string; label: string } }> = {
  "not-configured": {
    title: "Online play is not set up here",
    text: "This server has no Supabase project configured. Bot games still work in full.",
    action: { href: "/play/bots", label: "Play vs bots" },
  },
  unauthorized: {
    title: "Sign in to continue",
    text: "This needs an identity: continue as a guest from Play online, or sign in.",
    action: { href: "/login", label: "Sign in" },
  },
  connection: {
    title: "Can't reach the server",
    text: "Check your connection and reload. A match holds your seat for 45 seconds while you reconnect.",
    action: { href: "/", label: "Home" },
  },
};

/** Full-screen empty, error and permission states with one clear way forward. */
export function StateScreen({ kind, title, text, children }: { kind: Kind; title?: string; text?: string; children?: ReactNode }) {
  const c = kind === "custom" ? null : COPY[kind];
  return (
    <>
      <TopBar />
      <main id="main" className="safe-x mx-auto grid min-h-[70dvh] max-w-[640px] place-items-center py-16">
        <div className="flex flex-col items-center text-center">
          <CardBack width={72} className="-rotate-6" />
          <h1 className="mt-6 font-display text-[28px] font-bold tracking-[-0.02em]">{title ?? c?.title}</h1>
          <p className="mt-2 max-w-[44ch] text-muted">{text ?? c?.text}</p>
          <div className="mt-6 flex gap-2.5">
            {children ?? (
              <ButtonLink href={c!.action.href} variant="primary">
                {c!.action.label}
              </ButtonLink>
            )}
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
