import { keys, updateMyProfile, useClient } from "@ourly/data";
import { themes } from "@ourly/theme";
import { useQueryClient } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Screen } from "@/components/Screen";
import { Button, Card, Divider, Field, Row, SectionLabel, Segmented, Text } from "@/components/ui";
import { useAppData } from "@/lib/appData";
import { config } from "@/lib/config";
import { tap } from "@/lib/haptics";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import { clearWidget } from "@/lib/widget";

export default function Settings() {
  const app = useAppData();
  const sb = useClient();
  const qc = useQueryClient();
  const theme = useTheme();
  const c = theme.colors;
  const me = app.me;
  const [name, setName] = useState(me?.display_name ?? "");
  useEffect(() => setName(me?.display_name ?? ""), [me?.display_name]);

  async function save(changes: Parameters<typeof updateMyProfile>[2]) {
    if (!me) return;
    // Show it right away; the profile query refetches after.
    qc.setQueryData(keys.profile, { ...me, ...changes });
    try {
      await updateMyProfile(sb, me.id, changes);
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : String(e));
    }
    void qc.invalidateQueries({ queryKey: keys.profile });
    void qc.invalidateQueries({ queryKey: keys.families });
  }

  function signOut() {
    Alert.alert("Sign out of Ourly?", undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: async () => {
          clearWidget();
          await supabase.auth.signOut();
        },
      },
    ]);
  }

  return (
    <Screen title="Settings">
      <View>
        <SectionLabel>You</SectionLabel>
        <Card style={{ padding: 14, gap: 12 }}>
          <Field
            value={name}
            onChangeText={setName}
            placeholder="Your name"
            onEndEditing={() => name.trim() && name.trim() !== me?.display_name && save({ display_name: name.trim() })}
            returnKeyType="done"
          />
          <Text tone="muted" size={13}>
            Time zone: {app.tz}. Change it on the website.
          </Text>
          <View style={{ gap: 6 }}>
            <Text size={14} weight="medium">Week starts on</Text>
            <Segmented
              value={String(app.weekStart)}
              onChange={(v) => save({ week_start: Number(v) })}
              options={[
                { value: "0", label: "Sunday" },
                { value: "1", label: "Monday" },
              ]}
            />
          </View>
        </Card>
      </View>

      <View>
        <SectionLabel>Theme</SectionLabel>
        <Card>
          {themes.map((t, i) => {
            const on = t.key === theme.key;
            return (
              <View key={t.key}>
                {i > 0 && <Divider />}
                <Row
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    tap();
                    void save({ theme: t.key });
                  }}
                >
                  <View style={{ flexDirection: "row" }}>
                    {[t.colors.bg, t.colors.surface, t.colors.accent].map((col, j) => (
                      <View
                        key={j}
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 11,
                          backgroundColor: col,
                          marginLeft: j ? -7 : 0,
                          borderWidth: 1,
                          borderColor: c.lineStrong,
                        }}
                      />
                    ))}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text weight="medium">{t.name}</Text>
                    <Text tone="muted" size={13}>{t.blurb}</Text>
                  </View>
                  {on && <SymbolView name="checkmark" tintColor={c.accent} size={18} weight="semibold" />}
                </Row>
              </View>
            );
          })}
        </Card>
      </View>

      <View>
        <SectionLabel>Families</SectionLabel>
        <Card>
          {app.families.length === 0 ? (
            <Row>
              <Text tone="muted">No families yet. Create or join one on the website.</Text>
            </Row>
          ) : (
            app.families.map((f, i) => (
              <View key={f.id}>
                {i > 0 && <Divider />}
                <Row>
                  <SymbolView name="house.fill" tintColor={c.accent} size={18} />
                  <View style={{ flex: 1 }}>
                    <Text weight="medium">{f.name}</Text>
                    <Text tone="muted" size={13}>
                      {f.members.map((m) => m.profile.display_name).join(", ")}
                    </Text>
                  </View>
                </Row>
              </View>
            ))
          )}
        </Card>
      </View>

      <View>
        <SectionLabel>On the website</SectionLabel>
        <Card>
          {[
            { label: "Budget", path: "/budget", icon: "dollarsign.circle" as const },
            { label: "GymView", path: "/gym", icon: "dumbbell" as const },
            { label: "Families and invites", path: "/family", icon: "person.2" as const },
            { label: "Event types and colors", path: "/settings", icon: "paintpalette" as const },
          ].map((l, i) => (
            <View key={l.path}>
              {i > 0 && <Divider />}
              <Row onPress={() => void Linking.openURL(config.webUrl + l.path)} accessibilityRole="link">
                <SymbolView name={l.icon} tintColor={c.accent} size={18} />
                <Text style={{ flex: 1 }}>{l.label}</Text>
                <SymbolView name="arrow.up.right" tintColor={c.inkMuted} size={14} />
              </Row>
            </View>
          ))}
        </Card>
      </View>

      <Button kind="danger" title="Sign out" icon="rectangle.portrait.and.arrow.right" onPress={signOut} />
      <Pressable onPress={() => void Linking.openURL(config.webUrl)}>
        <Text tone="muted" size={12} style={{ textAlign: "center" }}>
          Signed in as {me?.display_name ?? "…"} · Ourly for iPhone
        </Text>
      </Pressable>
    </Screen>
  );
}
