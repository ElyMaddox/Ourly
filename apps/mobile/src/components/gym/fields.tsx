import { useEffect, useState } from "react";
import { TextInput, type KeyboardTypeOptions, type StyleProp, type TextStyle } from "react-native";
import { fonts, useColors } from "@/lib/theme";

/**
 * A small text box that keeps its own text while typing and reports a parsed
 * value when you leave it, so each keystroke doesn't hit the database (same as the website).
 */
export function CommitField<T>({
  value,
  format,
  parse,
  onCommit,
  placeholder,
  label,
  keyboardType = "decimal-pad",
  style,
}: {
  value: T | null;
  format: (v: T) => string;
  parse: (text: string) => T | null;
  onCommit: (v: T | null) => void;
  placeholder?: string;
  label: string;
  keyboardType?: KeyboardTypeOptions;
  style?: StyleProp<TextStyle>;
}) {
  const c = useColors();
  const shown = value == null ? "" : format(value);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const commit = () => {
    const next = text.trim() === "" ? null : parse(text);
    if (text.trim() !== "" && next == null) {
      setText(shown);
      return;
    }
    if (next == null ? value != null : next !== value) onCommit(next);
  };
  return (
    <TextInput
      accessibilityLabel={label}
      keyboardType={keyboardType}
      placeholder={placeholder}
      placeholderTextColor={c.inkMuted}
      value={text}
      onChangeText={setText}
      selectTextOnFocus
      onEndEditing={commit}
      returnKeyType="done"
      style={[
        {
          flex: 1,
          minWidth: 0,
          borderWidth: 1,
          borderColor: c.lineStrong,
          borderRadius: 8,
          backgroundColor: c.surface,
          paddingHorizontal: 6,
          paddingVertical: 7,
          textAlign: "center",
          fontSize: 15,
          fontFamily: fonts.medium,
          fontVariant: ["tabular-nums"],
          color: c.ink,
        },
        style,
      ]}
    />
  );
}

export const parseNumber = (t: string): number | null => {
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export const parseWhole = (t: string): number | null => {
  const n = parseNumber(t);
  return n == null ? null : Math.round(n);
};
