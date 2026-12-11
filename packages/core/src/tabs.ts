/** The app's main tabs, and which ones a person has chosen to show. */

export interface AppTab {
  key: string;
  href: string;
  label: string;
  /** Planner and Settings always show, so nobody can lock themselves out. */
  required?: boolean;
  /** One line for the settings screen. */
  blurb: string;
}

export const APP_TABS: readonly AppTab[] = [
  { key: "planner", href: "/calendar", label: "Planner", required: true, blurb: "Calendar and to-dos" },
  { key: "shopping", href: "/shopping", label: "Shopping", blurb: "Shared shopping lists" },
  { key: "meals", href: "/meals", label: "Meals", blurb: "Meal ideas and recipes" },
  { key: "travel", href: "/travel", label: "Travel", blurb: "Trip ideas and plans" },
  { key: "gym", href: "/gym", label: "Gym", blurb: "Workouts and progress" },
  { key: "period", href: "/period", label: "Period", blurb: "Period tracker, private to you" },
  { key: "budget", href: "/budget", label: "Budget", blurb: "Accounts, spending and goals" },
  { key: "family", href: "/family", label: "Family", blurb: "Family members and invites" },
  { key: "settings", href: "/settings", label: "Settings", required: true, blurb: "Your profile and preferences" },
];

/** Tabs to show, in order. Required tabs ignore `hidden`. */
export function visibleTabs(hidden: readonly string[] | null | undefined): AppTab[] {
  const off = new Set(hidden ?? []);
  return APP_TABS.filter((t) => t.required || !off.has(t.key));
}

/** Turn one tab on or off, returning the new hidden list (sorted, no unknown or required keys). */
export function setTabHidden(hidden: readonly string[] | null | undefined, key: string, hide: boolean): string[] {
  const off = new Set((hidden ?? []).filter((k) => APP_TABS.some((t) => t.key === k && !t.required)));
  const tab = APP_TABS.find((t) => t.key === key);
  if (tab && !tab.required) {
    if (hide) off.add(key);
    else off.delete(key);
  }
  return APP_TABS.filter((t) => off.has(t.key)).map((t) => t.key);
}

/** The tab a path belongs to, if any. */
export function tabForPath(pathname: string): AppTab | undefined {
  return APP_TABS.find((t) => pathname === t.href || pathname.startsWith(`${t.href}/`));
}
