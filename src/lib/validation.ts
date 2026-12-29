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

export const groupNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .refine((v) => !containsBlockedWord(v), "Group name not allowed");

export const createGroupSchema = z.object({
  name: groupNameSchema,
  area: areaSchema,
  nickname: nicknameSchema,
});

export const joinGroupSchema = z.object({
  inviteCode: z.string().trim().min(4).max(64),
  nickname: nicknameSchema,
  area: areaSchema,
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
