import type { SFSymbol } from "expo-symbols";
import type { ReactNode } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useColors } from "@/lib/theme";
import { IconButton, Text, Title } from "./ui";

/** A tab screen: big title, optional subtitle and action, scrolling body with pull-to-refresh. */
export function Screen({
  title,
  subtitle,
  action,
  onRefresh,
  refreshing = false,
  children,
  scroll = true,
}: {
  title: string;
  subtitle?: string;
  action?: { icon: SFSymbol; label: string; onPress: () => void };
  onRefresh?: () => void;
  refreshing?: boolean;
  children: ReactNode;
  scroll?: boolean;
}) {
  const c = useColors();
  const header = (
    <View style={{ flexDirection: "row", alignItems: "flex-end", paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}>
      <View style={{ flex: 1 }}>
        <Title>{title}</Title>
        {subtitle ? <Text tone="muted">{subtitle}</Text> : null}
      </View>
      {action ? <IconButton icon={action.icon} label={action.label} onPress={action.onPress} size={26} /> : null}
    </View>
  );
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: c.bg }}>
      {header}
      {scroll ? (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120, gap: 18 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.accent} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
    </SafeAreaView>
  );
}
