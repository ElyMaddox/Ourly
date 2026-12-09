"use client";
import { OurlyProvider } from "@ourly/data";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { getSupabase } from "@/lib/supabase";

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: true } } }),
  );
  return (
    <QueryClientProvider client={qc}>
      <OurlyProvider client={getSupabase()}>{children}</OurlyProvider>
    </QueryClientProvider>
  );
}
