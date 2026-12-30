import { z } from "zod";

// Minimal, dependency-free bad-word filter. Extend as needed; kept server-side only.
const BLOCKED_SUBSTRINGS = [
  "fuck",
  "shit",
  "bitch",
  "cunt",
  "nigger",
  "chink",
  "retard",
  "rape",
  "admin",
  "moderator",
  "bomb",
  "explos",
];

export function containsBlockedWord(value: string): boolean {
  const lower = value.toLowerCase().replace(/[^a-z0-9]/g, "");
  return BLOCKED_SUBSTRINGS.some((bad) => lower.includes(bad));
}

export const nicknameSchema = z
  .string()
  .trim()
  .min(2, "Nickname must be at least 2 characters")
  .max(20, "Nickname must be at most 20 characters")
  .regex(/^[\p{L}\p{N} _.-]+$/u, "Nickname has unsupported characters")
  .refine((v) => !containsBlockedWord(v), "Nickname not allowed");

export const areaSchema = z
  .string()
  .trim()
  .min(2, "Area must be at least 2 characters")
  .max(40, "Area must be at most 40 characters")
  .refine((v) => !containsBlockedWord(v), "Area not allowed");

export const joinByAreaSchema = z.object({
  area: areaSchema,
});

export const nicknameBodySchema = z.object({
  nickname: nicknameSchema,
});

export const takeCoreSchema = z.object({
  groupId: z.string().min(1),
  passToken: z.string().optional(),
});

export const letGoSchema = z.object({
  groupId: z.string().min(1),
});

export const passCoreSchema = z.object({
  groupId: z.string().min(1),
});

export const leaveGroupSchema = z.object({
  groupId: z.string().min(1),
});

export const c4MoveSchema = z.object({
  col: z.number().int().min(0).max(6),
  // Lets the HTTP fallback route dedupe against a move the WebSocket path
  // already applied (or vice versa) -- see submitMove's seenMoveIds.
  moveId: z.string().min(1).max(64),
});

export const jodiFlipSchema = z.object({
  position: z.number().int().min(0).max(47),
  // Lets the HTTP fallback route dedupe against a flip the WebSocket path
  // already applied (or vice versa) -- see submitFlip's seenMoveIds.
  moveId: z.string().min(1).max(64),
  // The room version the client had on screen when it sent this flip --
  // lets the room reject a flip based on stale client state instead of
  // silently applying it against board state the client hasn't seen yet.
  version: z.number().int().min(0).optional(),
});

export const paanchGuessSchema = z.object({
  word: z
    .string()
    .trim()
    .length(5)
    .regex(/^[a-zA-Z]+$/, "Guess must be 5 letters"),
  // Lets the HTTP fallback route dedupe against a guess the WebSocket path
  // already applied (or vice versa) -- same shape as c4MoveSchema/jodiFlipSchema.
  guessId: z.string().min(1).max(64),
});
