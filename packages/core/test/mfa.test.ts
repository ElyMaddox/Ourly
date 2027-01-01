import { describe, expect, it } from "vitest";
import { cleanMfaCode, needsMfaCode, nextFactorName, tokenAal } from "../src";

/** A token shaped like Supabase's: UTF-8 JSON in unpadded base64url. */
function token(payload: object): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return `h.${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.s`;
}
const verified = [{ status: "verified" }];

describe("two-step sign-in", () => {
  it("reads the level from a token of any length and with non-ASCII claims", () => {
    for (const name of ["", "a", "ab", "Zoë ÿ?>"]) {
      expect(tokenAal(token({ aal: "aal2", name }))).toBe("aal2");
      expect(tokenAal(token({ aal: "aal1", name }))).toBe("aal1");
    }
  });
  it("treats a missing level or a broken token as password only", () => {
    expect(tokenAal(token({}))).toBe("aal1");
    expect(tokenAal("nope")).toBe("aal1");
  });
  it("asks for a code only when a verified authenticator hasn't been used", () => {
    expect(needsMfaCode(token({ aal: "aal1" }), verified)).toBe(true);
    expect(needsMfaCode(token({ aal: "aal2" }), verified)).toBe(false);
    expect(needsMfaCode(token({ aal: "aal1" }), [{ status: "unverified" }])).toBe(false);
    expect(needsMfaCode(token({ aal: "aal1" }), undefined)).toBe(false);
  });
  it("cleans typed codes", () => {
    expect(cleanMfaCode(" 123 456 ")).toBe("123456");
    expect(cleanMfaCode("12345678")).toBe("123456");
  });
  it("picks an unused name", () => {
    expect(nextFactorName([])).toBe("Authenticator 1");
    expect(nextFactorName(["Authenticator 1", undefined, "Authenticator 3"])).toBe("Authenticator 2");
  });
});
