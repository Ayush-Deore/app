import { describe, expect, it } from "vitest";
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "@/lib/auth/crypto";

describe("auth crypto helpers", () => {
  it("hashes and verifies passwords correctly", async () => {
    const hash = await hashPassword("SecurePass!2026");
    expect(hash).toContain(":");
    expect(await verifyPassword("SecurePass!2026", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash)).toBe(false);
  });

  it("generates distinct opaque tokens and deterministic SHA-256 hashes", () => {
    const t1 = generateOpaqueToken();
    const t2 = generateOpaqueToken();
    expect(t1).not.toBe(t2);
    expect(hashToken(t1)).toBe(hashToken(t1));
    expect(hashToken(t1)).not.toBe(t1);
    expect(hashToken(t1)).toHaveLength(64);
  });
});

