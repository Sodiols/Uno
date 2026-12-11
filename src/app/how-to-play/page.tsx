import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import type { ReactNode } from "react";
import { CardFace } from "@/components/game/CardFace";
import { Page } from "@/components/layout/Page";
import type { Card } from "@/lib/game/types";

export const metadata: Metadata = pageMetadata({
  title: "How to play UNO: Classic and No Mercy rules",
  description:
    "Learn the original UNO rules and UNO Show 'em No Mercy with every card shown: matching, action and wild cards, stacking, the 25-card mercy rule, hand swaps, calling UNO and scoring.",
  path: "/how-to-play",
});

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
          ["no-mercy", "No Mercy"],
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

      <section id="no-mercy" aria-labelledby="no-mercy-h" className="mt-4 border-t-4 border-[#D6222D] pt-10">
        <h2 id="no-mercy-h" className="font-display text-[30px] font-extrabold tracking-[-0.02em]">
          UNO Show &apos;em No Mercy
        </h2>
        <p className="mt-2 max-w-[70ch] text-[16px] text-muted">
          A separate 168-card deck and rule set, played against bots. The same goal — empty your hand — but the cards are meaner and a full hand knocks you out.
        </p>
      </section>

      <Rule id="nm-goal" title="The goal and mercy rule" cards={[{ color: "red", value: "discard-all" }, { color: "green", value: "skip-everyone" }]}>
        <p>Be first to empty your hand, or be the last player left in the game. If a player ever holds <strong>25 or more cards</strong>, they are out: their hand is set aside, and play carries on without them. The last player left wins the match.</p>
        <p>Each player is dealt 7 cards. The first card flipped must be a number card: any action card is ignored and the next card is turned instead.</p>
      </Rule>
      <Rule id="nm-turn" title="Taking a turn" cards={[{ color: "yellow", value: "4" }]}>
        <p>Play one card that matches by colour, number or symbol. If you have no match, you must draw from the pile until you draw a card you can play, then play that card. You cannot keep it and pass.</p>
      </Rule>
      <Rule id="nm-stack" title="Stacking draw cards" cards={[{ color: "blue", value: "draw-two" }, { color: "green", value: "draw-four" }, { color: null, value: "wild-draw-ten" }]}>
        <p>When a Draw card hits you, you may answer with a draw card from your hand that is <strong>equal or higher</strong> in value (+2, +4, +6, +10). Your card is added to the penalty and passed to the next player.</p>
        <p>If you cannot stack, or choose not to, you take every card in the stack and lose your turn. A +6 can go on a +4; a +4 cannot go on a +6.</p>
      </Rule>
      <Rule id="nm-sevens" title="Sevens and zeroes" cards={[{ color: "red", value: "7" }, { color: "blue", value: "0" }]}>
        <p>
          <strong>7:</strong> you must swap your whole hand with any other player. Play then continues in order.
        </p>
        <p>
          <strong>0:</strong> every player passes their whole hand to the next player in the direction of play.
        </p>
      </Rule>
      <Rule id="nm-actions" title="Coloured action cards" cards={[{ color: "red", value: "draw-four" }, { color: "green", value: "skip-everyone" }, { color: "blue", value: "discard-all" }]}>
        <p>
          <strong>Draw Four:</strong> the next player draws 4 and loses their turn. In this deck it is a coloured card, so it is played like any other colour card — there is no challenge.
        </p>
        <p>
          <strong>Skip Everyone:</strong> every other player is skipped and you take another turn.
        </p>
        <p>
          <strong>Discard All:</strong> put every other card of this colour from your hand on the pile. If that leaves you with one card, you must still call UNO.
        </p>
      </Rule>
      <Rule id="nm-wilds" title="Wild action cards" cards={[{ color: null, value: "wild-reverse-draw-four" }, { color: null, value: "wild-color-roulette" }, { color: null, value: "wild-draw-six" }]}>
        <p>
          <strong>Wild Reverse Draw Four:</strong> turn play around, name a colour, and the next player in the new direction draws 4. With two players the card skips your opponent and makes <em>you</em> draw — unless you stack it back.
        </p>
        <p>
          <strong>Wild Color Roulette:</strong> the next player names a colour, then turns cards from the pile until a card of that colour appears. Every card turned goes into their hand, wilds included, and they lose their turn.
        </p>
        <p>
          <strong>Wild Draw Six</strong> and <strong>Wild Draw Ten:</strong> name a colour; the next player draws 6 or 10 and loses their turn. Both can be stacked.
        </p>
      </Rule>
      <Rule id="nm-uno" title="Calling UNO" cards={[{ color: "yellow", value: "skip-everyone" }]}>
        <p>Call UNO the moment you hold one card. If another player catches you before the next player begins their turn, you draw 2.</p>
      </Rule>
      <Rule id="nm-two" title="Two players" cards={[{ color: "blue", value: "reverse" }]}>
        <p>Reverse acts like Skip: you play again. Skip and Draw Two also return the turn to you straight away. A stacked Wild Reverse Draw Four sends the penalty to the other player.</p>
      </Rule>
      <Rule id="nm-scoring" title="Scoring" cards={[{ color: "red", value: "5" }, { color: "green", value: "draw-four" }, { color: null, value: "wild-draw-ten" }]}>
        <p>Number cards count at face value. Coloured action cards count 20. Wild action cards count 50. Each player knocked out during the hand adds 250. Cards in a knocked-out player&apos;s hand do not count.</p>
        <p>
          The first player to reach 1000 points wins the match.{" "}
          <Link href="/play/bots" className="text-white underline underline-offset-4">
            Play No Mercy against bots
          </Link>
          .
        </p>
      </Rule>
    </Page>
  );
}
