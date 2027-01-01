/** Two-step sign-in with an authenticator app (Supabase Auth TOTP). The database enforces it; see the mfa migration. */
import { needsMfaCode, nextFactorName } from "@ourly/core";
import type { Session } from "@supabase/supabase-js";
import type { OurlyClient } from "./api";

export interface MfaFactor {
  id: string;
  name: string;
  createdAt: string;
}

export interface MfaEnrollment {
  factorId: string;
  /** Data URL of the QR code. */
  qr: string;
  /** The same key as text, for typing in. */
  secret: string;
  /** otpauth:// link that opens an authenticator app on this device. */
  uri: string;
}

/** True when this session must enter a code before it can see anything. */
export function sessionNeedsCode(session: Session | null): boolean {
  return !!session && needsMfaCode(session.access_token, session.user.factors);
}

async function allFactors(sb: OurlyClient) {
  const { data, error } = await sb.auth.mfa.listFactors();
  if (error) throw error;
  return data.all.filter((f) => f.factor_type === "totp");
}

/** Authenticators that are set up and working. */
export async function listMfaFactors(sb: OurlyClient): Promise<MfaFactor[]> {
  return (await allFactors(sb))
    .filter((f) => f.status === "verified")
    .map((f) => ({ id: f.id, name: f.friendly_name || "Authenticator", createdAt: f.created_at }));
}

/** Start adding an authenticator. It does nothing until confirmMfaEnrollment gets a code from it. */
export async function startMfaEnrollment(sb: OurlyClient): Promise<MfaEnrollment> {
  const factors = await allFactors(sb);
  // Left over from a setup that was never finished.
  for (const f of factors.filter((x) => x.status !== "verified")) await removeFactor(sb, f.id);
  const names = factors.filter((f) => f.status === "verified").map((f) => f.friendly_name);
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", issuer: "Ourly", friendlyName: nextFactorName(names) });
  if (error) throw error;
  // Supabase hands back raw SVG after the comma; encode it so it is a valid URL everywhere.
  const svg = data.totp.qr_code.slice(data.totp.qr_code.indexOf(",") + 1);
  return {
    factorId: data.id,
    qr: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    secret: data.totp.secret,
    uri: data.totp.uri,
  };
}

const WRONG_CODE = "That code didn't work. Enter the newest code from your app.";

/** Turns the new authenticator on. Supabase signs out this account's other password-only sessions. */
export async function confirmMfaEnrollment(sb: OurlyClient, factorId: string, code: string): Promise<void> {
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw error.code === "mfa_verification_failed" ? new Error(WRONG_CODE) : error;
}

/** The sign-in step: accepts a code from any of the account's authenticators. */
export async function verifyMfaCode(sb: OurlyClient, code: string): Promise<void> {
  const factors = await listMfaFactors(sb);
  if (!factors.length) {
    // Two-step sign-in was turned off since this session began; a fresh session won't ask.
    const { error } = await sb.auth.refreshSession();
    if (error) throw error;
    return;
  }
  for (const f of factors) {
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code });
    if (!error) return;
    if (error.code !== "mfa_verification_failed") throw error;
  }
  throw new Error(WRONG_CODE);
}

async function removeFactor(sb: OurlyClient, factorId: string): Promise<void> {
  const { error } = await sb.auth.mfa.unenroll({ factorId });
  if (error) throw error;
}

/** Remove an authenticator (or cancel an unfinished one). Removing the last one turns two-step sign-in off. */
export async function removeMfaFactor(sb: OurlyClient, factorId: string): Promise<void> {
  await removeFactor(sb, factorId);
  // The stored session still lists the old factor until it refreshes.
  await sb.auth.refreshSession();
}
