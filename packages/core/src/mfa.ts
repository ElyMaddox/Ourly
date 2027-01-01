/** Two-step sign-in: decides whether a signed-in session still owes a code from an authenticator app. */

interface FactorLike {
  status: string;
}

/**
 * The assurance level in a Supabase access token: "aal2" once a code was entered, otherwise "aal1".
 * Only reads the token. On a server, check the token with Supabase first.
 */
export function tokenAal(accessToken: string): "aal1" | "aal2" {
  try {
    const part = accessToken.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "="))) as { aal?: unknown };
    return payload.aal === "aal2" ? "aal2" : "aal1";
  } catch {
    return "aal1";
  }
}

/** True when the account has a working authenticator but this session only gave a password. */
export function needsMfaCode(accessToken: string, factors: readonly FactorLike[] | null | undefined): boolean {
  return !!factors?.some((f) => f.status === "verified") && tokenAal(accessToken) !== "aal2";
}

/** What someone typed or pasted ("123 456"), as up to six digits. */
export function cleanMfaCode(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 6);
}

/** Names must be unique per account, so number them: "Authenticator 1", "Authenticator 2"... */
export function nextFactorName(taken: readonly (string | null | undefined)[]): string {
  let n = 1;
  while (taken.includes(`Authenticator ${n}`)) n += 1;
  return `Authenticator ${n}`;
}
