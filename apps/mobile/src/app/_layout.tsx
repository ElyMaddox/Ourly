import { BricolageGrotesque_600SemiBold } from "@expo-google-fonts/bricolage-grotesque/600SemiBold";
import { BricolageGrotesque_700Bold } from "@expo-google-fonts/bricolage-grotesque/700Bold";
import { Figtree_400Regular } from "@expo-google-fonts/figtree/400Regular";
import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { Figtree_600SemiBold } from "@expo-google-fonts/figtree/600SemiBold";
import { Figtree_700Bold } from "@expo-google-fonts/figtree/700Bold";
import { OurlyProvider, useProfile } from "@ourly/data";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AuthProvider, useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { ThemeProvider, useTheme } from "@/lib/theme";

void SplashScreen.preventAutoHideAsync();

// React Query refetches when the app comes back to the front, like a browser tab regaining focus.
focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener("change", (s) => handleFocus(s === "active"));
  return () => sub.remove();
});

function Themed({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const profile = useProfile();
  return <ThemeProvider themeKey={session ? profile.data?.theme : null}>{children}</ThemeProvider>;
}

function Navigator() {
  const { session, needsCode, loading } = useAuth();
  const theme = useTheme();
  const c = theme.colors;
  useEffect(() => {
    if (!loading) void SplashScreen.hideAsync();
  }, [loading]);
  if (loading) return null;
  const signedIn = !!session && !needsCode;
  return (
    <>
      <StatusBar style={theme.dark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: c.bg },
          headerStyle: { backgroundColor: c.surface },
          headerTintColor: c.accent,
          headerTitleStyle: { color: c.ink, fontFamily: "Figtree_600SemiBold" },
        }}
      >
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="item" options={{ presentation: "modal" }} />
          <Stack.Screen name="family" options={{ headerShown: true, title: "Family", headerBackTitle: "Settings" }} />
          <Stack.Screen name="join/[code]" options={{ headerShown: true, title: "Join a family" }} />
          <Stack.Screen name="gym/workout" options={{ headerShown: true, title: "Workout", headerBackTitle: "Gym" }} />
        </Stack.Protected>
        <Stack.Protected guard={needsCode}>
          <Stack.Screen name="verify" />
        </Stack.Protected>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="login" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
  });
  const [qc] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
  );
  if (!fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={qc}>
        <OurlyProvider client={supabase}>
          <AuthProvider>
            <Themed>
              <Navigator />
            </Themed>
          </AuthProvider>
        </OurlyProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
