/** Budget, same as the website: Overview, Spending, Budgets and Accounts, for me or a family. */
import { dateKey, scopeAccounts, type BudgetScope, type PeriodKind } from "@ourly/core";
import { useBankData, useBudgets } from "@ourly/data";
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { Screen } from "@/components/Screen";
import { AccountsView } from "@/components/budget/AccountsView";
import { BudgetsView } from "@/components/budget/BudgetsView";
import { LinkBankButton } from "@/components/budget/LinkBankButton";
import { OverviewView } from "@/components/budget/OverviewView";
import { SpendingView } from "@/components/budget/SpendingView";
import type { BudgetCtx } from "@/components/budget/shared";
import { Card, Chip, ErrorNote, Segmented, Text } from "@/components/ui";
import { useAppData } from "@/lib/appData";
import { tap } from "@/lib/haptics";
import { usePref } from "@/lib/prefs";

type Tab = "overview" | "spending" | "budgets" | "accounts";
type Filter = { categoryId?: string; personId?: string; merchant?: string };

export default function BudgetScreen() {
  const app = useAppData();
  const q = useBankData();
  const budgetsQ = useBudgets();
  const [tab, setTab] = useState<Tab>("overview");
  const [period, setPeriod] = useState<PeriodKind>("this_month");
  const [scopeId, setScopeId] = usePref("budgetScope", "mine");
  const [filter, setFilter] = useState<Filter>({});
  const [pulled, setPulled] = useState(false);

  const family = app.families.find((f) => f.id === scopeId);
  const scope: BudgetScope = family ? { kind: "family", familyId: family.id } : { kind: "mine" };
  const data = q.data;
  const me = app.me?.id;
  const ctx = useMemo<BudgetCtx | null>(() => {
    if (!data || !me) return null;
    const { balances, spendingIds } = scopeAccounts(scope, data.accounts, data.shares, me);
    return {
      scope,
      me,
      tz: app.tz,
      weekStart: app.weekStart,
      today: dateKey(new Date(), app.tz),
      data,
      balanceAccounts: balances,
      spendingIds,
      budgets: budgetsQ.data ?? [],
      categories: data.categories,
      categoryById: new Map(data.categories.map((x) => [x.id, x])),
      accountById: new Map(data.accounts.map((a) => [a.id, a])),
      people: app.people,
      familyName: family?.name,
    };
  }, [data, me, scope.kind, family?.id, app.tz, app.weekStart, budgetsQ.data, app.people]); // eslint-disable-line react-hooks/exhaustive-deps

  const noBanks = data && data.connections.length === 0 && scope.kind === "mine";
  const openSpending = (f: Filter = {}) => {
    setFilter(f);
    setTab("spending");
  };
  const error = q.error ?? budgetsQ.error;

  return (
    <Screen
      title="Budget"
      onRefresh={async () => {
        setPulled(true);
        await Promise.all([q.refetch(), budgetsQ.refetch()]);
        setPulled(false);
      }}
      refreshing={pulled && q.isFetching}
    >
      <Segmented
        value={tab}
        onChange={(t) => {
          tap();
          setTab(t);
          setFilter({});
        }}
        options={[
          { value: "overview", label: "Overview" },
          { value: "spending", label: "Spending" },
          { value: "budgets", label: "Budgets" },
          { value: "accounts", label: "Accounts" },
        ]}
      />
      {app.families.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {[{ id: "mine", name: "Mine" }, ...app.families.map((f) => ({ id: f.id, name: f.name }))].map((s) => (
            <Chip key={s.id} label={s.name} selected={(family?.id ?? "mine") === s.id} onPress={() => setScopeId(s.id)} />
          ))}
        </ScrollView>
      )}
      <ErrorNote error={error} />
      {!ctx && !error && <Text tone="muted">Loading…</Text>}
      {noBanks && (
        <Card style={{ padding: 18, gap: 10, alignItems: "center" }}>
          <Text weight="display" size={20}>
            Link your first bank
          </Text>
          <Text tone="muted" size={14} style={{ textAlign: "center" }}>
            Ourly uses Plaid to read balances and transactions. You sign in to your bank inside Plaid's window; Ourly never sees your bank password. Your accounts stay private
            until you share them with a family.
          </Text>
          <View style={{ alignSelf: "stretch" }}>
            <LinkBankButton title="Link a bank" />
          </View>
        </Card>
      )}
      {ctx &&
        !noBanks &&
        (tab === "overview" ? (
          <OverviewView ctx={ctx} period={period} setPeriod={setPeriod} openSpending={openSpending} />
        ) : tab === "spending" ? (
          <SpendingView
            key={`${scopeId}-${filter.categoryId ?? ""}-${filter.personId ?? ""}-${filter.merchant ?? ""}`}
            ctx={ctx}
            period={period}
            setPeriod={setPeriod}
            initialCategory={filter.categoryId}
            initialPerson={filter.personId}
            initialMerchant={filter.merchant}
          />
        ) : tab === "budgets" ? (
          <BudgetsView key={scopeId} ctx={ctx} />
        ) : (
          <AccountsView data={ctx.data} ctx={ctx} families={app.families} />
        ))}
    </Screen>
  );
}
