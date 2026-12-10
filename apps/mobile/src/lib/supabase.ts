import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Database, OurlyClient } from "@ourly/data";
import { createClient } from "@supabase/supabase-js";
import { AppState } from "react-native";
import { config } from "./config";

/**
 * One Supabase client for the app. The session is kept in AsyncStorage so you
 * stay signed in between launches; tokens refresh while the app is in front.
 */
export const supabase: OurlyClient = createClient<Database>(config.supabaseUrl, config.supabasePublishableKey, {
  auth: {
    storage: AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

// Supabase can't run timers while iOS has the app suspended, so refresh on resume.
AppState.addEventListener("change", (state) => {
  if (state === "active") supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
