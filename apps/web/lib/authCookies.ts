import {
  combineChunks, createChunks, isChunkLike, parse, serialize,
  stringFromBase64URL, stringToBase64URL,
} from "@supabase/ssr";

/**
 * How long a signed-in browser stays signed in without opening Ourly. The
 * cookie is rewritten every time the session refreshes (about hourly while the
 * app is open, and on any page load once the access token has expired), so
 * anyone who uses the app at least once a month never has to sign in again.
 */
export const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60;

export const AUTH_COOKIE_OPTIONS = {
  path: "/",
  sameSite: "lax" as const,
  maxAge: SESSION_MAX_AGE_SEC,
};

const PREFIX = "base64-";

const inBrowser = () => typeof document !== "undefined";

function readCookies(): Record<string, string | undefined> {
  return inBrowser() ? parse(document.cookie) : {};
}

function writeCookie(name: string, value: string, maxAge: number) {
  if (!inBrowser()) return;
  document.cookie = serialize(name, value, {
    ...AUTH_COOKIE_OPTIONS,
    maxAge,
    secure: window.location.protocol === "https:",
  });
}

/** Expire the cookie for `key` and every chunk of it (`key.0`, `key.1`, …). */
function removeAll(key: string) {
  for (const name of Object.keys(readCookies())) {
    if (isChunkLike(name, key)) writeCookie(name, "", 0);
  }
}

/**
 * Supabase auth storage that keeps the session in first-party cookies, in the
 * same format `@supabase/ssr` reads, so `proxy.ts` can refresh it server-side.
 * Mobile browsers drop or cap script-only storage (localStorage) far more
 * eagerly than cookies, especially cookies refreshed by the server.
 *
 * We keep supabase-js's own client (not `createBrowserClient`) so sign-up
 * confirmation and password-reset links keep the implicit flow and work when
 * opened in a different browser than the one that asked for them.
 */
export const cookieAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    const jar = readCookies();
    const raw = await combineChunks(key, (n) => jar[n]);
    if (raw) {
      if (!raw.startsWith(PREFIX)) return raw;
      try { return stringFromBase64URL(raw.slice(PREFIX.length)); } catch { return null; }
    }
    // Sessions saved before the switch to cookies lived in localStorage;
    // hand that one back once so nobody gets signed out by this change.
    if (!inBrowser()) return null;
    let legacy: string | null = null;
    try { legacy = window.localStorage.getItem(key); } catch { return null; }
    if (legacy) await cookieAuthStorage.setItem(key, legacy);
    return legacy;
  },
  async setItem(key: string, value: string): Promise<void> {
    removeAll(key);
    for (const c of createChunks(key, PREFIX + stringToBase64URL(value))) {
      writeCookie(c.name, c.value, SESSION_MAX_AGE_SEC);
    }
    if (inBrowser()) try { window.localStorage.removeItem(key); } catch { /* storage blocked */ }
  },
  async removeItem(key: string): Promise<void> {
    removeAll(key);
    if (inBrowser()) try { window.localStorage.removeItem(key); } catch { /* storage blocked */ }
  },
};
