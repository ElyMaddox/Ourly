import { localTimeZone } from "@ourly/core";
import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Card, Field, Segmented, Text, Title } from "@/components/ui";
import { config } from "@/lib/config";
import { supabase } from "@/lib/supabase";
import { useColors } from "@/lib/theme";

type Mode = "signin" | "signup" | "forgot";

export default function Login() {
  const c = useColors();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setMessage(null);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${config.webUrl}/reset-password`,
        });
        setMessage(error ? error.message : "If that email has an account, a reset link is on its way.");
      } else if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) setMessage(error.message);
        // On success the auth listener swaps to the app.
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: name.trim(), time_zone: localTimeZone() },
            emailRedirectTo: `${config.webUrl}/calendar`,
          },
        });
        if (error) setMessage(error.message);
        else if (!data.session) setMessage("Check your email to confirm your account, then sign in here.");
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24 }} keyboardShouldPersistTaps="handled">
          <View style={{ marginBottom: 24 }}>
            <Title style={{ fontSize: 40 }}>Ourly</Title>
            <Text tone="muted">Calendar and to-dos for the whole family.</Text>
          </View>
          <Card style={{ padding: 18, gap: 14 }}>
            {mode !== "forgot" && (
              <Segmented
                value={mode}
                onChange={(m) => {
                  setMode(m);
                  setMessage(null);
                }}
                options={[
                  { value: "signin", label: "Sign in" },
                  { value: "signup", label: "Create account" },
                ]}
              />
            )}
            {mode === "forgot" && <Text weight="semibold" size={17}>Reset your password</Text>}
            {mode === "signup" && (
              <Field placeholder="Your name" value={name} onChangeText={setName} textContentType="name" autoComplete="name" />
            )}
            <Field
              placeholder="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              autoComplete="email"
            />
            {mode !== "forgot" && (
              <Field
                placeholder="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                textContentType={mode === "signup" ? "newPassword" : "password"}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                onSubmitEditing={submit}
                returnKeyType="go"
              />
            )}
            {message && <Text size={14} tone="muted">{message}</Text>}
            <Button
              title={mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
              onPress={submit}
              busy={busy}
              disabled={!email.trim() || (mode !== "forgot" && !password) || (mode === "signup" && !name.trim())}
            />
            <Button
              kind="plain"
              title={mode === "forgot" ? "Back to sign in" : "Forgot password?"}
              onPress={() => {
                setMode(mode === "forgot" ? "signin" : "forgot");
                setMessage(null);
              }}
            />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
