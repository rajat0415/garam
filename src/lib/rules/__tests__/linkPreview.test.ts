import { describe, expect, it } from "vitest";
import { isMutationAllowed, assertMutationAllowed } from "@/lib/rules/linkPreviewGuard";

describe("WhatsApp link previews must never mutate core state", () => {
  it("GET (what a preview fetch uses) is never allowed to mutate", () => {
    expect(isMutationAllowed("GET")).toBe(false);
  });

  it("only POST (an explicit button tap) is allowed to mutate", () => {
    expect(isMutationAllowed("POST")).toBe(true);
    expect(isMutationAllowed("PUT")).toBe(false);
    expect(isMutationAllowed("PATCH")).toBe(false);
    expect(isMutationAllowed("DELETE")).toBe(false);
  });

  it("assertMutationAllowed throws for GET so a route handler fails closed", () => {
    expect(() => assertMutationAllowed("GET")).toThrow(/POST/);
    expect(() => assertMutationAllowed("POST")).not.toThrow();
  });
});
