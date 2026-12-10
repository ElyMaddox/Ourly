/** ourly://join/CODE opens here and joins the family, like the website's /join/CODE page. */
import { joinFamily, keys, useClient } from "@ourly/data";
import { useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Button, Text } from "@/components/ui";
import { useColors } from "@/lib/theme";

export default function Join() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const sb = useClient();
  const qc = useQueryClient();
  const c = useColors();
  const [message, setMessage] = useState("Joining…");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!code) return;
    joinFamily(sb, code)
      .then(async () => {
        await Promise.all([keys.families, keys.calendars, keys.items].map((k) => qc.invalidateQueries({ queryKey: k })));
        router.replace("/family");
      })
      .catch((e: unknown) => {
        setFailed(true);
        setMessage(e instanceof Error ? e.message : "Could not join.");
      });
  }, [code, sb, qc]);
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 16, backgroundColor: c.bg }}>
      <Text tone="muted" style={{ textAlign: "center" }}>
        {message}
      </Text>
      {failed && <Button kind="secondary" title="Go to the Planner" onPress={() => router.replace("/")} />}
    </View>
  );
}
