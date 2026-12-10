/** The Budget dashboard: spending for the period, limits, people, retailers, net worth, recent (same as the website). */
import {
  addDaysToKey,
  formatMoney,
  overallBudget,
  limitProgress,
  monthElapsed,
  netWorthSeries,
  periodRange,
  spendingByMerchant,
  spendingByPerson,
  summarizeBalances,
  summarizeSpending,
  type PeriodKind,
} from "@ourly/core";
import { useSnapshots, useTransactions } from "@ourly/data";
import { useMemo } from "react";
import { Pressable, View } from "react-native";
import { useColors } from "@/lib/theme";
import { Avatar } from "../Avatar";
import { LineChart } from "../LineChart";
import { Card, Divider, Text } from "../ui";
import { BAD, CategoryDot, fmtDay, GOOD, LimitBar, Logo, PeriodPicker, PlainBar, scopeBudgets, type BudgetCtx } from "./shared";
import { TransactionRow } from "./TransactionRow";

const $ = (cents: number) => formatMoney(cents, "USD", { whole: true });

function Tile({ label, cents, note, tone }: { label: string; cents: number; note?: string; tone?: "good" | "bad" }) {
  return (
    <Card style={{ padding: 12, width: "48.5%" }}>
      <Text tone="muted" size={12} weight="medium">
        {label}
      </Text>
      <Text weight="display" size={22} style={{ fontVariant: ["tabular-nums"], color: tone === "good" ? GOOD : tone === "bad" ? BAD : undefined }}>
        {$(cents)}
      </Text>
      {note && (
        <Text tone="muted" size={11}>
          {note}
        </Text>
      )}
    </Card>
  );
}

