import { describe, expect, it } from "vitest";
import { normalizeAreaKey } from "@/lib/rules/area";

describe("normalizeAreaKey", () => {
  it("folds case, punctuation, and whitespace variations to the same key", () => {
    expect(normalizeAreaKey("Bandra West, Mumbai")).toBe(normalizeAreaKey("bandra west,  mumbai"));
    expect(normalizeAreaKey(" Koramangala ")).toBe(normalizeAreaKey("koramangala"));
  });

  it("treats different areas as different keys", () => {
    expect(normalizeAreaKey("Bandra, Mumbai")).not.toBe(normalizeAreaKey("Andheri, Mumbai"));
  });

  it("strips diacritics", () => {
    expect(normalizeAreaKey("São Paulo")).toBe(normalizeAreaKey("Sao Paulo"));
  });
});
