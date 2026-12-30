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

export const jodiEnterSchema = z.object({
  area: areaSchema,
  vsComputer: z.boolean().optional(),
  botDifficulty: z.enum(["easy", "medium", "hard"]).optional(),
});

export const jodiFlipSchema = z.object({
  index: z.number().int().min(0).max(47),
});
