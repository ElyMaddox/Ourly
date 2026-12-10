import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_OPTIONS } from "@/lib/authCookies";

/**
 * Keeps the Supabase session cookie fresh. When the access token in the
 * cookie has expired, this refreshes it and sends the new session back as a
 * server-set cookie, which iOS Safari keeps far longer than anything a script
 * writes. A still-valid token costs no network call.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  let response = NextResponse.next({ request });
  if (!url || !key) return response;
  // In-app navigations (RSC fetches and prefetches) come from a running page
  // whose own client keeps the session fresh; refreshing here too would race it.
  if (request.headers.has("rsc") || request.headers.has("next-router-prefetch")) return response;

  const supabase = createServerClient(url, key, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies, headers) {
        for (const { name, value } of cookies) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookies) response.cookies.set(name, value, options);
        for (const [h, v] of Object.entries(headers ?? {})) response.headers.set(h, v);
      },
    },
  });
  try {
    // Reads the cookie; only calls Supabase when the access token has expired.
    await supabase.auth.getSession();
  } catch {
    // Network trouble: leave the cookie alone and let the browser retry.
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.webmanifest|sw.js|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|xml|json)$).*)"],
};
