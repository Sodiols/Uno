import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import type { ReactNode } from "react";
import { CardFace } from "@/components/game/CardFace";
import { Page } from "@/components/layout/Page";
import type { Card } from "@/lib/game/types";

export const metadata: Metadata = pageMetadata({ title: "How to play UNO: the classic rules", description: "Learn the original UNO rules with every card shown: matching, action cards, wild cards, the Wild Draw Four challenge, calling UNO, two-player play and scoring to 500.", path: "/how-to-play" });

type Face = Pick<Card, "color" | "value">;

function Rule({ id, title, cards, children }: { id: string; title: string; cards: Face[]; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid gap-5 border-t border-line py-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:gap-12">
      <div className="flex items-start gap-2">
        {cards.map((c, i) => (
          <CardFace key={i} card={c} width="clamp(64px, 11vw, 104px)" className={i % 2 ? "rotate-3" : "-rotate-3"} lazy />
        ))}
      </div>
      <div>
        <h2 id={`${id}-h`} className="font-display text-[24px] font-bold tracking-[-0.01em]">
          {title}
        </h2>
        <div className="mt-3 flex max-w-[62ch] flex-col gap-3 text-[16px] leading-relaxed text-[#e6e6e6]">{children}</div>
      </div>
    </section>
  );
}

export default function HowToPlay() {
  return (
    <Page title="How to play Classic UNO" lead="Be first to empty your hand each round; be first to 500 points to win the match. These are the original rules, with no house variations." width="max-w-[1000px]">
      <nav aria-label="Rules sections" className="mb-2 flex flex-wrap gap-x-5 gap-y-2 text-[14px] text-muted">
        {[
          ["setup", "Setup"],
          ["matching", "Matching"],
          ["drawing", "Drawing"],
          ["actions", "Action cards"],
          ["wilds", "Wild cards"],
          ["challenge", "Challenges"],
          ["uno", "Calling UNO"],
          ["two", "Two players"],
          ["scoring", "Scoring"],
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="hover:text-white">
            {label}
          </a>
        ))}
      </nav>

      <Rule id="setup" title="Setup" cards={[{ color: "red", value: "9" }, { color: "blue", value: "0" }]}>
        <p>Everyone draws a card; the highest number deals (symbols count as zero, ties draw again). Each player gets 7 cards. The top card of the pile starts the discard pile, and the player to the dealer&apos;s left goes first.</p>
        <p>If that first card is an action, it acts at once: a Skip skips the first player, a Reverse makes the dealer go first and play run the other way, a Draw Two makes the first player draw 2 and miss the turn, a Wild lets the first player name the colour. A Wild Draw Four is shuffled back and another card turned.</p>
      </Rule>
      <Rule id="matching" title="Matching" cards={[{ color: "green", value: "7" }, { color: "blue", value: "7" }]}>
        <p>On your turn, play one card that matches the top card by colour, number or symbol. A blue 7 goes on a green 7; a green 3 goes on a green 7.</p>
        <p>Only one card per turn. No stacking: a Draw Two cannot be answered with another Draw Two.</p>
      </Rule>
      <Rule id="drawing" title="Drawing" cards={[{ color: "yellow", value: "4" }]}>
        <p>If you cannot play, or would rather not, draw one card. If that card can be played, you may play it right away, and only it. Otherwise your turn ends.</p>
        <p>When the draw pile runs out, the discard pile (except its top card) is shuffled to make a new one.</p>
      </Rule>
      <Rule id="actions" title="Action cards" cards={[{ color: "red", value: "skip" }, { color: "green", value: "reverse" }, { color: "blue", value: "draw-two" }]}>
        <p>
          <strong>Skip:</strong> the next player loses their turn. <strong>Reverse:</strong> play changes direction. <strong>Draw Two:</strong> the next player draws 2 and loses their turn.
        </p>
      </Rule>
      <Rule id="wilds" title="Wild cards" cards={[{ color: null, value: "wild" }, { color: null, value: "wild-draw-four" }]}>
        <p>
          <strong>Wild</strong> can be played on anything; you name the next colour.
        </p>
        <p>
          <strong>Wild Draw Four</strong> also names the colour, and the next player draws 4 and loses their turn. You may only play it when you hold no card of the colour in play. Holding a matching number or symbol of another colour is fine.
        </p>
      </Rule>
      <Rule id="challenge" title="Challenging a Wild Draw Four" cards={[{ color: null, value: "wild-draw-four" }]}>
        <p>The player hit by a Wild Draw Four may challenge. The one who played it shows their hand to the challenger only.</p>
        <p>If they held a card of the colour in play, the bluff is caught: they draw 4 instead, and the challenger takes a normal turn. If the play was legal, the challenger draws 6 and loses the turn.</p>
      </Rule>
      <Rule id="uno" title="Calling UNO" cards={[{ color: "yellow", value: "skip" }]}>
        <p>When you play your second-to-last card, press UNO, either before playing it or right after. If another player catches you before the next player starts their turn, you draw 2.</p>
        <p>Forgetting is not punished automatically: someone has to catch you.</p>
      </Rule>
      <Rule id="two" title="Two players" cards={[{ color: "blue", value: "reverse" }]}>
        <p>With two players, Reverse works like Skip: you play again. Skip and Draw Two also bring the turn straight back to you.</p>
      </Rule>
      <Rule id="scoring" title="Scoring" cards={[{ color: "red", value: "5" }, { color: "yellow", value: "draw-two" }, { color: null, value: "wild" }]}>
        <p>The round winner scores the cards left in everyone else&apos;s hands: number cards at face value, Skip, Reverse and Draw Two at 20, wilds at 50. If the last card was a Draw Two or Wild Draw Four, the next player draws first, and those cards count.</p>
        <p>
          The first player to reach 500 points wins the match.{" "}
          <Link href="/play" className="text-white underline underline-offset-4">
            Start playing
          </Link>
          .
        </p>
      </Rule>
    </Page>
  );
}
