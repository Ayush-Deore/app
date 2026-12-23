import { describe, expect, it } from "vitest";
import {
  buildTotpUri,
  generateTotpCode,
  generateTotpSecret,
  verifyTotpCode,
} from "@/lib/auth/totp";

describe("TOTP MFA engine (Slice 7)", () => {
  it("generates a Base32 secret and verifies valid 6-digit codes within +-1 window", () => {
    const secret = generateTotpSecret();
    expect(secret.length).toBeGreaterThanOrEqual(24);

    const now = 1_700_000_000_000;
    const currentCode = generateTotpCode(secret, now);
    expect(currentCode).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, currentCode, now)).toBe(true);
    expect(verifyTotpCode(secret, currentCode, now + 30_000)).toBe(true);
    expect(verifyTotpCode(secret, currentCode, now + 90_000)).toBe(false);
    expect(verifyTotpCode(secret, "000000", now)).toBe(false);
  });

  it("builds a standard otpauth URI", () => {
    const uri = buildTotpUri("owner@layersdeep.local", "JBSWY3DPEHPK3PXP");
    expect(uri).toContain("otpauth://totp/Layersdeep%3Aowner%40layersdeep.local");
    expect(uri).toContain("secret=JBSWY3DPEHPK3PXP");
  });
});
