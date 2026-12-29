import { describe, expect, it } from "vitest";
import { normalizeNicknameKey } from "@/lib/rules/nickname";

describe("normalizeNicknameKey", () => {
  it("matches names that differ only in case or surrounding whitespace", () => {
    expect(normalizeNicknameKey("Rajat")).toBe(normalizeNicknameKey("rajat"));
    expect(normalizeNicknameKey("  Rajat  ")).toBe(normalizeNicknameKey("Rajat"));
  });

  it("treats different names as different keys", () => {
    expect(normalizeNicknameKey("Rajat")).not.toBe(normalizeNicknameKey("Priya"));
  });
});
