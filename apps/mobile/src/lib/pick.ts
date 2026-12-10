import { ActionSheetIOS } from "react-native";

/** An iOS action sheet listing `options`; calls `onPick` with the chosen one. Like a <select>. */
export function pick<T>(title: string, options: { label: string; value: T }[], current: T | undefined, onPick: (v: T) => void) {
  const labels = [...options.map((o) => `${o.value === current ? "✓ " : ""}${o.label}`), "Cancel"];
  ActionSheetIOS.showActionSheetWithOptions({ title, options: labels, cancelButtonIndex: labels.length - 1 }, (i) => {
    const o = options[i];
    if (o) onPick(o.value);
  });
}
