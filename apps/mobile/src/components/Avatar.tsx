import { readableTextColor } from "@ourly/core";
import { View } from "react-native";
import { useColors } from "@/lib/theme";
import { Text } from "./ui";

/** A person's initial in their color, like the website's avatar. */
export function Avatar({ name, color, size = 24, ring = true }: { name: string; color: string; size?: number; ring?: boolean }) {
  const c = useColors();
  return (
    <View
      accessibilityLabel={name}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: ring ? 1.5 : 0,
        borderColor: c.surface,
      }}
    >
      <Text size={Math.max(9, size * 0.45)} weight="bold" style={{ color: readableTextColor(color) }}>
        {name.trim().slice(0, 1).toUpperCase() || "?"}
      </Text>
    </View>
  );
}

export function AvatarStack({ people, size = 18 }: { people: { id: string; display_name: string; avatar_color: string }[]; size?: number }) {
  return (
    <View style={{ flexDirection: "row" }}>
      {people.map((p, i) => (
        <View key={p.id} style={{ marginLeft: i ? -size / 3 : 0 }}>
          <Avatar name={p.display_name} color={p.avatar_color} size={size} />
        </View>
      ))}
    </View>
  );
}
