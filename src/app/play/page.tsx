import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { CardFace } from "@/components/game/CardFace";
import { Page } from "@/components/layout/Page";

export const metadata: Metadata = pageMetadata({ title: "Choose how to play", description: "Pick Quick Play against real people, a private room with friends, or a solo game against bots. Every mode uses the same Classic UNO rules.", path: "/play" });

const OPTIONS = [
  { href: "/play/online", title: "Quick Play", text: "Matched with real players at the table size you pick.", card: { color: "blue", value: "reverse" } as const },
  { href: "/rooms/create", title: "Private room", text: "Make a code, invite friends, fill seats with bots if you like.", card: { color: "green", value: "skip" } as const },
  { href: "/play/bots", title: "Against bots", text: "One to nine bots on easy, normal or hard. No account, works offline.", card: { color: null, value: "wild" } as const },
];

export default function PlayPage() {
  return (
    <Page title="How do you want to play?" lead="Every mode uses the same Classic UNO rules: matching, actions, the Wild Draw Four challenge, UNO calls and first to 500.">
      <ul className="grid gap-3 md:grid-cols-3">
        {OPTIONS.map((o) => (
          <li key={o.href}>
            <Link href={o.href} className="group flex h-full items-center gap-5 rounded-[var(--radius-panel)] bg-surface p-5 transition-colors hover:bg-raised md:flex-col md:items-start">
              <span className="transition-transform duration-[var(--dur)] group-hover:-translate-y-1 group-hover:-rotate-3">
                <CardFace card={o.card} width={72} decorative />
              </span>
              <span>
                <span className="block text-[18px] font-semibold">{o.title}</span>
                <span className="mt-1 block text-[14px] text-muted">{o.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-[14px] text-muted">
        Have a code?{" "}
        <Link href="/rooms/join" className="text-white underline underline-offset-4">
          Join a room
        </Link>
        .
      </p>
    </Page>
  );
}
