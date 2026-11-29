import { describe, expect, it } from "vitest";
import { BOT_DECIDERS, botAction, emptyMemory, observe, type BotLevel, type BotMemory } from "@/lib/game/bots";
import { actorIndex, applyAction, assertInvariants, createMatch } from "@/lib/game/engine";
import { projectEvents, projectPrivate, projectPublic } from "@/lib/game/projections";
import { seededRng } from "@/lib/game/shuffle";
import type { GameState } from "@/lib/game/types";
import { P, SYSTEM } from "./helpers";

const LEVELS: BotLevel[] = ["easy", "normal", "hard"];

/** Plays a whole match between bots; returns the final state and the phases seen. */
function botMatch(levels: BotLevel[], seed: number) {
  const r = seededRng(seed);
  let s: GameState = createMatch(levels.map((_, i) => ({ id: `b${i}`, name: `Bot ${i}` })), r, 200).state;
  const memory: Record<string, BotMemory> = Object.fromEntries(levels.map((_, i) => [`b${i}`, emptyMemory()]));
  const phases = new Set<string>();
  let steps = 0;
  while (s.phase !== "MATCH_FINISHED") {
    if (++steps > 20000) throw new Error("bots looped");
    phases.add(s.phase);
    if (s.phase === "ROUND_FINISHED") {
      const res = applyAction(s, SYSTEM, { type: "START_NEXT_ROUND" }, r);
      if (!res.ok) throw new Error(res.code);
      s = res.state;
      continue;
    }
    // Non-actors may act first (UNO catches), then the actor must act.
    const actor = `b${actorIndex(s)}`;
    const order = [...levels.keys()].map((i) => `b${i}`).sort((a) => (a === actor ? 1 : -1));
    let applied = false;
    for (const id of order) {
      const level = levels[Number(id.slice(1))];
      const action = botAction(s, id, level, memory[id], r);
      if (!action) {
        if (id === actor) throw new Error(`actor ${id} returned no action in ${s.phase}`);
        continue;
      }
      const res = applyAction(s, P(id), action, r);
      if (!res.ok) throw new Error(`${level} bot sent invalid ${action.type}: ${res.code}`);
      for (const b of Object.keys(memory)) memory[b] = observe(memory[b], projectEvents(res.events, b), s.activeColor);
      s = res.state;
      assertInvariants(s);
      applied = true;
      break;
    }
    expect(applied).toBe(true);
  }
  return { s, phases };
}

describe("bots", () => {
  it.each(LEVELS)("%s bots complete full matches with only valid actions", (level) => {
    for (let seed = 1; seed <= 6; seed++) {
      const { s } = botMatch(Array(2 + (seed % 5)).fill(level), seed * 31);
      expect(s.winnerId).not.toBeNull();
    }
  });

  it("mixed levels handle every phase", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 25; seed++) for (const p of botMatch(["easy", "normal", "hard", "hard"], seed).phases) seen.add(p);
    for (const p of ["AWAITING_ACTION", "AWAITING_DRAWN_CARD_DECISION", "AWAITING_DRAW_FOUR_RESPONSE", "ROUND_FINISHED"]) expect(seen).toContain(p);
  });

  it("hard bots beat easy bots more often than not", () => {
    let hardWins = 0;
    for (let seed = 1; seed <= 30; seed++) if (botMatch(["hard", "easy"], seed * 13).s.winnerId === "b0") hardWins++;
    expect(hardWins).toBeGreaterThan(15);
  });

  it("deciders never receive another player's hand or the draw pile", () => {
    const r = seededRng(3);
    const { state } = createMatch([{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }], r);
    const hidden = new Set([...state.drawPile, ...state.players[1].hand, ...state.players[2].hand].map((c) => c.id));
    for (const level of LEVELS) {
      let seen = "";
      const spy = BOT_DECIDERS[level];
      BOT_DECIDERS[level] = (input) => {
        seen = JSON.stringify(input);
        return spy(input);
      };
      botAction(state, "a", level, emptyMemory(), r);
      BOT_DECIDERS[level] = spy;
      expect(seen.length).toBeGreaterThan(0);
      for (const id of hidden) expect(seen).not.toContain(`"${id}"`);
      expect(seen).not.toContain("evidence");
    }
  });

  it("public projection hides hands, pile order and challenge evidence", () => {
    const r = seededRng(8);
    const { state } = createMatch([{ id: "a", name: "A" }, { id: "b", name: "B" }], r);
    const pub = JSON.stringify(projectPublic(state));
    for (const c of [...state.drawPile, ...state.players.flatMap((p) => p.hand)]) expect(pub).not.toContain(`"${c.id}"`);
    expect(projectPrivate(state, "a")!.hand).toEqual(state.players[0].hand);
    expect(projectPrivate(state, "zzz")).toBeNull();
  });
});
