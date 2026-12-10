import { NativeTabs } from "expo-router/native-tabs";
import { useRealtimeItems } from "@ourly/data";
import { useTheme } from "@/lib/theme";
import { useWidgetSync } from "@/lib/useWidgetSync";

export default function TabsLayout() {
  const { colors: c } = useTheme();
  // Keep every list live while signed in, and keep the home-screen widget fed.
  useRealtimeItems();
  useWidgetSync();
  return (
    <NativeTabs tintColor={c.accent} iconColor={c.inkMuted} labelStyle={{ color: c.inkMuted }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "sun.max", selected: "sun.max.fill" }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="calendar">
        <NativeTabs.Trigger.Label>Calendar</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="todos">
        <NativeTabs.Trigger.Label>To-dos</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "checklist", selected: "checklist.checked" }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="shopping">
        <NativeTabs.Trigger.Label>Shopping</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "cart", selected: "cart.fill" }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "gearshape", selected: "gearshape.fill" }} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