function Section({ title, action, children }: { title: string; action?: { label: string; onPress: () => void }; children: React.ReactNode }) {
  return (
    <Card style={{ padding: 12, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline" }}>
        <Text weight="semibold" size={16} style={{ flex: 1 }}>
          {title}
        </Text>
        {action && (
          <Pressable hitSlop={8} onPress={action.onPress}>
            <Text tone="accent" size={13} weight="medium">
              {action.label}
            </Text>
          </Pressable>
        )}
      </View>
      {children}
    </Card>
  );
}

export function OverviewView({
  ctx,
  period,
  setPeriod,
  openSpending,
}: {
  ctx: BudgetCtx;
  period: PeriodKind;
  setPeriod: (p: PeriodKind) => void;
  openSpending: (filter?: { categoryId?: string; personId?: string; merchant?: string }) => void;
}) {
  const c = useColors();
  const range = periodRange(period, ctx.today, ctx.weekStart);
  const q = useTransactions(range);
  const snaps = useSnapshots(addDaysToKey(ctx.today, -365));
  const inScope = useMemo(() => (q.data ?? []).filter((t) => ctx.spendingIds.has(t.account_id)), [q.data, ctx.spendingIds]);
  const s = useMemo(() => summarizeSpending(inScope, ctx.categories, range), [inScope, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const balances = summarizeBalances(ctx.balanceAccounts);
  const isMonth = period === "this_month" || period === "last_month";
  const limits = isMonth ? scopeBudgets(ctx) : [];
  const overall = overallBudget(limits);
  const limitFor = new Map(limits.filter((b) => b.category_id && !b.merchant).map((b) => [b.category_id!, b.amount_cents]));
  const pace = period === "this_month" ? monthElapsed(range, ctx.today) : undefined;
  const top = s.byCategory.slice(0, 8);
  const maxCat = Math.max(1, ...top.map((x) => Math.max(x.cents, limitFor.get(x.category.id) ?? 0)));
  const trend = useMemo(() => {
    const ids = new Set(ctx.balanceAccounts.map((a) => a.id));
    return netWorthSeries((snaps.data ?? []).filter((x) => ids.has(x.account_id)), ctx.balanceAccounts);
  }, [snaps.data, ctx.balanceAccounts]);
  const family = ctx.scope.kind === "family";
  const people = useMemo(() => (family ? spendingByPerson(inScope, ctx.categories, range) : []), [family, inScope, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const maxPerson = Math.max(1, ...people.map((p) => p.spent));
  const merchants = useMemo(() => spendingByMerchant(inScope, ctx.categories, range).slice(0, 5), [inScope, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const recent = inScope.filter((t) => !t.hidden).slice(0, 6);

  return (
    <View style={{ gap: 14 }}>
      <PeriodPicker value={period} onChange={setPeriod} range={range} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Tile label="Spent" cents={s.spent} note={overall ? `of ${$(overall.amount_cents)} limit` : `${s.count} transactions`} />
        <Tile label="Income" cents={s.income} tone="good" />
        <Tile label="Left over" cents={s.income - s.spent} tone={s.income - s.spent < 0 ? "bad" : undefined} />
        <Tile label="Net worth" cents={balances.netWorth} note={`Cash ${$(balances.cash)} · Cards ${$(balances.credit)}`} />
      </View>

      {overall && (
        <Card style={{ padding: 12, gap: 6 }}>
          <View style={{ flexDirection: "row" }}>
            <Text weight="semibold" size={14} style={{ flex: 1 }}>
              Monthly limit
            </Text>
            <Text size={14} style={{ fontVariant: ["tabular-nums"] }}>
              {$(s.spent)} of {$(overall.amount_cents)}
            </Text>
          </View>
          <LimitBar p={limitProgress(s.spent, overall.amount_cents)} pace={pace} />
          {pace != null && (
            <Text tone="muted" size={12}>
              {Math.round(pace * 100)}% of the month gone
            </Text>
          )}
        </Card>
      )}

      <Section title="Where it went" action={{ label: "All transactions", onPress: () => openSpending() }}>
        {q.isLoading && <Text tone="muted">Loading…</Text>}
        {q.data && top.length === 0 && <Text tone="muted">No spending in this period yet.</Text>}
        {top.map((x) => {
          const lim = limitFor.get(x.category.id);
          const p = lim ? limitProgress(x.cents, lim) : null;
          return (
            <Pressable key={x.category.id} onPress={() => openSpending({ categoryId: x.category.id })} style={{ gap: 5 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <CategoryDot color={x.category.color} />
                <Text size={14} style={{ flex: 1 }}>
                  {x.category.name}
                </Text>
                <Text size={14} style={{ fontVariant: ["tabular-nums"] }}>
                  {$(x.cents)}
                </Text>
                {lim != null && (
                  <Text tone="muted" size={12} style={{ width: 70, textAlign: "right", fontVariant: ["tabular-nums"] }}>
                    of {$(lim)}
                  </Text>
                )}
              </View>
              {p ? <LimitBar p={p} pace={pace} /> : <PlainBar ratio={Math.max(0, x.cents) / maxCat} color={x.category.color} />}
            </Pressable>
          );
        })}
        {s.byCategory.length > top.length && (
          <Text tone="muted" size={12}>
            and {s.byCategory.length - top.length} more categories
          </Text>
        )}
      </Section>

      {family && people.length > 0 && (
        <Section title="By person">
          {people.map((p) => {
            const person = ctx.people.get(p.user_id);
            const color = person?.avatar_color ?? "#9ca3af";
            return (
              <Pressable key={p.user_id} onPress={() => openSpending({ personId: p.user_id })} style={{ gap: 5 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Avatar name={person?.display_name ?? "?"} color={color} size={22} ring={false} />
                  <Text weight="medium" size={14} style={{ flex: 1 }}>
                    {p.user_id === ctx.me ? "You" : (person?.display_name ?? "Family member")}
                  </Text>
                  <Text size={14} style={{ fontVariant: ["tabular-nums"] }}>
                    {$(p.spent)}
                  </Text>
                  <Text tone="muted" size={12} style={{ width: 40, textAlign: "right" }}>
                    {s.spent > 0 ? `${Math.round((p.spent / s.spent) * 100)}%` : ""}
                  </Text>
                </View>
                <PlainBar ratio={Math.max(0, p.spent) / maxPerson} color={color} />
                {p.byCategory.length > 0 && (
                  <Text tone="muted" size={12} numberOfLines={1}>
                    {p.byCategory
                      .slice(0, 3)
                      .map((x) => `${x.category.name} ${$(x.cents)}`)
                      .join(" · ")}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </Section>
      )}

      {merchants.length > 0 && (
        <Section title="Top retailers" action={{ label: "See all", onPress: () => openSpending() }}>
          {merchants.map((m, i) => (
            <View key={m.key}>
              {i > 0 && <Divider inset={0} />}
              <Pressable onPress={() => openSpending({ merchant: m.key })} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}>
                <Logo url={m.logo_url} size={22} />
                <Text size={14} numberOfLines={1} style={{ flex: 1 }}>
                  {m.name}
                </Text>
                <Text tone="muted" size={12}>
                  {m.count}×
                </Text>
                <Text size={14} style={{ width: 76, textAlign: "right", fontVariant: ["tabular-nums"] }}>
                  {$(m.cents)}
                </Text>
              </Pressable>
            </View>
          ))}
        </Section>
      )}

      <Section title="Net worth">
        {trend.length >= 2 ? (
          <LineChart
            unitLabel="$"
            formatTick={(v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))}
            points={trend.map((p) => ({
              t: Date.parse(`${p.day}T12:00:00Z`),
              y: Math.round(p.cents / 100),
              label: fmtDay(p.day, { month: "short", day: "numeric", year: "numeric" }),
              value: $(p.cents),
            }))}
          />
        ) : (
          <Text tone="muted" size={14}>
            {$(balances.netWorth)} today. Ourly saves your balances every day, so the trend line fills in from here.
          </Text>
        )}
        <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
          {(
            [
              ["Cash", balances.cash],
              ["Investments", balances.investments],
              ["Cards owed", balances.credit],
              ["Loans owed", balances.loans],
            ] as const
          ).map(([label, v]) => (
            <View key={label} style={{ width: "50%" }}>
              <Text tone="muted" size={12}>
                {label}
              </Text>
              <Text weight="semibold" style={{ fontVariant: ["tabular-nums"], color: c.ink }}>
                {$(v)}
              </Text>
            </View>
          ))}
        </View>
      </Section>

      {recent.length > 0 && (
        <Section title="Recent">
          <View>
            {recent.map((t, i) => (
              <View key={t.id}>
                {i > 0 && <Divider inset={0} />}
                <TransactionRow tx={t} ctx={ctx} showOwner={family} />
              </View>
            ))}
          </View>
        </Section>
      )}
    </View>
  );
}
