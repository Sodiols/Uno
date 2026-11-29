import { z } from "zod";
import type { GameAction } from "./types";

export const colorSchema = z.enum(["red", "yellow", "green", "blue"]);
const cardId = z.string().regex(/^(red|yellow|green|blue)-[a-z0-9-]+-\d$|^wild(-draw-four)?-\d$/).max(32);

/** Actions a client may send. HANDLE_TURN_TIMEOUT is deliberately absent: only the server issues it. */
export const clientActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("PLAY_CARD"), cardId, chosenColor: colorSchema.optional(), declareUno: z.boolean().optional() }),
  z.object({ type: z.literal("DRAW_CARD") }),
  z.object({ type: z.literal("PASS_DRAWN_CARD") }),
  z.object({ type: z.literal("CHOOSE_COLOR"), color: colorSchema }),
  z.object({ type: z.literal("DECLARE_UNO") }),
  z.object({ type: z.literal("CATCH_UNO"), targetId: z.string().min(1).max(64) }),
  z.object({ type: z.literal("ACCEPT_DRAW_FOUR") }),
  z.object({ type: z.literal("CHALLENGE_DRAW_FOUR") }),
  z.object({ type: z.literal("START_NEXT_ROUND") }),
  z.object({ type: z.literal("LEAVE_GAME") }),
]) satisfies z.ZodType<GameAction>;

export const actionRequestSchema = z.object({
  actionId: z.uuid(),
  expectedVersion: z.number().int().positive(),
  action: clientActionSchema,
});
export type ActionRequest = z.infer<typeof actionRequestSchema>;
