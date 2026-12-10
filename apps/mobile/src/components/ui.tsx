/** Small building blocks styled from the person's theme. */
import { readableTextColor } from "@ourly/core";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text as RNText,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { SymbolView, type SFSymbol } from "expo-symbols";
import { fonts, useColors } from "@/lib/theme";

type Tone = "ink" | "muted" | "accent" | "onAccent" | "danger";

export function Text({
  tone = "ink",
  size = 15,
  weight = "regular",
  style,
  ...rest
}: TextProps & { tone?: Tone; size?: number; weight?: keyof typeof fonts }) {
  const c = useColors();
  const color = { ink: c.ink, muted: c.inkMuted, accent: c.accent, onAccent: c.onAccent, danger: "#dc2626" }[tone];
  return <RNText {...rest} style={[{ color, fontSize: size, fontFamily: fonts[weight] }, style]} />;
}

export function Title({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Text weight="display" size={30} style={[{ letterSpacing: -0.5 }, style]} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function SectionLabel({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <Text
      tone="muted"
      size={12}
      weight="semibold"
      style={{ textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 6, color }}
    >
      {children}
    </Text>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View
      style={[
        { backgroundColor: c.surface, borderRadius: 14, borderWidth: 1, borderColor: c.line, overflow: "hidden" },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Button({
  title,
  onPress,
  kind = "primary",
  busy,
  disabled,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "danger" | "plain";
  busy?: boolean;
  disabled?: boolean;
  icon?: SFSymbol;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const bg = { primary: c.accent, secondary: c.surfaceMuted, danger: "#fde8e8", plain: "transparent" }[kind];
  const fg = { primary: c.onAccent, secondary: c.ink, danger: "#b91c1c", plain: c.accent }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: 12,
          paddingVertical: 12,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon && <SymbolView name={icon} tintColor={fg} size={17} />}
          <RNText style={{ color: fg, fontFamily: fonts.semibold, fontSize: 16 }}>{title}</RNText>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  color,
  size = 22,
}: {
  icon: SFSymbol;
  onPress: () => void;
  label: string;
  color?: string;
  size?: number;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => ({ padding: 6, opacity: pressed ? 0.5 : 1 })}
    >
      <SymbolView name={icon} tintColor={color ?? c.accent} size={size} />
    </Pressable>
  );
}

export function Field(props: TextInputProps) {
  const c = useColors();
  return (
    <TextInput
      placeholderTextColor={c.inkMuted}
      {...props}
      style={[
        {
          backgroundColor: c.surface,
          borderWidth: 1,
          borderColor: c.line,
          borderRadius: 12,
          paddingHorizontal: 14,
          paddingVertical: 12,
          fontSize: 16,
          fontFamily: fonts.regular,
          color: c.ink,
        },
        props.style,
      ]}
    />
  );
}

export function Chip({
  label,
  selected,
  onPress,
  color,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  color?: string;
}) {
  const c = useColors();
  const tint = color ?? c.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        borderRadius: 999,
        borderWidth: 1.5,
        borderColor: selected ? tint : c.lineStrong,
        backgroundColor: selected ? tint : "transparent",
        paddingHorizontal: 12,
        paddingVertical: 6,
      }}
    >
      <RNText
        style={{
          fontFamily: fonts.medium,
          fontSize: 14,
          color: selected ? (color ? readableTextColor(tint) : c.onAccent) : c.ink,
        }}
      >
        {label}
      </RNText>
    </Pressable>
  );
}

/** Segmented control with equal-width options. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", backgroundColor: c.surfaceMuted, borderRadius: 10, padding: 3 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{
              flex: 1,
              alignItems: "center",
              paddingVertical: 7,
              borderRadius: 8,
              backgroundColor: on ? c.surface : "transparent",
              shadowColor: "#000",
              shadowOpacity: on ? 0.08 : 0,
              shadowRadius: 3,
              shadowOffset: { width: 0, height: 1 },
            }}
          >
            <RNText style={{ fontFamily: on ? fonts.semibold : fonts.medium, fontSize: 14, color: c.ink }}>{o.label}</RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Checkbox({
  checked,
  color,
  onPress,
  label,
}: {
  checked: boolean;
  color: string;
  onPress: () => void;
  label: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      hitSlop={10}
      onPress={onPress}
      style={{
        width: 24,
        height: 24,
        borderRadius: 7,
        borderWidth: 2,
        borderColor: color,
        backgroundColor: checked ? color : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {checked && <SymbolView name="checkmark" tintColor="#fff" size={14} weight="bold" />}
    </Pressable>
  );
}

export function Row({ children, style, ...rest }: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <Pressable
      {...rest}
      style={({ pressed }) => [
        { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
        pressed && rest.onPress ? { backgroundColor: c.surfaceMuted } : null,
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function Divider({ inset = 14 }: { inset?: number }) {
  const c = useColors();
  return <View style={{ height: 1, backgroundColor: c.line, marginLeft: inset }} />;
}

export function Empty({ icon, title, body }: { icon: SFSymbol; title: string; body?: string }) {
  const c = useColors();
  return (
    <View style={{ alignItems: "center", paddingVertical: 28, paddingHorizontal: 24, gap: 6 }}>
      <SymbolView name={icon} tintColor={c.inkMuted} size={30} />
      <Text weight="semibold">{title}</Text>
      {body ? (
        <Text tone="muted" size={14} style={{ textAlign: "center" }}>
          {body}
        </Text>
      ) : null}
    </View>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <Text tone="danger" size={14} style={{ marginVertical: 8 }}>
      {error instanceof Error ? error.message : String(error)}
    </Text>
  );
}
