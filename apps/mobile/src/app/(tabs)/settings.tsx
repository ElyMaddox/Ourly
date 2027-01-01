/** Settings, same as the website: theme, profile, event type colors, custom types, two-step sign-in, password, sign out. */
import type { Profile } from "@ourly/core";
import { createCustomType, deleteCustomType, keys, setTypeColor, updateMyProfile, useClient } from "@ourly/data";
import { themes, type Theme } from "@ourly/theme";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useState } from "react";
import { Alert, Modal, FlatList, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "@/components/Avatar";
import { MfaSettings } from "@/components/MfaSettings";
import { Screen } from "@/components/Screen";
import { Swatches } from "@/components/Swatches";
import { Button, Card, Divider, Field, Row, SectionLabel, Text } from "@/components/ui";
import { useAppData } from "@/lib/appData";
import { mix } from "@/lib/colors";
import { config } from "@/lib/config";
import { success, tap } from "@/lib/haptics";
import { pick } from "@/lib/pick";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import { timeZoneList } from "@/lib/timeZones";
import { clearWidget } from "@/lib/widget";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ARCHIVE = [0, 1, 2, 3, 5, 7, 14, 30];

/** A tiny planner drawn in the theme's own colors, like the website's theme picker. */
function Preview({ theme, sample }: { theme: Theme; sample: string[] }) {
  const c = theme.colors;
  const block = (color: string, top: number, left: string, h: number) => (
    <View
      style={{
        position: "absolute",
        top,
        left: left as `${number}%`,
        width: "30%",
        height: h,
        borderRadius: 3,
        borderLeftWidth: 3,
        borderColor: color,
        backgroundColor: mix(color, c.surface, theme.dark ? 0.3 : 0.22),
      }}
    />
  );
  return (
    <View style={{ height: 84, borderRadius: 8, borderWidth: 1, borderColor: c.line, backgroundColor: c.bg, overflow: "hidden" }}>
      <View style={{ height: 16, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, backgroundColor: c.surface, borderBottomWidth: 1, borderColor: c.line }}>
        <View style={{ height: 6, width: 20, borderRadius: 3, backgroundColor: c.accent }} />
        <View style={{ height: 6, width: 12, borderRadius: 3, backgroundColor: c.lineStrong }} />
        <View style={{ marginLeft: "auto", height: 8, width: 8, borderRadius: 4, backgroundColor: c.today }} />
      </View>
      <View style={{ position: "absolute", left: 6, right: 6, bottom: 6, top: 22, borderRadius: 4, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
        {block(sample[0]!, 5, "3%", 22)}
        {block(sample[1]!, 14, "36%", 30)}
        {block(sample[2]!, 34, "69%", 18)}
        <View style={{ position: "absolute", bottom: 6, left: "3%", height: 4, width: "40%", borderRadius: 2, backgroundColor: c.ink, opacity: 0.75 }} />
      </View>
    </View>
  );
}

function TimeZonePicker({ visible, value, onPick, onClose }: { visible: boolean; value: string; onPick: (z: string) => void; onClose: () => void }) {
  const { colors: c } = useTheme();
  const [q, setQ] = useState("");
  const zones = useMemo(() => timeZoneList(value), [value]);
  const shown = q.trim() ? zones.filter((z) => z.toLowerCase().replace(/_/g, " ").includes(q.trim().toLowerCase())) : zones;
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: c.bg }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 16 }}>
          <Field style={{ flex: 1 }} placeholder="Search time zones" value={q} onChangeText={setQ} autoCorrect={false} clearButtonMode="while-editing" />
          <Button kind="plain" title="Done" onPress={onClose} />
        </View>
        <FlatList
          data={shown}
          keyExtractor={(z) => z}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <Divider />}
          renderItem={({ item: z }) => (
            <Row
              onPress={() => {
                onPick(z);
                onClose();
              }}
            >
              <Text style={{ flex: 1 }}>{z.replace(/_/g, " ")}</Text>
              {z === value && <SymbolView name="checkmark" tintColor={c.accent} size={16} />}
            </Row>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

function ChangePassword() {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit() {
    if (pw.length < 8) return setMsg({ ok: false, text: "Use at least 8 characters." });
    if (pw !== confirm) return setMsg({ ok: false, text: "Passwords don't match." });
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) setMsg({ ok: false, text: error.message });
    else {
      success();
      setMsg({ ok: true, text: "Password updated." });
      setPw("");
      setConfirm("");
    }
  }
  return (
    <View>
      <SectionLabel>Change password</SectionLabel>
      <Card style={{ padding: 14, gap: 10 }}>
        <Field placeholder="New password" secureTextEntry autoComplete="new-password" textContentType="newPassword" value={pw} onChangeText={setPw} />
        <Field placeholder="Confirm" secureTextEntry autoComplete="new-password" textContentType="newPassword" value={confirm} onChangeText={setConfirm} />
        {msg && (
          <Text size={14} style={{ color: msg.ok ? "#166534" : "#b91c1c" }}>
            {msg.text}
          </Text>
        )}
        <Button title="Update password" onPress={submit} busy={busy} />
      </Card>
    </View>
  );
}

export default function Settings() {
  const app = useAppData();
  const sb = useClient();
  const qc = useQueryClient();
  const theme = useTheme();
  const c = theme.colors;
  const me = app.me;
  const [name, setName] = useState(me?.display_name ?? "");
  useEffect(() => setName(me?.display_name ?? ""), [me?.display_name]);
  const [zonesOpen, setZonesOpen] = useState(false);
  const [newType, setNewType] = useState({ name: "", color: "#0891b2" });
  const [openType, setOpenType] = useState<string | null>(null);

  async function save(changes: Partial<Omit<Profile, "id">>) {
    if (!me) return;
    qc.setQueryData(keys.profile, { ...me, ...changes });
    try {
      await updateMyProfile(sb, me.id, changes);
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : String(e));
    }
    void qc.invalidateQueries({ queryKey: keys.profile });
    void qc.invalidateQueries({ queryKey: keys.families });
  }
  async function guard(fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : String(e));
    }
  }
  const refreshColors = () => qc.invalidateQueries({ queryKey: keys.colors(me?.id ?? "") });
  const refreshTypes = () => Promise.all([qc.invalidateQueries({ queryKey: keys.types }), refreshColors()]);

  const builtIn = app.types.filter((t) => t.owner_id === null);
  const mine = app.types.filter((t) => t.owner_id === me?.id);
  const others = app.types.filter((t) => t.owner_id && t.owner_id !== me?.id);
  const sample = [...builtIn.map((t) => app.colorFor(t.id).color), "#2563eb", "#16a34a", "#db2777"].slice(0, 3);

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

  const typeRow = (t: (typeof app.types)[number], extra?: string) => {
    const { color, unknown } = app.colorFor(t.id);
    const open = openType === t.id;
    return (
      <View key={t.id}>
        <Row onPress={() => setOpenType(open ? null : t.id)} accessibilityHint="Shows colors to pick from">
          <View style={{ width: 18, height: 18, borderRadius: 5, backgroundColor: color }} />
          <View style={{ flex: 1 }}>
            <Text weight="medium">
              {unknown ? "⚠ " : ""}
              {t.name}
            </Text>
            {extra && (
              <Text tone="muted" size={12}>
                {extra}
              </Text>
            )}
          </View>
          {t.owner_id === me?.id && (
            <Pressable
              hitSlop={8}
              onPress={() =>
                Alert.alert(`Delete "${t.name}"?`, "Items with this type keep it until you change them.", [
                  { text: "Cancel", style: "cancel" },
                  { text: "Delete", style: "destructive", onPress: () => void guard(async () => { await deleteCustomType(sb, t.id); await refreshTypes(); }) },
                ])
              }
            >
              <Text size={13} style={{ color: "#dc2626" }}>
                Delete
              </Text>
            </Pressable>
          )}
          <SymbolView name={open ? "chevron.up" : "chevron.down"} tintColor={c.inkMuted} size={13} />
        </Row>
        {open && me && (
          <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
            <Swatches
              value={color}
              onPick={(col) => {
                tap();
                void guard(async () => {
                  await setTypeColor(sb, me.id, t.id, col);
                  await refreshColors();
                });
              }}
            />
          </View>
        )}
      </View>
    );
  };

  return (
    <Screen title="Settings">
      {/* Theme */}
      <View>
        <SectionLabel>Theme</SectionLabel>
        <Text tone="muted" size={13} style={{ marginBottom: 8 }}>
          Pick the colors Ourly wears for you. Your family keeps their own pick, and your event colors stay the same in every theme.
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {themes.map((t) => {
            const on = t.key === theme.key;
            return (
              <Pressable
                key={t.key}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${t.name}: ${t.blurb}`}
                onPress={() => {
                  tap();
                  void save({ theme: t.key });
                }}
                style={{
                  width: "48%",
                  padding: 8,
                  gap: 6,
                  borderRadius: 12,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? c.accent : c.line,
                  backgroundColor: c.surface,
                }}
              >
                <Preview theme={t} sample={sample} />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Text weight="semibold" size={14} style={{ flex: 1 }}>
                    {t.name}
                  </Text>
                  {on && <SymbolView name="checkmark.circle.fill" tintColor={c.accent} size={16} />}
                </View>
                <Text tone="muted" size={12}>
                  {t.blurb}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Profile */}
      <View>
        <SectionLabel>Profile</SectionLabel>
        <Card style={{ padding: 14, gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Avatar name={name || "?"} color={me?.avatar_color ?? c.accent} size={36} ring={false} />
            <Field
              style={{ flex: 1 }}
              value={name}
              onChangeText={setName}
              placeholder="Your name"
              onEndEditing={() => name.trim() && name.trim() !== me?.display_name && save({ display_name: name.trim() })}
              returnKeyType="done"
            />
          </View>
          <View style={{ gap: 8 }}>
            <Text size={14} weight="medium">
              Your color (shows on items assigned to you)
            </Text>
            <Swatches value={me?.avatar_color ?? "#6366f1"} onPick={(col) => void save({ avatar_color: col })} size={24} />
          </View>
        </Card>
        <Card style={{ marginTop: 10 }}>
          <Row onPress={() => setZonesOpen(true)}>
            <Text style={{ flex: 1 }}>Time zone</Text>
            <Text tone="muted">{app.tz.replace(/_/g, " ")}</Text>
            <SymbolView name="chevron.right" tintColor={c.inkMuted} size={13} />
          </Row>
          <Divider />
          <Row
            onPress={() =>
              pick(
                "Week starts on",
                DAYS.map((d, i) => ({ label: d, value: i })),
                app.weekStart,
                (v) => void save({ week_start: v }),
              )
            }
          >
            <Text style={{ flex: 1 }}>Week starts on</Text>
            <Text tone="muted">{DAYS[app.weekStart]}</Text>
            <SymbolView name="chevron.up.chevron.down" tintColor={c.inkMuted} size={13} />
          </Row>
          <Divider />
          <Row
            onPress={() =>
              pick(
                "Archive done to-dos after",
                ARCHIVE.map((n) => ({ label: n === 0 ? "Right away" : `${n} day${n === 1 ? "" : "s"}`, value: n })),
                app.archiveAfterDays,
                (v) => void save({ archive_after_days: v }),
              )
            }
          >
            <Text style={{ flex: 1 }}>Archive done to-dos after</Text>
            <Text tone="muted">{app.archiveAfterDays === 0 ? "Right away" : `${app.archiveAfterDays} day${app.archiveAfterDays === 1 ? "" : "s"}`}</Text>
            <SymbolView name="chevron.up.chevron.down" tintColor={c.inkMuted} size={13} />
          </Row>
        </Card>
      </View>

      {/* Family */}
      <View>
        <SectionLabel>Family</SectionLabel>
        <Card>
          <Row onPress={() => router.push("/family")}>
            <SymbolView name="person.2.fill" tintColor={c.accent} size={18} />
            <View style={{ flex: 1 }}>
              <Text weight="medium">Families and invites</Text>
              <Text tone="muted" size={13} numberOfLines={1}>
                {app.families.length ? app.families.map((f) => f.name).join(", ") : "Create or join a family"}
              </Text>
            </View>
            <SymbolView name="chevron.right" tintColor={c.inkMuted} size={13} />
          </Row>
        </Card>
      </View>

      {/* Event type colors */}
      <View>
        <SectionLabel>Event type colors</SectionLabel>
        <Text tone="muted" size={13} style={{ marginBottom: 8 }}>
          These colors are yours alone. Your family sees their own colors. Tap a type to change it.
        </Text>
        <Card>
          {[...builtIn, ...mine].map((t, i) => (
            <View key={t.id}>
              {i > 0 && <Divider />}
              {typeRow(t)}
            </View>
          ))}
          <Divider inset={0} />
          <View style={{ padding: 14, gap: 10 }}>
            <Field placeholder="New custom type" value={newType.name} onChangeText={(v) => setNewType({ ...newType, name: v })} />
            <Swatches value={newType.color} onPick={(col) => setNewType({ ...newType, color: col })} size={22} />
            <Button
              kind="secondary"
              title="Add type"
              disabled={!newType.name.trim()}
              onPress={() =>
                me &&
                void guard(async () => {
                  await createCustomType(sb, me.id, newType.name.trim(), newType.color);
                  setNewType({ ...newType, name: "" });
                  success();
                  await refreshTypes();
                })
              }
            />
          </View>
        </Card>
      </View>

      {others.length > 0 && (
        <View>
          <SectionLabel>Types from your family</SectionLabel>
          <Text tone="muted" size={13} style={{ marginBottom: 8 }}>
            Types someone else made. Until you pick a color, their items show grey with a ⚠.
          </Text>
          <Card>
            {others.map((t, i) => (
              <View key={t.id}>
                {i > 0 && <Divider />}
                {typeRow(t, `from ${app.people.get(t.owner_id!)?.display_name ?? "family"}`)}
              </View>
            ))}
          </Card>
        </View>
      )}

      <MfaSettings />

      <ChangePassword />

      <Button kind="danger" title="Sign out" icon="rectangle.portrait.and.arrow.right" onPress={signOut} />
      <Pressable onPress={() => void Linking.openURL(config.webUrl)}>
        <Text tone="muted" size={12} style={{ textAlign: "center" }}>
          Signed in as {me?.display_name ?? "…"} · Open Ourly on the web
        </Text>
      </Pressable>

      <TimeZonePicker visible={zonesOpen} value={app.tz} onPick={(z) => void save({ time_zone: z })} onClose={() => setZonesOpen(false)} />
    </Screen>
  );
}
