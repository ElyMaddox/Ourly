/** Linked banks and accounts: refresh, fix, remove, rename, hide and share (the website's Accounts tab). */
import {
  ACCOUNT_GROUP_LABELS,
  accountGroup,
  accountLabel,
  formatMoney,
  groupAccountsByConnection,
  isLiability,
  type AccountShare,
  type BankAccount,
  type BankConnection,
  type ShareLevel,
} from "@ourly/core";
import { refreshBalances, removeConnection, setAccountShare, updateBankAccount, useBudgetMutation, type BankData, type FamilyWithMembers } from "@ourly/data";
import { SymbolView } from "expo-symbols";
import { Alert, Pressable, View } from "react-native";
import { pick } from "@/lib/pick";
import { useColors } from "@/lib/theme";
import { Avatar } from "../Avatar";
import { Button, Card, Divider, ErrorNote, Text } from "../ui";
import { LinkBankButton } from "./LinkBankButton";
import type { BudgetCtx } from "./shared";

function ago(iso: string | null): string {
  if (!iso) return "never";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export function AccountsView({ data, ctx, families }: { data: BankData; ctx: BudgetCtx; families: FamilyWithMembers[] }) {
  const refreshAll = useBudgetMutation((sb) => refreshBalances(sb));
  if (ctx.scope.kind === "family") return <FamilyAccounts ctx={ctx} families={families} />;
  const groups = groupAccountsByConnection(data.connections, data.accounts.filter((a) => a.user_id === ctx.me));
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <LinkBankButton title="Link a bank" />
        </View>
        {groups.length > 0 && (
          <Button kind="secondary" style={{ flex: 1 }} title={refreshAll.isPending ? "Refreshing…" : "Refresh balances"} busy={refreshAll.isPending} onPress={() => refreshAll.mutate(undefined)} />
        )}
      </View>
      <ErrorNote error={refreshAll.error} />
      {refreshAll.data?.failed.map((f) => (
        <Text key={f.connection_id} tone="danger" size={13}>
          {data.connections.find((c) => c.id === f.connection_id)?.institution_name ?? "A bank"} couldn't update: {f.message}
        </Text>
      ))}
      {families.length > 0 && groups.length > 0 && (
        <Text tone="muted" size={14}>
          Accounts are private until you share them. <Text weight="bold" size={14}>Full</Text> shares the balance and every transaction;{" "}
          <Text weight="bold" size={14}>Balance</Text> shares only the balance.
        </Text>
      )}
      {groups.map((g) => (
        <ConnectionCard key={g.connection.id} connection={g.connection} accounts={g.accounts} shares={data.shares} families={families} />
      ))}
    </View>
  );
}

