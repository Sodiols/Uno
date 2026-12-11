import { NO_MERCY_KNOCKOUT_BONUS } from "./constants";
import { handPoints } from "./rules";
import type { GameEvent, GameState, RoundResult } from "./types";

/** Ends the round won by `winner`, awarding opponents' hand points. Mutates `s`. */
export function finishRound(s: GameState, winner: number, events: GameEvent[]): void {
  const handPointsById: Record<string, number> = {};
  let points = 0;
  s.players.forEach((p, i) => {
    if (i === winner || p.status === "eliminated") return;
    const v = handPoints(p.hand, s.mode);
    handPointsById[p.id] = v;
    points += v;
  });
  // No Mercy: 250 points for every player knocked out during the hand.
  if (s.mode === "no-mercy") points += NO_MERCY_KNOCKOUT_BONUS * s.players.filter((p) => p.status === "eliminated").length;
  const w = s.players[winner];
  w.score += points;
  w.roundsWon += 1;
  const result: RoundResult = { round: s.round, winnerId: w.id, points, handPoints: handPointsById };
  s.roundResults.push(result);
  s.unoWindow = null;
  s.unoPreDeclared = null;
  s.pendingWild = null;
  s.pendingDrawFour = null;
  s.pendingDraw = null;
  s.pendingSwap = null;
  s.drawnCardId = null;
  events.push({ type: "ROUND_FINISHED", result });
  const lastOneStanding = s.mode === "no-mercy" && s.players.filter((p) => p.status === "active").length <= 1;
  if (w.score >= s.targetScore || lastOneStanding) {
    s.phase = "MATCH_FINISHED";
    s.winnerId = w.id;
    events.push({ type: "MATCH_FINISHED", winnerId: w.id });
  } else {
    s.phase = "ROUND_FINISHED";
  }
}
