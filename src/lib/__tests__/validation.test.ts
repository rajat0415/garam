import { describe, expect, it } from "vitest";
import { nicknameSchema, containsBlockedWord } from "@/lib/validation";

describe("nickname validation", () => {
  it("accepts a normal nickname", () => {
    expect(nicknameSchema.safeParse("Rajat T").success).toBe(true);
  });

  it("rejects an abusive nickname", () => {
    expect(containsBlockedWord("f u c k you")).toBe(true);
    expect(nicknameSchema.safeParse("fuckyou").success).toBe(false);
  });

  it("rejects nicknames reserved for staff impersonation", () => {
    expect(nicknameSchema.safeParse("admin").success).toBe(false);
  });

  it("rejects too-short or too-long nicknames", () => {
    expect(nicknameSchema.safeParse("a").success).toBe(false);
    expect(nicknameSchema.safeParse("a".repeat(25)).success).toBe(false);
  });
});