function Badge({ text, bg, fg }: { text: string; bg: string; fg: string }) {
  return (
    <View style={{ backgroundColor: bg, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
      <Text size={11} weight="medium" style={{ color: fg }}>
        {text}
      </Text>
    </View>
  );
}

function ConnectionCard({ connection, accounts, shares, families }: { connection: BankConnection; accounts: BankAccount[]; shares: AccountShare[]; families: FamilyWithMembers[] }) {
  const c = useColors();
  const remove = useBudgetMutation((sb) => removeConnection(sb, connection.id));
  const refresh = useBudgetMutation((sb) => refreshBalances(sb, connection.id));
  return (
    <Card style={{ padding: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Text weight="semibold" size={16}>
          {connection.institution_name}
        </Text>
        {connection.status === "needs_login" && <Badge text="Needs you to sign in again" bg="#fef3c7" fg="#78350f" />}
        {connection.status === "error" && <Badge text="Couldn't update" bg="#fee2e2" fg="#b91c1c" />}
        <Text tone="muted" size={12}>
          Updated {ago(connection.last_synced_at)}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          {connection.status === "needs_login" ? (
            <LinkBankButton connectionId={connection.id} kind="secondary" title="Fix connection" />
          ) : (
            <Button kind="secondary" title={refresh.isPending ? "Refreshing…" : "Refresh"} busy={refresh.isPending} onPress={() => refresh.mutate(undefined)} />
          )}
        </View>
        <Button
          kind="plain"
          title={remove.isPending ? "Removing…" : "Remove"}
          style={{ flex: 1 }}
          onPress={() =>
            Alert.alert(
              "Remove this bank?",
              "Removing deletes its accounts from Ourly. Plaid still counts it toward the 10-bank limit, so relinking uses another slot.",
              [
                { text: "Cancel", style: "cancel" },
                { text: "Remove", style: "destructive", onPress: () => remove.mutate(undefined) },
              ],
            )
          }
        />
      </View>
      <ErrorNote error={remove.error ?? refresh.error} />
      <View>
        {accounts.map((a, i) => (
          <View key={a.id}>
            {i > 0 && <Divider inset={0} />}
            <AccountRow account={a} shares={shares} families={families} />
          </View>
        ))}
        {accounts.length === 0 && (
          <Text tone="muted" size={14} style={{ paddingVertical: 8, color: c.inkMuted }}>
            No accounts shared from this bank.
          </Text>
        )}
      </View>
    </Card>
  );
}

function AccountRow({ account: a, shares, families }: { account: BankAccount; shares: AccountShare[]; families: FamilyWithMembers[] }) {
  const c = useColors();
  const save = useBudgetMutation((sb, changes: { display_name?: string | null; hidden?: boolean }) => updateBankAccount(sb, a.id, changes));
  const owed = isLiability(a.type);
  return (
    <View style={{ paddingVertical: 10, gap: 6, opacity: a.hidden ? 0.5 : 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable
          style={{ flex: 1, minWidth: 0 }}
          accessibilityHint="Rename this account"
          onPress={() =>
            Alert.prompt(
              "Rename account",
              `Leave empty to use "${a.name}".`,
              (text) => save.mutate({ display_name: text.trim() || null }),
              "plain-text",
              a.display_name ?? "",
            )
          }
        >
          <Text weight="medium" size={14} numberOfLines={1}>
            {accountLabel(a)}
          </Text>
          <Text tone="muted" size={12}>
            {ACCOUNT_GROUP_LABELS[accountGroup(a.type)]}
            {a.subtype ? ` · ${a.subtype}` : ""}
            {a.hidden ? " · hidden from totals" : ""}
          </Text>
        </Pressable>
        <View style={{ alignItems: "flex-end" }}>
          <Text weight="semibold" size={14} style={{ fontVariant: ["tabular-nums"] }}>
            {a.current_cents == null ? "—" : formatMoney(a.current_cents, a.currency)}
          </Text>
          <Text tone="muted" size={11} style={{ fontVariant: ["tabular-nums"] }}>
            {owed
              ? a.limit_cents != null
                ? `owed of ${formatMoney(a.limit_cents, a.currency, { whole: true })} limit`
                : "owed"
              : a.available_cents != null && a.available_cents !== a.current_cents
                ? `${formatMoney(a.available_cents, a.currency)} available`
                : ""}
          </Text>
        </View>
        <Pressable hitSlop={8} onPress={() => save.mutate({ hidden: !a.hidden })}>
          <Text tone="muted" size={12}>
            {a.hidden ? "Show" : "Hide"}
          </Text>
        </Pressable>
      </View>
      {families.map((f) => (
        <ShareSelect key={f.id} account={a} family={f} shares={shares} />
      ))}
      <ErrorNote error={save.error} />
      {save.isPending && <SymbolView name="arrow.triangle.2.circlepath" size={12} tintColor={c.inkMuted} />}
    </View>
  );
}

const SHARE_LABEL: Record<"" | ShareLevel, string> = { "": "Not shared", full: "Full", balance: "Balance only" };

function ShareSelect({ account, family, shares }: { account: BankAccount; family: FamilyWithMembers; shares: AccountShare[] }) {
  const c = useColors();
  const level: "" | ShareLevel = shares.find((s) => s.account_id === account.id && s.family_id === family.id)?.level ?? "";
  const set = useBudgetMutation((sb, l: ShareLevel | null) => setAccountShare(sb, account.id, family.id, l));
  return (
    <Pressable
      disabled={set.isPending}
      onPress={() =>
        pick(
          `Share with ${family.name}`,
          (["", "full", "balance"] as const).map((v) => ({ label: SHARE_LABEL[v], value: v })),
          level,
          (v) => set.mutate(v || null),
        )
      }
      style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
    >
      <Text tone="muted" size={12}>
        Share with {family.name}:
      </Text>
      <Text tone="accent" size={12} weight="medium">
        {SHARE_LABEL[level]}
      </Text>
      <SymbolView name="chevron.up.chevron.down" size={10} tintColor={c.inkMuted} />
      {set.error && (
        <Text size={12} style={{ color: "#b91c1c" }}>
          {set.error.message}
        </Text>
      )}
    </Pressable>
  );
}

function FamilyAccounts({ ctx, families }: { ctx: BudgetCtx; families: FamilyWithMembers[] }) {
  if (ctx.scope.kind !== "family") return null;
  const familyId = ctx.scope.familyId;
  const family = families.find((f) => f.id === familyId);
  const shares = ctx.data.shares.filter((s) => s.family_id === familyId);
  const owners = [...new Set(ctx.balanceAccounts.map((a) => a.user_id))];
  return (
    <View style={{ gap: 14 }}>
      <Text tone="muted" size={14}>
        These are the accounts people have shared with {family?.name ?? "this family"}. Share your own from the Accounts tab under Mine.
      </Text>
      {owners.length === 0 && (
        <Card style={{ padding: 14 }}>
          <Text tone="muted">Nobody has shared an account with this family yet.</Text>
        </Card>
      )}
      {owners.map((uid) => {
        const person = ctx.people.get(uid);
        return (
          <Card key={uid} style={{ padding: 12, gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {person && <Avatar name={person.display_name} color={person.avatar_color} size={24} ring={false} />}
              <Text weight="semibold" size={16}>
                {uid === ctx.me ? "Yours" : (person?.display_name ?? "Family member")}
              </Text>
            </View>
            {ctx.balanceAccounts
              .filter((a) => a.user_id === uid)
              .map((a, i) => {
                const level = shares.find((s) => s.account_id === a.id)?.level;
                return (
                  <View key={a.id}>
                    {i > 0 && <Divider inset={0} />}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text weight="medium" size={14} numberOfLines={1}>
                          {accountLabel(a)}
                        </Text>
                        <Text tone="muted" size={12}>
                          {ACCOUNT_GROUP_LABELS[accountGroup(a.type)]} · {level === "full" ? "Full" : "Balance only"}
                        </Text>
                      </View>
                      <Text weight="semibold" size={14} style={{ fontVariant: ["tabular-nums"] }}>
                        {a.current_cents == null ? "—" : formatMoney(a.current_cents, a.currency)}
                      </Text>
                    </View>
                  </View>
                );
              })}
          </Card>
        );
      })}
    </View>
  );
}
