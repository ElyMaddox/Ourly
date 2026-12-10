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
        <NativeTabs.Trigger.Label>Planner</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "calendar", selected: "calendar" }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="shopping">
        <NativeTabs.Trigger.Label>Shopping</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "cart", selected: "cart.fill" }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="gym">
        <NativeTabs.Trigger.Label>Gym</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="dumbbell" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="budget">
        <NativeTabs.Trigger.Label>Budget</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "dollarsign.circle", selected: "dollarsign.circle.fill" }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "gearshape", selected: "gearshape.fill" }} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
