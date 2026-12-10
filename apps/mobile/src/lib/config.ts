import Constants from "expo-constants";

interface Extra {
  supabaseUrl: string;
  supabasePublishableKey: string;
  appGroup: string;
  webUrl: string;
}

const extra = (Constants.expoConfig?.extra ?? {}) as Partial<Extra>;

/** Public settings from app.json "extra". EXPO_PUBLIC_* env vars win when set. */
export const config: Extra = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || extra.supabaseUrl || "",
  supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || extra.supabasePublishableKey || "",
  appGroup: extra.appGroup || "group.com.elymaddox.ourly",
  webUrl: extra.webUrl || "https://ourly-jade.vercel.app",
};
