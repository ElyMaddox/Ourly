/** Color dots to pick from (the website's swatches), plus "Custom…" for any hex color. */
import { readableTextColor } from "@ourly/core";
import { typeSwatches } from "@ourly/theme";
import { Alert, Pressable, View } from "react-native";
import { useColors } from "@/lib/theme";
import { Text } from "./ui";

const HEX = /^#?[0-9a-f]{6}$/i;

export function Swatches({ value, onPick, size = 26 }: { value: string; onPick: (c: string) => void; size?: number }) {
  const c = useColors();
  const custom = !typeSwatches.some((s) => s.toLowerCase() === value.toLowerCase());
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      {typeSwatches.map((s) => {
        const on = s.toLowerCase() === value.toLowerCase();
        return (
          <Pressable
            key={s}
            accessibilityRole="radio"
            accessibilityLabel={s}
            accessibilityState={{ selected: on }}
            hitSlop={4}
            onPress={() => onPick(s)}
            style={{
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: s,
              borderWidth: on ? 3 : 0,
              borderColor: c.ink,
            }}
          />
        );
      })}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Custom color"
        onPress={() =>
          Alert.prompt(
            "Custom color",
            "Type a hex color, like #1f6e68.",
            (text) => {
              const t = text.trim();
              if (HEX.test(t)) onPick((t.startsWith("#") ? t : `#${t}`).toLowerCase());
              else Alert.alert("That isn't a color", "Use six hex digits, like #1f6e68.");
            },
            "plain-text",
            value,
          )
        }
        style={{
          height: size,
          paddingHorizontal: 10,
          borderRadius: size / 2,
          borderWidth: custom ? 3 : 1,
          borderColor: custom ? c.ink : c.lineStrong,
          backgroundColor: custom ? value : "transparent",
          justifyContent: "center",
        }}
      >
        <Text size={12} weight="medium" style={custom ? { color: readableTextColor(value) } : undefined}>
          Custom…
        </Text>
      </Pressable>
    </View>
  );
}
