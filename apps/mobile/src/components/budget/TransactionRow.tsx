/** One transaction; tap to recategorize, hide or add a note (the website's TransactionRow). */
import { accountLabel, categoryOf, formatMoney, type BankTransaction } from "@ourly/core";
import { createCategory, setMerchantRule, updateTransaction, useBudgetMutation, useClient } from "@ourly/data";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Modal, Pressable, ScrollView, Switch, View } from "react-native";
import { useColors } from "@/lib/theme";
import { Avatar } from "../Avatar";
import { Button, ErrorNote, Field, Text } from "../ui";
import { GOOD, Logo, pickCategory, type BudgetCtx } from "./shared";

export function TransactionRow({ tx, ctx, showOwner }: { tx: BankTransaction; ctx: BudgetCtx; showOwner?: boolean }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const other = ctx.categories.find((x) => x.key === "other");
  const cat = categoryOf(tx, ctx.categoryById, other);
  const account = ctx.accountById.get(tx.account_id);
  const owner = ctx.people.get(tx.user_id);
  const moneyIn = tx.amount_cents < 0;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, opacity: tx.hidden ? 0.5 : 1, backgroundColor: pressed ? c.surfaceMuted : "transparent" })}
      >
        <Logo url={tx.logo_url} color={cat?.color ?? "#9ca3af"} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text weight="medium" size={14} numberOfLines={1} style={{ flexShrink: 1 }}>
              {tx.merchant_name || tx.name}
            </Text>
            {tx.pending && (
              <View style={{ backgroundColor: c.surfaceMuted, borderRadius: 4, paddingHorizontal: 4 }}>
                <Text size={9} tone="muted" weight="semibold">
                  PENDING
                </Text>
              </View>
            )}
          </View>
          <Text tone="muted" size={12} numberOfLines={1}>
            {cat?.name ?? "Uncategorized"}
            {account ? ` · ${accountLabel(account)}` : ""}
            {tx.hidden ? " · hidden" : ""}
            {tx.note ? ` · ${tx.note}` : ""}
          </Text>
        </View>
        {showOwner && owner && <Avatar name={owner.display_name} color={owner.avatar_color} size={20} />}
        <Text weight="semibold" size={14} style={{ fontVariant: ["tabular-nums"], color: moneyIn ? GOOD : c.ink }}>
          {moneyIn ? "+" : ""}
          {formatMoney(Math.abs(tx.amount_cents), tx.currency)}
        </Text>
      </Pressable>
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        {open && <TransactionEditor tx={tx} ctx={ctx} onDone={() => setOpen(false)} />}
      </Modal>
    </>
  );
}

function TransactionEditor({ tx, ctx, onDone }: { tx: BankTransaction; ctx: BudgetCtx; onDone: () => void }) {
  const sb = useClient();
  const c = useColors();
  const other = ctx.categories.find((x) => x.key === "other");
  const [categoryId, setCategoryId] = useState(tx.category_id ?? other?.id ?? "");
  const [always, setAlways] = useState(false);
  const [note, setNote] = useState(tx.note ?? "");
  const [newName, setNewName] = useState<string | null>(null);
  const mine = tx.user_id === ctx.me;
  const save = useBudgetMutation(async (_sb, v: { hidden?: boolean } | void) => {
    let cid = categoryId;
    if (newName != null && newName.trim()) cid = (await createCategory(sb, { name: newName.trim().slice(0, 40), color: "#64748b" })).id;
    const changes: Parameters<typeof updateTransaction>[2] = { note: note.trim() || null };
    if (cid !== (tx.category_id ?? other?.id)) Object.assign(changes, { category_id: cid, category_by_user: true });
    if (v && "hidden" in v) changes.hidden = v.hidden;
    await updateTransaction(sb, tx.id, changes);
    if (always && mine && cid) await setMerchantRule(sb, ctx.me, tx, cid);
  });
  const done = { onSuccess: onDone };
  const cat = ctx.categoryById.get(categoryId);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Button kind="plain" title="Cancel" onPress={onDone} />
        <Text weight="semibold" size={17} numberOfLines={1} style={{ flex: 1, textAlign: "center" }}>
          {tx.merchant_name || tx.name}
        </Text>
        <Button kind="plain" title="Save" busy={save.isPending} onPress={() => save.mutate(undefined, done)} />
      </View>
      <Text tone="muted" size={13}>
        {formatMoney(Math.abs(tx.amount_cents), tx.currency)} · {tx.name}
        {tx.date ? ` · ${tx.date}` : ""}
        {tx.pfc_detailed ? ` · Plaid: ${tx.pfc_detailed.toLowerCase().replace(/_/g, " ")}` : ""}
      </Text>
      {newName == null ? (
        <Pressable
          onPress={() => pickCategory(ctx.categories, categoryId, setCategoryId, { create: () => setNewName("") })}
          style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 14 }}
        >
          <Text style={{ flex: 1 }}>Category</Text>
          {cat && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: cat.color }} />}
          <Text tone="accent" weight="medium">
            {cat?.name ?? "Pick one"}
          </Text>
          <SymbolView name="chevron.up.chevron.down" size={12} tintColor={c.inkMuted} />
        </Pressable>
      ) : (
        <Field autoFocus placeholder="New category name" maxLength={40} value={newName} onChangeText={setNewName} />
      )}
      <Field placeholder="Note" maxLength={500} value={note} onChangeText={setNote} />
      {mine && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={{ flex: 1 }} size={14}>
            Always use this category for {tx.merchant_name || tx.name}
          </Text>
          <Switch value={always} onValueChange={setAlways} trackColor={{ true: c.accent }} />
        </View>
      )}
      <ErrorNote error={save.error} />
      <Button title="Save" busy={save.isPending} onPress={() => save.mutate(undefined, done)} />
      <Button kind="secondary" title={tx.hidden ? "Count it again" : "Hide from totals"} disabled={save.isPending} onPress={() => save.mutate({ hidden: !tx.hidden }, done)} />
    </ScrollView>
  );
}
