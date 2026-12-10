import { widgetPayload, type ItemWithLinks, type OccurrenceOverride } from "@ourly/core";
import type { ThemeColors } from "@ourly/theme";
import { Platform } from "react-native";
import { config } from "./config";

/** Key the SwiftUI widget reads (see targets/widget/OurlyWidget.swift). */
export const WIDGET_KEY = "dueToday";

type Storage = { set(key: string, value?: string): void; remove(key: string): void };
type StorageModule = {
  ExtensionStorage: { new (group: string): Storage; reloadWidget(name?: string): void };
};

let storage: Storage | null | undefined;
let mod: StorageModule | null = null;

function getStorage(): Storage | null {
  if (storage !== undefined) return storage;
  storage = null;
  if (Platform.OS !== "ios") return null;
  try {
    // Native module: present in dev/release builds, absent in Expo Go.
    mod = require("@bacons/apple-targets") as StorageModule;
    storage = new mod.ExtensionStorage(config.appGroup);
  } catch {
    storage = null;
  }
  return storage;
}

let last = "";

/** Hand the next week's "Due today" lists to the home-screen widget. */
export function syncWidget(
  tasks: ItemWithLinks[],
  overrides: OccurrenceOverride[],
  tz: string,
  colors: ThemeColors,
  dark: boolean,
) {
  const s = getStorage();
  if (!s) return;
  const payload = widgetPayload(tasks, new Date(), tz, overrides);
  // The widget draws in the person's theme too.
  const theme = { bg: colors.bg, surface: colors.surface, ink: colors.ink, inkMuted: colors.inkMuted, accent: colors.accent, line: colors.line, dark };
  const json = JSON.stringify([payload.days, tz, theme]);
  if (json === last) return;
  last = json;
  try {
    s.set(WIDGET_KEY, JSON.stringify({ ...payload, theme }));
    mod?.ExtensionStorage.reloadWidget();
  } catch {
    // The widget is a nice-to-have; never let it break the app.
  }
}

/** Empty the widget on sign-out so the next person doesn't see your list. */
export function clearWidget() {
  const s = getStorage();
  if (!s) return;
  last = "";
  try {
    s.remove(WIDGET_KEY);
    mod?.ExtensionStorage.reloadWidget();
  } catch {
    // ignore
  }
}
