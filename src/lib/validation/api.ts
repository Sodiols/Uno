import { z } from "zod";

export const botLevel = z.enum(["easy", "normal", "hard"]);
export const gameMode = z.enum(["classic", "no-mercy"]).default("classic");
export const avatarKey = z.string().regex(/^(red|yellow|green|blue)-(oval|ring|split)$/);
export const displayName = z.string().trim().min(1).max(24);

export const createRoomSchema = z.object({
  capacity: z.number().int().min(2).max(10),
  allowSpectators: z.boolean(),
  bots: z.array(botLevel).max(9),
  mode: gameMode,
});

export const joinRoomSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-HJ-NP-Z2-9]{6}$/, "Room codes are 6 letters and digits."),
  spectate: z.boolean().optional(),
});

export const roomOpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("ready"), ready: z.boolean() }),
  z.object({ op: z.literal("add_bot"), level: botLevel }),
  z.object({ op: z.literal("bot_level"), memberId: z.uuid(), level: botLevel }),
  z.object({ op: z.literal("remove"), memberId: z.uuid() }),
  z.object({ op: z.literal("transfer_host"), userId: z.uuid() }),
  z.object({ op: z.literal("options"), capacity: z.number().int().min(2).max(10), allowSpectators: z.boolean(), mode: gameMode.optional() }),
  z.object({ op: z.literal("leave") }),
  z.object({ op: z.literal("heartbeat") }),
  z.object({ op: z.literal("prune") }),
  z.object({ op: z.literal("start") }),
]);

export const matchmakingSchema = z.object({ count: z.number().int().min(2).max(6), mode: gameMode });

export const offlineResultSchema = z.object({
  matchId: z.uuid(),
  result: z.enum(["win", "loss"]),
  points: z.number().int().min(0).max(100000),
  roundsWon: z.number().int().min(0).max(1000),
});

export const profileSchema = z.object({ displayName, avatar: avatarKey });
export const emailSchema = z.email("Enter a valid email address.");
export const passwordSchema = z.string().min(8, "Use at least 8 characters.").max(72);
