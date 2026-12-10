/** Monthly limits for me or the family, with this month's progress (the website's Budgets tab). */
import { formatMoney, limitProgress, monthElapsed, monthLabel, monthRange, shiftMonth, spendingByPerson, summarizeSpending, type Budget, type BudgetCategory } from "@ourly/core";
import { setBudget, useBudgetMutation, useTransactions } from "@ourly/data";
import { useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { pick } from "@/lib/pick";
import { fonts, useColors } from "@/lib/theme";
import { Button, Card, Divider, ErrorNote, IconButton, Text } from "../ui";
import { CategoryDot, categorySort, LimitBar, parseMoney, scopeBudgets, STATE_COLOR, type BudgetCtx } from "./shared";

const $ = (cents: number) => formatMoney(cents, "USD", { whole: true });
type Owner = { userId: string } | { familyId: string };

export function BudgetsView({ ctx }: { ctx: BudgetCtx }) {
  const c = useColors();
  const thisMonth = ctx.today.slice(0, 8) + "01";
  const [month, setMonth] = useState(thisMonth);
  const range = monthRange(month);
  const q = useTransactions(range);
  const inScope = useMemo(() => (q.data ?? []).filter((t) => ctx.spendingIds.has(t.account_id)), [q.data, ctx.spendingIds]);
  const summary = useMemo(() => summarizeSpending(inScope, ctx.categories, range), [inScope, ctx.categories, range.start]); // eslint-disable-line react-hooks/exhaustive-deps
  const spentBy = new Map(summary.byCategory.map((x) => [x.category.id, x.cents]));
  const people = useMemo(() => (ctx.scope.kind === "family" ? spendingByPerson(inScope, ctx.categories, range) : []), [ctx.scope.kind, inScope, ctx.categories, range.start]); // eslint-disable-line react-hooks/exhaustive-deps
  const splitFor = (categoryId: string | null): string | undefined => {
    if (people.length < 2) return undefined;
    return people
      .map((p) => {
        const cents = categoryId == null ? p.spent : (p.byCategory.find((x) => x.category.id === categoryId)?.cents ?? 0);
        return `${p.user_id === ctx.me ? "You" : (ctx.people.get(p.user_id)?.display_name ?? "Member")} ${$(cents)}`;
      })
      .join(" · ");
  };
  const limits = scopeBudgets(ctx);
  const overall = limits.find((b) => b.category_id == null);
  const perCategory = limits
    .filter((b) => b.category_id != null && ctx.categoryById.has(b.category_id))
    .sort((a, b) => categorySort(ctx.categoryById.get(a.category_id!)!, ctx.categoryById.get(b.category_id!)!));
  const pace = monthElapsed(range, ctx.today);
  const owner: Owner = ctx.scope.kind === "mine" ? { userId: ctx.me } : { familyId: ctx.scope.familyId };
  const unlimited = summary.byCategory.filter((x) => !limits.some((b) => b.category_id === x.category.id));
  const free = ctx.categories.filter((x) => x.kind === "expense" && !limits.some((b) => b.category_id === x.id)).sort(categorySort);
  const isCurrent = month === thisMonth;

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}>
        <IconButton icon="chevron.left" label="Previous month" onPress={() => setMonth(shiftMonth(month, -1))} />
        <Text weight="display" size={19} style={{ minWidth: 160, textAlign: "center" }}>
          {monthLabel(month)}
        </Text>
        <IconButton icon="chevron.right" label="Next month" onPress={() => setMonth(shiftMonth(month, 1))} />
      </View>
      {!isCurrent && <Button kind="plain" title="This month" onPress={() => setMonth(thisMonth)} style={{ paddingVertical: 2 }} />}
      <Text tone="muted" size={14}>
        {ctx.scope.kind === "mine"
          ? "Your limits count spending from your own accounts. Only you can see them."
          : `Family limits count spending from accounts shared in full with ${ctx.familyName ?? "this family"}. Anyone in the family can change them.`}
      </Text>
      <ErrorNote error={q.error} />
      <Card>
        <LimitRow label="All spending" color="#57534e" spent={summary.spent} budget={overall} pace={isCurrent ? pace : undefined} owner={owner} categoryId={null} split={splitFor(null)} />
        {perCategory.map((b) => {
          const cat = ctx.categoryById.get(b.category_id!)!;
          return (
            <View key={b.id}>
              <Divider inset={0} />
              <LimitRow label={cat.name} color={cat.color} spent={spentBy.get(cat.id) ?? 0} budget={b} pace={isCurrent ? pace : undefined} owner={owner} categoryId={cat.id} split={splitFor(cat.id)} />
            </View>
          );
        })}
        <AddLimit free={free} owner={owner} />
      </Card>
      {unlimited.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text tone="muted" weight="semibold" size={14}>
            Spending with no limit
          </Text>
          <Card>
            {unlimited.map((x, i) => (
              <View key={x.category.id}>
                {i > 0 && <Divider inset={0} />}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 12 }}>
                  <CategoryDot color={x.category.color} />
                  <Text size={14} style={{ flex: 1 }}>
                    {x.category.name}
                  </Text>
                  <Text size={14} style={{ fontVariant: ["tabular-nums"], color: c.ink }}>
                    {$(x.cents)}
                  </Text>
                </View>
              </View>
            ))}
          </Card>
        </View>
      )}
    </View>
  );
}

