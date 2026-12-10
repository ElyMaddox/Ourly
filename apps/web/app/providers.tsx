"use client";
import { OurlyProvider } from "@ourly/data";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ToastProvider } from "@/components/Toast";
import { getSupabase } from "@/lib/supabase";

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: true } } }),
  );
  // Drop everything cached for the last account when it signs out, so the next
  // person to sign in on this device never sees it, even for a moment.
  useEffect(() => {
    const { data } = getSupabase().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") qc.clear();
    });
    return () => data.subscription.unsubscribe();
  }, [qc]);
  return (
    <QueryClientProvider client={qc}>
      <OurlyProvider client={getSupabase()}>
        <ToastProvider>{children}</ToastProvider>
      </OurlyProvider>
    </QueryClientProvider>
  );
}
