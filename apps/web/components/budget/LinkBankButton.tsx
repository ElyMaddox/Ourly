"use client";
import { createLinkToken, exchangePublicToken, refreshBalances, useBudgetMutation } from "@ourly/data";
import { useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";

/**
 * Opens Plaid Link. Without connectionId it links a new bank; with one it
 * reopens that bank so the person can sign in again ("Fix connection").
 */
export function LinkBankButton({
  connectionId,
  className = "btn-primary",
  children,
}: {
  connectionId?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const getToken = useBudgetMutation((sb) => createLinkToken(sb, connectionId));
  const finish = useBudgetMutation(
    async (sb, v: { publicToken: string; institution: { id?: string | null; name?: string | null } | null }): Promise<unknown> =>
      // In update mode the access token stays the same; just pull fresh balances.
      connectionId ? refreshBalances(sb, connectionId) : exchangePublicToken(sb, v.publicToken, v.institution),
  );

  const { open, ready } = usePlaidLink({
    token,
    onSuccess: (publicToken, metadata) => {
      setToken(null);
      // Update mode may return no public token; a new link always has one.
      if (!publicToken && !connectionId) return setError("Plaid didn't return a token. Try again.");
      finish.mutate(
        { publicToken: publicToken ?? "", institution: metadata.institution ? { id: metadata.institution.institution_id, name: metadata.institution.name } : null },
        { onError: (e) => setError(e.message) },
      );
    },
    onExit: (err) => {
      setToken(null);
      if (err?.display_message || err?.error_message) setError(err.display_message || err.error_message);
    },
  });

  // Open as soon as Link has loaded with the fresh token.
  useEffect(() => {
    if (token && ready) open();
  }, [token, ready, open]);

  const busy = getToken.isPending || finish.isPending || (token != null && !ready);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        className={className}
        disabled={busy}
        onClick={() => {
          setError(null);
          getToken.mutate(undefined, { onSuccess: (r) => setToken(r.link_token), onError: (e) => setError(e.message) });
        }}
      >
        {finish.isPending ? "Loading accounts…" : busy ? "Opening…" : children}
      </button>
      {error && <span className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
