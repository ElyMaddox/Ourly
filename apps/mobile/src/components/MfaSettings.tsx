/** Two-step sign-in, same as the website: set up, add a backup, remove. */
import { cleanMfaCode } from "@ourly/core";
import { confirmMfaEnrollment, listMfaFactors, removeMfaFactor, startMfaEnrollment, useClient, type MfaEnrollment, type MfaFactor } from "@ourly/data";
import * as Linking from "expo-linking";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Button, Card, Divider, Field, Row, SectionLabel, Text } from "@/components/ui";
import { success } from "@/lib/haptics";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function MfaSettings() {
  const sb = useClient();
  const [factors, setFactors] = useState<MfaFactor[] | null>(null);
  const [setup, setSetup] = useState<MfaEnrollment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => setFactors(await listMfaFactors(sb)), [sb]);
  useEffect(() => {
    load().catch((e: unknown) => setError(message(e)));
  }, [load]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const on = !!factors?.length;
  const last = factors?.length === 1;

  return (
    <View>
      <SectionLabel>Two-step sign-in</SectionLabel>
      <Text tone="muted" size={13} style={{ marginBottom: 8 }}>
        {on
          ? "On. Signing in takes your password and a code from your authenticator app."
          : "Ask for a code from an authenticator app, as well as your password, when you sign in."}
        {last ? " Add a second authenticator on another device: if you lose your only one, you can't sign in until it's removed in Supabase." : ""}
      </Text>
      <Card>
        {factors?.map((f) => (
          <View key={f.id}>
            <Row>
              <View style={{ flex: 1 }}>
                <Text weight="medium">{f.name}</Text>
                <Text tone="muted" size={12}>added {new Date(f.createdAt).toLocaleDateString()}</Text>
              </View>
              <Pressable
                hitSlop={8}
                disabled={busy}
                onPress={() =>
                  Alert.alert(last ? "Turn off two-step sign-in?" : `Remove ${f.name}?`, undefined, [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: last ? "Turn off" : "Remove",
                      style: "destructive",
                      onPress: () => void run(async () => { await removeMfaFactor(sb, f.id); await load(); }),
                    },
                  ])
                }
              >
                <Text size={13} tone="danger">{last ? "Turn off" : "Remove"}</Text>
              </Pressable>
            </Row>
            <Divider />
          </View>
        ))}
        <View style={{ padding: 14, gap: 10 }}>
          {error && <Text size={14} tone="danger">{error}</Text>}
          {setup ? (
            <>
              <Text size={14}>1. Add Ourly to an authenticator app, such as Apple Passwords, Google Authenticator or 1Password.</Text>
              <Button
                kind="secondary"
                title="Open in my authenticator app"
                onPress={() => void Linking.openURL(setup.uri).catch(() => setError("No app on this phone opened the link. Copy the key below into your authenticator app."))}
              />
              <Text size={14} tone="muted">Or press and hold this key to copy it into the app:</Text>
              <Text size={14} weight="semibold" selectable>{setup.secret}</Text>
              <Text size={14}>2. Enter the code it shows.</Text>
              <Field
                placeholder="123456"
                accessibilityLabel="Six-digit code"
                value={code}
                onChangeText={(v) => setCode(cleanMfaCode(v))}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
              />
              <Button
                title={on ? "Add authenticator" : "Turn on"}
                busy={busy}
                disabled={code.length !== 6}
                onPress={() =>
                  void run(async () => {
                    await confirmMfaEnrollment(sb, setup.factorId, code);
                    success();
                    setSetup(null);
                    await load();
                  }).finally(() => setCode(""))
                }
              />
              <Button
                kind="plain"
                title="Cancel"
                disabled={busy}
                onPress={() => {
                  const { factorId } = setup;
                  setSetup(null);
                  setCode("");
                  setError(null);
                  // If this fails, the unfinished one is cleared next time setup starts.
                  void removeMfaFactor(sb, factorId).catch(() => {});
                }}
              />
            </>
          ) : (
            <Button
              kind="secondary"
              title={on ? "Add another authenticator" : "Set up"}
              busy={busy}
              disabled={!factors}
              onPress={() => void run(async () => setSetup(await startMfaEnrollment(sb)))}
            />
          )}
        </View>
      </Card>
    </View>
  );
}
