import { describe, expect, it } from "vitest";

import {
  generateOpaqueToken,
  hasOpaqueTokenShape,
  hashOpaqueToken,
  normalizeEmail,
} from "@/modules/auth/token";
import { safeRelativeCallbackUrl } from "@/lib/auth/redirect";

describe("invitation and auth token utilities", () => {
  it("generates high-entropy opaque tokens with a fixed URL-safe shape", () => {
    const first = generateOpaqueToken();
    const second = generateOpaqueToken();

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
    expect(hasOpaqueTokenShape(first)).toBe(true);
    expect(hasOpaqueTokenShape("short-token")).toBe(false);
  });

  it("hashes tokens deterministically as 64 lowercase hex characters", () => {
    const token = generateOpaqueToken();
    const hash = hashOpaqueToken(token);

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashOpaqueToken(token)).toBe(hash);
    expect(hash).not.toContain(token);
  });

  it("normalizes email case, Unicode lookalikes, and surrounding spaces", () => {
    expect(normalizeEmail("  Ｕser＠Example.COM ")).toBe("user@example.com");
  });

  it("rejects external or malformed callback targets", () => {
    expect(safeRelativeCallbackUrl("/workspaces/team-a")).toBe(
      "/workspaces/team-a",
    );
    expect(safeRelativeCallbackUrl("https://evil.example/steal")).toBe(
      "/workspaces",
    );
    expect(safeRelativeCallbackUrl("//evil.example/steal")).toBe("/workspaces");
    expect(safeRelativeCallbackUrl("/\\evil.example")).toBe("/workspaces");
    expect(safeRelativeCallbackUrl(null, "/")).toBe("/");
  });
});
