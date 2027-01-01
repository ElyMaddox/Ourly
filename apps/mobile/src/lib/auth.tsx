import { sessionNeedsCode } from "@ourly/data";
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { supabase } from "./supabase";

interface AuthState {
  session: Session | null;
  /** Signed in with a password, but still owes a two-step sign-in code. */
  needsCode: boolean;
  /** True until the stored session has been read. */
  loading: boolean;
}

const AuthContext = createContext<AuthState>({ session: null, needsCode: false, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [state, setState] = useState<AuthState>({ session: null, needsCode: false, loading: true });
  const userId = useRef<string | null | undefined>(undefined);
  const owedCode = useRef(false);

  useEffect(() => {
    let alive = true;
    const apply = (session: Session | null) => {
      if (!alive) return;
      const id = session?.user.id ?? null;
      // Another account's data must never linger in the cache.
      if (userId.current !== undefined && userId.current !== id) qc.clear();
      userId.current = id;
      const needsCode = sessionNeedsCode(session);
      // Anything asked for before the code came back empty, so ask again.
      if (owedCode.current && !needsCode) void qc.invalidateQueries();
      owedCode.current = needsCode;
      setState({ session, needsCode, loading: false });
    };
    supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => apply(session));
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [qc]);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  return useContext(AuthContext);
}
