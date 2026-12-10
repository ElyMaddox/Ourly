/** Every transaction for the period with filters (the website's Spending tab). */
import { accountLabel, categoryOf, formatMoney, merchantKey, periodRange, spendingByMerchant, summarizeSpending, type PeriodKind } from "@ourly/core";
import { useTransactions } from "@ourly/data";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { pick } from "@/lib/pick";
import { useColors } from "@/lib/theme";
import { Button, Card, Divider, ErrorNote, Field, Text } from "../ui";
import { CategoryDot, fmtDay, GOOD, Logo, PeriodPicker, pickCategory, type BudgetCtx } from "./shared";
import { TransactionRow } from "./TransactionRow";

const $ = (cents: number) => formatMoney(cents, "USD", { whole: true });

function Filter({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 }}>
      <Text size={13} numberOfLines={1}>
        {label}
      </Text>
      <SymbolView name="chevron.down" size={10} tintColor={c.inkMuted} />
    </Pressable>
  );
}

export function SpendingView({
  ctx,
  period,
  setPeriod,
  initialCategory,
  initialPerson,
  initialMerchant,
}: {
  ctx: BudgetCtx;
  period: PeriodKind;
  setPeriod: (p: PeriodKind) => void;
  initialCategory?: string;
  initialPerson?: string;
  initialMerchant?: string;
}) {
  const c = useColors();
  const range = periodRange(period, ctx.today, ctx.weekStart);
  const q = useTransactions(range);
  const [categoryId, setCategoryId] = useState(initialCategory ?? "");
  const [accountId, setAccountId] = useState("");
  const [search, setSearch] = useState("");
  const [personId, setPersonId] = useState(initialPerson ?? "");
  const [merchant, setMerchant] = useState(initialMerchant ?? "");
  const [showMerchants, setShowMerchants] = useState(false);
  const other = ctx.categories.find((x) => x.key === "other");
  const allInScope = useMemo(() => (q.data ?? []).filter((t) => ctx.spendingIds.has(t.account_id)), [q.data, ctx.spendingIds]);
  const owners = useMemo(() => [...new Set(allInScope.map((t) => t.user_id))], [allInScope]);
  const inScope = useMemo(() => (personId ? allInScope.filter((t) => t.user_id === personId) : allInScope), [allInScope, personId]);
  const summary = useMemo(() => summarizeSpending(inScope, ctx.categories, range), [inScope, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => {
    const s = search.trim().toLowerCase();
    return inScope.filter(
      (t) =>
        (!categoryId || categoryOf(t, ctx.categoryById, other)?.id === categoryId) &&
        (!accountId || t.account_id === accountId) &&
        (!merchant || merchantKey(t) === merchant) &&
        (!s || `${t.merchant_name ?? ""} ${t.name} ${t.note ?? ""}`.toLowerCase().includes(s)),
    );
  }, [inScope, categoryId, accountId, merchant, search, ctx.categoryById, other]);
  const merchants = useMemo(() => spendingByMerchant(inScope, ctx.categories, range), [inScope, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const merchantInfo = merchant ? merchants.find((m) => m.key === merchant) : undefined;
  // With a category picked, the retailer list shows only that category's spending.
  const listMerchants = useMemo(() => categoryId
    ? spendingByMerchant(inScope.filter((t) => categoryOf(t, ctx.categoryById, other)?.id === categoryId), ctx.categories, range)
    : merchants, [categoryId, inScope, merchants, ctx.categoryById, ctx.categories, other, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const filteredSpent = useMemo(() => summarizeSpending(shown, ctx.categories, range).spent, [shown, ctx.categories, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const filtering = Boolean(categoryId || accountId || merchant || search.trim() || personId);
  const byDay = useMemo(() => {
    const m = new Map<string, typeof shown>();
    for (const t of shown) (m.get(t.date) ?? m.set(t.date, []).get(t.date)!).push(t);
    return [...m];
  }, [shown]);
  const spendAccounts = ctx.balanceAccounts.filter((a) => ctx.spendingIds.has(a.id));
  const family = ctx.scope.kind === "family";
  const personName = (id: string) => (id === ctx.me ? "You" : (ctx.people.get(id)?.display_name ?? "Family member"));

  return (
    <View style={{ gap: 12 }}>
      <PeriodPicker value={period} onChange={setPeriod} range={range} />
      <View style={{ flexDirection: "row", gap: 8 }}>
        {(
          [
            ["Spent", summary.spent, undefined],
            ["Income", summary.income, GOOD],
            ["Left over", summary.income - summary.spent, undefined],
          ] as const
        ).map(([label, v, color]) => (
          <Card key={label} style={{ flex: 1, padding: 10, alignItems: "center" }}>
            <Text tone="muted" size={12}>
              {label}
            </Text>
            <Text weight="semibold" style={{ fontVariant: ["tabular-nums"], color }}>
              {$(v)}
            </Text>
          </Card>
        ))}
      </View>

      {summary.byCategory.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {summary.byCategory.map((x) => {
            const on = categoryId === x.category.id;
            return (
              <Pressable
                key={x.category.id}
                onPress={() => setCategoryId(on ? "" : x.category.id)}
                style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : c.surface, paddingHorizontal: 10, paddingVertical: 5 }}
              >
                <CategoryDot color={x.category.color} size={8} />
                <Text size={12}>{x.category.name}</Text>
                <Text size={12} tone="muted" style={{ fontVariant: ["tabular-nums"] }}>
                  {$(x.cents)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <Card style={{ padding: 12 }}>
        <Pressable onPress={() => setShowMerchants(!showMerchants)} style={{ flexDirection: "row", alignItems: "baseline" }}>
          <Text weight="semibold" size={16} style={{ flex: 1 }}>
            {categoryId && ctx.categoryById.get(categoryId) ? `Top retailers in ${ctx.categoryById.get(categoryId)!.name}` : "Top retailers"}
          </Text>
          <Text tone="muted" size={12}>
            {showMerchants ? "Hide" : `Show all ${listMerchants.length}`}
          </Text>
        </Pressable>
        {(showMerchants ? listMerchants : listMerchants.slice(0, 5)).map((m, i) => (
          <View key={m.key}>
            {i > 0 && <Divider inset={0} />}
            <Pressable onPress={() => setMerchant(merchant === m.key ? "" : m.key)} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 }}>
              <Logo url={m.logo_url} size={22} />
              <Text size={14} numberOfLines={1} weight={merchant === m.key ? "semibold" : "regular"} tone={merchant === m.key ? "accent" : "ink"} style={{ flex: 1 }}>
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
        {listMerchants.length === 0 && (
          <Text tone="muted" size={14} style={{ marginTop: 6 }}>
            No spending in this period.
          </Text>
        )}
      </Card>

      {merchantInfo && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.accentSoft, borderRadius: 10, padding: 10 }}>
          <Text size={14} style={{ flex: 1 }}>
            <Text weight="bold" size={14}>
              {merchantInfo.name}
            </Text>
            : {formatMoney(merchantInfo.cents, "USD")} over {merchantInfo.count} purchase{merchantInfo.count === 1 ? "" : "s"},{" "}
            {formatMoney(Math.round(merchantInfo.cents / Math.max(1, merchantInfo.count)), "USD")} average
          </Text>
          <Button kind="plain" title="Clear" onPress={() => setMerchant("")} style={{ paddingVertical: 4 }} />
        </View>
      )}

      <Field placeholder="Search" value={search} onChangeText={setSearch} clearButtonMode="while-editing" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Filter
          label={categoryId ? (ctx.categoryById.get(categoryId)?.name ?? "Category") : "All categories"}
          onPress={() => pickCategory(ctx.categories, categoryId || undefined, setCategoryId, { all: "All categories" })}
        />
        {family && owners.length > 1 && (
          <Filter
            label={personId ? personName(personId) : "Everyone"}
            onPress={() => pick("Person", [{ label: "Everyone", value: "" }, ...owners.map((id) => ({ label: personName(id), value: id }))], personId, setPersonId)}
          />
        )}
        {spendAccounts.length > 1 && (
          <Filter
            label={accountId ? accountLabel(ctx.accountById.get(accountId)!) : "All accounts"}
            onPress={() =>
              pick(
                "Account",
                [{ label: "All accounts", value: "" }, ...spendAccounts.filter((a) => !personId || a.user_id === personId).map((a) => ({ label: accountLabel(a), value: a.id }))],
                accountId,
                setAccountId,
              )
            }
          />
        )}
      </View>

      {filtering && shown.length > 0 && (
        <Text tone="muted" size={14}>
          {shown.length} transaction{shown.length === 1 ? "" : "s"} · {formatMoney(filteredSpent, "USD")} spent
        </Text>
      )}
      <ErrorNote error={q.error} />
      {q.isLoading && <Text tone="muted">Loading transactions…</Text>}
      {q.data && shown.length === 0 && (
        <Card style={{ padding: 14 }}>
          <Text tone="muted" size={14}>
            {inScope.length === 0
              ? family
                ? "No transactions from accounts shared with this family in this period."
                : "No transactions in this period yet. New banks can take a few minutes to send their history."
              : "Nothing matches these filters."}
          </Text>
        </Card>
      )}
      {byDay.map(([day, txs]) => (
        <Card key={day} style={{ paddingHorizontal: 12 }}>
          <Text tone="muted" size={12} weight="semibold" style={{ paddingVertical: 7, borderBottomWidth: 1, borderColor: c.line }}>
            {fmtDay(day, { weekday: "short", month: "short", day: "numeric" })}
          </Text>
          {txs.map((t, i) => (
            <View key={t.id}>
              {i > 0 && <Divider inset={0} />}
              <TransactionRow tx={t} ctx={ctx} showOwner={family} />
            </View>
          ))}
        </Card>
      ))}
    </View>
  );
}
