"use client";
import { createClient } from "@supabase/supabase-js";
import type { Database, OurlyClient } from "@ourly/data";
import { cookieAuthStorage } from "./authCookies";

let client: OurlyClient | null = null;

/** One browser Supabase client for the whole app. The session lives in cookies (see authCookies.ts). */
export function getSupabase(): OurlyClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local");
    client = createClient<Database>(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: cookieAuthStorage,
      },
    });
  }
  return client;
}
