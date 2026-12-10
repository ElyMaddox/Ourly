/**
 * Opens Plaid Link with the native SDK. Without connectionId it links a new bank;
 * with one it reopens that bank so the person can sign in again ("Fix connection").
 * The link token and the token exchange go through the website's /api/plaid routes.
 */
import { createLinkToken, exchangePublicToken, refreshBalances, useBudgetMutation } from "@ourly/data";
import { useState } from "react";
import { View } from "react-native";
import { createPlaidLinkSession } from "react-native-plaid-link-sdk";
import { success } from "@/lib/haptics";
import { Button, Text } from "../ui";

export function LinkBankButton({ connectionId, kind = "primary", title }: { connectionId?: string; kind?: "primary" | "secondary" | "plain"; title: string }) {
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const getToken = useBudgetMutation((sb) => createLinkToken(sb, connectionId));
  const finish = useBudgetMutation(
    async (sb, v: { publicToken: string; institution: { id?: string | null; name?: string | null } | null }): Promise<unknown> =>
      connectionId ? refreshBalances(sb, connectionId) : exchangePublicToken(sb, v.publicToken, v.institution),
  );

  async function start() {
    setError(null);
    setOpening(true);
    try {
      const { link_token } = await getToken.mutateAsync(undefined);
      const session = await createPlaidLinkSession({
        token: link_token,
        onSuccess: (s) => {
          if (!s.publicToken && !connectionId) return setError("Plaid didn't return a token. Try again.");
          finish.mutate(
            { publicToken: s.publicToken ?? "", institution: s.metadata.institution ? { id: s.metadata.institution.id, name: s.metadata.institution.name } : null },
            { onError: (e) => setError(e.message), onSuccess: () => success() },
          );
        },
        onExit: (e) => {
          if (e.error?.displayMessage || e.error?.errorMessage) setError(e.error.displayMessage || e.error.errorMessage);
        },
        onEvent: () => {},
      });
      await session.open(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOpening(false);
    }
  }

  return (
    <View style={{ gap: 4 }}>
      <Button kind={kind} title={finish.isPending ? "Loading accounts…" : title} busy={opening || getToken.isPending || finish.isPending} onPress={() => void start()} />
      {error && (
        <Text size={12} style={{ color: "#b91c1c" }}>
          {error}
        </Text>
      )}
    </View>
  );
}
