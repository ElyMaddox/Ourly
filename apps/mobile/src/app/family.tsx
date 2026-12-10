/** Families, same as the website: members, invite (link + code), leave, create, join with a code. */
import { createFamily, createFamilyInvite, joinFamily, keys, leaveFamily, useClient } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, ScrollView, Share, View } from "react-native";
import { Avatar } from "@/components/Avatar";
import { Button, Card, Divider, ErrorNote, Field, Text } from "@/components/ui";
import { useAppData } from "@/lib/appData";
import { config } from "@/lib/config";
import { success } from "@/lib/haptics";
import { fonts, useColors } from "@/lib/theme";

export default function FamilyScreen() {
  const app = useAppData();
  const sb = useClient();
  const qc = useQueryClient();
  const c = useColors();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [invites, setInvites] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = () => Promise.all([keys.families, keys.calendars, keys.items].map((k) => qc.invalidateQueries({ queryKey: k })));
  async function attempt(what: string, fn: () => Promise<unknown>) {
    setError(null);
    setBusy(what);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <ErrorNote error={error} />
      {app.families.map((f) => {
        const myRole = f.members.find((m) => m.user_id === app.me?.id)?.role;
        const invite = invites[f.id];
        const link = invite ? `${config.webUrl}/join/${invite}` : null;
        return (
          <Card key={f.id} style={{ padding: 14, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
              <Text weight="semibold" size={18}>
                👪 {f.name}
              </Text>
              <Text tone="muted" size={12}>
                {f.members.length} member{f.members.length === 1 ? "" : "s"}
              </Text>
            </View>
            <View style={{ gap: 8 }}>
              {f.members.map((m) => (
                <View key={m.user_id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Avatar name={m.profile.display_name} color={m.profile.avatar_color} size={28} ring={false} />
                  <Text weight="medium">{m.profile.display_name}</Text>
                  {m.user_id === app.me?.id && <Text tone="muted">(you)</Text>}
                  <Text tone="muted" size={12} style={{ marginLeft: "auto", textTransform: "capitalize" }}>
                    {m.role}
                  </Text>
                </View>
              ))}
            </View>
            <Divider inset={0} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Button
                kind="secondary"
                title="Invite someone"
                icon="person.badge.plus"
                style={{ flex: 1 }}
                busy={busy === `invite-${f.id}`}
                onPress={() =>
                  void attempt(`invite-${f.id}`, async () => {
                    const made = await createFamilyInvite(sb, f.id);
                    setInvites((s) => ({ ...s, [f.id]: made }));
                  })
                }
              />
              <Button
                kind="plain"
                title={myRole === "owner" && f.members.length === 1 ? "Leave (stays empty)" : "Leave family"}
                style={{ flex: 1 }}
                onPress={() =>
                  Alert.alert(`Leave ${f.name}?`, "You'll lose its shared calendar.", [
                    { text: "Cancel", style: "cancel" },
                    { text: `Leave ${f.name}`, style: "destructive", onPress: () => void attempt("leave", () => leaveFamily(sb, f.id, app.me!.id)) },
                  ])
                }
              />
            </View>
            {link && (
              <View style={{ backgroundColor: c.surfaceMuted, borderRadius: 10, padding: 12, gap: 8 }}>
                <Text size={14}>
                  Send this link (works for 7 days), or share the code <Text weight="bold" style={{ fontFamily: fonts.bold, letterSpacing: 1 }}>{invite}</Text>:
                </Text>
                <Text selectable size={12} style={{ fontFamily: "Menlo" }}>
                  {link}
                </Text>
                <Button
                  title="Share invite"
                  icon="square.and.arrow.up"
                  onPress={() =>
                    void Share.share({ message: `Join ${f.name} on Ourly: ${link} (or use the code ${invite} in the app)`, url: link })
                  }
                />
              </View>
            )}
          </Card>
        );
      })}

      <Card style={{ padding: 14, gap: 10 }}>
        <Text weight="semibold">Create a family</Text>
        <Text tone="muted" size={14}>
          A family gets its own shared calendar. You can belong to more than one.
        </Text>
        <Field placeholder="Family name, e.g. Maddox" value={name} onChangeText={setName} returnKeyType="done" />
        <Button
          title="Create"
          disabled={!name.trim()}
          busy={busy === "create"}
          onPress={() =>
            void attempt("create", async () => {
              await createFamily(sb, name.trim());
              setName("");
              success();
            })
          }
        />
      </Card>

      <Card style={{ padding: 14, gap: 10 }}>
        <Text weight="semibold">Join with a code</Text>
        <Field placeholder="Invite code" autoCapitalize="none" autoCorrect={false} value={code} onChangeText={setCode} style={{ fontFamily: "Menlo" }} />
        <Button
          kind="secondary"
          title="Join"
          disabled={!code.trim()}
          busy={busy === "join"}
          onPress={() =>
            void attempt("join", async () => {
              await joinFamily(sb, code.trim());
              setCode("");
              success();
            })
          }
        />
      </Card>
    </ScrollView>
  );
}
