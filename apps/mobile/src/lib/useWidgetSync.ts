import { fetchTasks, keys, useClient, useTaskOverrides } from "@ourly/data";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { AppState } from "react-native";
import { useAppData } from "./appData";
import { useTheme } from "./theme";
import { syncWidget } from "./widget";

/** Whenever the to-do list changes (or the app comes back), refresh the widget's data. */
export function useWidgetSync() {
  const sb = useClient();
  const { tz, me } = useAppData();
  const theme = useTheme();
  const overrides = useTaskOverrides();
  const tasks = useQuery({ queryKey: keys.tasks, queryFn: () => fetchTasks(sb), enabled: !!me });
  useEffect(() => {
    if (tasks.data && me) syncWidget(tasks.data, overrides, tz, theme.colors, theme.dark);
  }, [tasks.data, overrides, tz, me, theme]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background" && tasks.data && me) syncWidget(tasks.data, overrides, tz, theme.colors, theme.dark);
    });
    return () => sub.remove();
  }, [tasks.data, overrides, tz, me, theme]);
}
