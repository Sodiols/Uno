import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/layout/JsonLd";
import { Page } from "@/components/layout/Page";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "UNO FAQ: rules, rooms, bots and accounts",
  description: "Answers about playing UNO on We Play UNO: free play, guest accounts, private rooms, bots, the Wild Draw Four challenge, calling UNO, scoring and privacy.",
  path: "/faq",
});

const FAQ: { q: string; a: string; link?: { href: string; label: string } }[] = [
  { q: "Is it free to play?", a: "Yes. Every mode is free: Quick Play, private rooms and games against bots. There are no ads in the game and nothing to buy." },
  { q: "Do I need an account?", a: "No. Bot games need nothing at all, and for online play you can continue as a guest with just a display name. Guest progress lives in your browser, so add an email on your profile if you want to keep your stats on other devices.", link: { href: "/register", label: "Create a free account" } },
  { q: "How do I play with friends?", a: "Create a private room, then share its 6-character code or invite link. Friends join, press ready, and the host starts the match. Empty seats can be filled with bots.", link: { href: "/rooms/create", label: "Create a room" } },
  { q: "How many players can join?", a: "Two to ten in a private room. Quick Play matches tables of two to six real players." },
  { q: "Which rules do you use?", a: "Two rule sets. Classic UNO: 108 cards, first to 500 points. UNO Show 'em No Mercy: the full 168-card Mattel deck, first to 1000. Both follow the printed rules, and you pick the rule set for every online, room or bot game. No jump-ins, 7-0 or other house rules.", link: { href: "/how-to-play", label: "Read the rules" } },
  { q: "What is UNO Show 'em No Mercy?", a: "The harsher official deck: 168 cards with coloured Draw Four, Skip Everyone, Discard All, Wild Reverse Draw Four, Wild Color Roulette and Draw Six and Ten. You must play a card if you can, a hand can stack to 25 cards and knock you out, and the last player standing wins the round.", link: { href: "/how-to-play#no-mercy", label: "See the No Mercy rules" } },
  { q: "Can I stack Draw Two or Draw Four cards?", a: "In No Mercy, yes: a Draw Two, Draw Four, Draw Six or Draw Ten can be answered with a card of the same or higher draw value. In Classic, no. Stacking is a No Mercy rule, not part of Classic UNO; a player hit by a Draw Two draws two and loses the turn." },
  { q: "How does the Wild Draw Four challenge work?", a: "You may only play a Wild Draw Four when you hold no card of the colour in play, but bluffing is allowed. The next player can challenge: if you bluffed you draw 4 instead; if the play was legal they draw 6." },
  { q: "What happens if I forget to call UNO?", a: "Nothing, unless another player catches you before the next player starts their turn. If they do, you draw 2 cards. Press UNO before or right after playing your second-to-last card." },
  { q: "How do I play a card?", a: "Drag it onto the discard pile, or double-tap it. With a keyboard, focus a card and press Enter. Tap the deck, or drag it to your hand, to draw." },
  { q: "How smart are the bots?", a: "Easy bots play any legal card. Normal bots keep colour runs and save wilds. Hard bots track the discards and what you seem to lack, and bluff only when it matters. All bots see only what a human could see." },
  { q: "What if my connection drops during a match?", a: "Your seat and hand are saved on the server, and the table shows a countdown while you reconnect. If the server does not hear from you for 45 seconds, your seat is forfeited: the match counts as a loss and you are removed from the room, so you cannot rejoin it. A turn that comes up while you are away is held, not played for you." },
  { q: "Do bot games count on the leaderboard?", a: "No. The leaderboard ranks online matches only, by wins, then win rate, then points. Bot results appear on your profile separately.", link: { href: "/leaderboard", label: "See the leaderboard" } },
  { q: "What data do you collect?", a: "Only what the game needs: your display name, avatar, games and statistics, and your email if you register. Analytics cookies load only if you accept them.", link: { href: "/privacy", label: "Privacy & cookies" } },
  { q: "Is this the official UNO game?", a: "No. It is an independent fan-made version of the classic card game and is not affiliated with Mattel, which owns the UNO trademark." },
];

export default function FaqPage() {
  return (
    <Page title="Frequently asked questions" lead="Quick answers about playing here. Still stuck? Send us a message." width="max-w-[820px]">
      <div className="flex flex-col gap-2">
        {FAQ.map((f) => (
          <details key={f.q} className="group rounded-[16px] bg-surface px-5 py-4 open:bg-raised">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-semibold [&::-webkit-details-marker]:hidden">
              <h2 className="text-[16px] font-semibold">{f.q}</h2>
              <span aria-hidden className="text-[20px] text-muted transition-transform group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-3 max-w-[64ch] text-[15px] leading-relaxed text-[#e6e6e6]">
              {f.a}{" "}
              {f.link ? (
                <Link href={f.link.href} className="text-white underline underline-offset-4">
                  {f.link.label}
                </Link>
              ) : null}
            </p>
          </details>
        ))}
      </div>
      <p className="mt-8 text-[15px] text-muted">
        Didn&apos;t find it?{" "}
        <Link href="/contact" className="text-white underline underline-offset-4">
          Contact us
        </Link>
        .
      </p>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
        }}
      />
    </Page>
  );
}