function MoneyInput({ value, onChange, onSubmit }: { value: string; onChange: (v: string) => void; onSubmit: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Text tone="muted">$</Text>
      <TextInput
        autoFocus
        keyboardType="decimal-pad"
        placeholder="per month"
        placeholderTextColor={c.inkMuted}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        returnKeyType="done"
        style={{ width: 110, borderWidth: 1, borderColor: c.lineStrong, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 7, fontFamily: fonts.regular, fontSize: 15, color: c.ink, backgroundColor: c.surface }}
      />
    </View>
  );
}

function LimitRow({ label, color, spent, budget, pace, owner, categoryId, split }: { label: string; color: string; spent: number; budget: Budget | undefined; pace?: number; owner: Owner; categoryId: string | null; split?: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(budget ? String(budget.amount_cents / 100) : "");
  const save = useBudgetMutation((sb, cents: number | null) => setBudget(sb, owner, categoryId, cents));
  const p = budget ? limitProgress(spent, budget.amount_cents) : null;
  const submit = () => {
    const cents = parseMoney(text);
    if (cents != null) save.mutate(cents, { onSuccess: () => setEditing(false) });
  };
  return (
    <View style={{ padding: 12, gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <CategoryDot color={color} />
        <Text weight="medium" size={14} style={{ flex: 1 }}>
          {label}
        </Text>
        <Text size={14} style={{ fontVariant: ["tabular-nums"] }}>
          {$(spent)}
          {budget && <Text tone="muted" size={14}>{` of ${$(budget.amount_cents)}`}</Text>}
        </Text>
        {!editing && (
          <Pressable hitSlop={8} onPress={() => setEditing(true)}>
            <Text tone="accent" size={13} weight="medium">
              {budget ? "Edit" : "Set limit"}
            </Text>
          </Pressable>
        )}
      </View>
      {p && (
        <>
          <LimitBar p={p} pace={pace} />
          <Text size={12} style={{ color: p.state === "ok" ? undefined : STATE_COLOR[p.state] }} tone="muted">
            {p.remaining >= 0 ? `${$(p.remaining)} left` : `${$(-p.remaining)} over`} · {Math.round(p.ratio * 100)}% used
          </Text>
        </>
      )}
      {split && (
        <Text tone="muted" size={12}>
          {split}
        </Text>
      )}
      {editing && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <MoneyInput value={text} onChange={setText} onSubmit={submit} />
          <Button title="Save" onPress={submit} disabled={save.isPending || parseMoney(text) == null} style={{ paddingVertical: 8 }} />
          {budget && <Button kind="plain" title="Remove" onPress={() => save.mutate(null, { onSuccess: () => setEditing(false) })} style={{ paddingVertical: 8 }} />}
          <Button kind="plain" title="Cancel" onPress={() => setEditing(false)} style={{ paddingVertical: 8 }} />
          <ErrorNote error={save.error} />
        </View>
      )}
    </View>
  );
}

function AddLimit({ free, owner }: { free: BudgetCategory[]; owner: Owner }) {
  const c = useColors();
  const [categoryId, setCategoryId] = useState("");
  const [text, setText] = useState("");
  const save = useBudgetMutation((sb, v: { categoryId: string; cents: number }) => setBudget(sb, owner, v.categoryId, v.cents));
  if (!free.length) return null;
  const cents = parseMoney(text);
  const cat = free.find((x) => x.id === categoryId);
  const submit = () => {
    if (!categoryId || cents == null) return;
    save.mutate(
      { categoryId, cents },
      {
        onSuccess: () => {
          setCategoryId("");
          setText("");
        },
      },
    );
  };
  return (
    <View style={{ borderTopWidth: 1, borderColor: c.line, padding: 12, gap: 8 }}>
      <Pressable onPress={() => pick("Add a category limit", free.map((x) => ({ label: x.name, value: x.id })), categoryId, setCategoryId)}>
        <Text tone="accent" weight="medium" size={14}>
          {cat ? `Limit for ${cat.name}` : "+ Add a category limit…"}
        </Text>
      </Pressable>
      {categoryId && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <MoneyInput value={text} onChange={setText} onSubmit={submit} />
          <Button title="Add" onPress={submit} disabled={save.isPending || cents == null} style={{ paddingVertical: 8 }} />
        </View>
      )}
      <ErrorNote error={save.error} />
    </View>
  );
}
