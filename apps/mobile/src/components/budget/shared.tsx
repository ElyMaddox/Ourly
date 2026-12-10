/** Pieces shared by the Budget sub-tabs, ported from the website's budget/shared.tsx. */
import {
  PERIOD_LABELS,
  formatDate,
  type BankAccount,
  type Budget,
  type BudgetCategory,
  type BudgetScope,
  type DayRange,
  type LimitProgress,
  type PeriodKind,
  type Profile,
} from "@ourly/core";
import type { BankData } from "@ourly/data";
import { SymbolView } from "expo-symbols";
import { ActionSheetIOS, Image, Pressable, View } from "react-native";
import { pick } from "@/lib/pick";
import { useColors } from "@/lib/theme";
import { Text } from "../ui";

export interface BudgetCtx {
  scope: BudgetScope;
  me: string;
  tz: string;
  weekStart: number;
  today: string;
  data: BankData;
  balanceAccounts: BankAccount[];
  spendingIds: Set<string>;
  budgets: Budget[];
  categories: BudgetCategory[];
  categoryById: Map<string, BudgetCategory>;
  accountById: Map<string, BankAccount>;
  people: Map<string, Profile>;
  familyName?: string;
}

export function scopeBudgets(ctx: Pick<BudgetCtx, "scope" | "me" | "budgets">): Budget[] {
  return ctx.budgets.filter((b) => (ctx.scope.kind === "mine" ? b.user_id === ctx.me : b.family_id === ctx.scope.familyId));
}

export const STATE_COLOR: Record<LimitProgress["state"], string> = { ok: "#059669", warn: "#f59e0b", over: "#dc2626" };
export const GOOD = "#047857";
export const BAD = "#b91c1c";

/** "2026-12-10" shown like "Dec 10" (the date is a calendar day, so no time zone shift). */
export function fmtDay(key: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }): string {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return formatDate(new Date(Date.UTC(y, m - 1, d, 12)), "UTC", opts);
}

export function parseMoney(text: string): number | null {
  const n = Number(text.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

export function categorySort(a: BudgetCategory, b: BudgetCategory) {
  return a.position - b.position || a.name.localeCompare(b.name);
}

export function PeriodPicker({ value, onChange, range }: { value: PeriodKind; onChange: (p: PeriodKind) => void; range: DayRange }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityLabel="Period"
      onPress={() => pick("Period", (Object.keys(PERIOD_LABELS) as PeriodKind[]).map((k) => ({ label: PERIOD_LABELS[k], value: k })), value, onChange)}
      style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 }}>
        <Text weight="medium" size={14}>
          {PERIOD_LABELS[value]}
        </Text>
        <SymbolView name="chevron.up.chevron.down" size={11} tintColor={c.inkMuted} />
      </View>
      <Text tone="muted" size={12}>
        {fmtDay(range.start)} to {fmtDay(range.end)}
      </Text>
    </Pressable>
  );
}

export function CategoryDot({ color, size = 10 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

export function Logo({ url, color, size = 28 }: { url: string | null | undefined; color?: string; size?: number }) {
  const c = useColors();
  if (url) return <Image source={{ uri: url }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surfaceMuted }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: color ? `${color}22` : c.surfaceMuted }}>
      {color && <CategoryDot color={color} />}
    </View>
  );
}

/** A bar for spending against a limit, with an optional "where you'd be spending evenly" tick. */
export function LimitBar({ p, pace }: { p: LimitProgress; pace?: number }) {
  const c = useColors();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(p.ratio * 100) }}
      style={{ height: 8, borderRadius: 4, backgroundColor: c.surfaceMuted, overflow: "hidden" }}
    >
      <View style={{ height: 8, borderRadius: 4, width: `${Math.min(100, p.ratio * 100)}%`, backgroundColor: STATE_COLOR[p.state] }} />
      {pace != null && pace > 0 && pace < 1 && <View style={{ position: "absolute", top: 0, bottom: 0, width: 2, left: `${pace * 100}%`, backgroundColor: c.ink, opacity: 0.4 }} />}
    </View>
  );
}

export function PlainBar({ ratio, color }: { ratio: number; color: string }) {
  const c = useColors();
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surfaceMuted, overflow: "hidden" }}>
      <View style={{ height: 8, borderRadius: 4, width: `${Math.max(0, Math.min(1, ratio)) * 100}%`, backgroundColor: color }} />
    </View>
  );
}

/** A category picker like the website's grouped <select>: spending first, then income and transfers. */
export function pickCategory(
  categories: BudgetCategory[],
  current: string | undefined,
  onPick: (id: string) => void,
  extra: { all?: string; create?: () => void } = {},
) {
  const exp = categories.filter((x) => x.kind === "expense").sort(categorySort);
  const rest = categories.filter((x) => x.kind !== "expense").sort(categorySort);
  const opts: { label: string; run: () => void }[] = [
    ...(extra.all ? [{ label: `${current ? "" : "✓ "}${extra.all}`, run: () => onPick("") }] : []),
    ...[...exp, ...rest].map((x) => ({ label: `${x.id === current ? "✓ " : ""}${x.name}${x.kind === "expense" ? "" : " (not spending)"}`, run: () => onPick(x.id) })),
    ...(extra.create ? [{ label: "+ New category…", run: extra.create }] : []),
  ];
  const labels = [...opts.map((o) => o.label), "Cancel"];
  ActionSheetIOS.showActionSheetWithOptions({ title: "Category", options: labels, cancelButtonIndex: labels.length - 1 }, (i) => opts[i]?.run());
}
