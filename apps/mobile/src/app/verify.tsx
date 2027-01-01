/** The second step of signing in: a code from the person's authenticator app. */
import { cleanMfaCode } from "@ourly/core";
import { verifyMfaCode } from "@ourly/data";
import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Card, Field, Text, Title } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { useColors } from "@/lib/theme";

export default function Verify() {
  const c = useColors();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      // On success the auth listener swaps to the app.
      await verifyMfaCode(supabase, code);
    } catch (e) {
      setCode("");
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
            <Title>Enter your code</Title>
            <Text tone="muted">Open your authenticator app and type the six-digit code for Ourly.</Text>
          </View>
          <Card style={{ padding: 18, gap: 14 }}>
            <Field
              placeholder="123456"
              accessibilityLabel="Six-digit code"
              value={code}
              onChangeText={(v) => setCode(cleanMfaCode(v))}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              autoFocus
            />
            {message && <Text size={14} tone="muted">{message}</Text>}
            <Button title="Continue" onPress={submit} busy={busy} disabled={code.length !== 6} />
            <Button kind="plain" title="Use a different account" onPress={() => void supabase.auth.signOut({ scope: "local" })} />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
