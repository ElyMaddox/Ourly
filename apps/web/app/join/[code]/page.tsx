"use client";
import { joinFamily } from "@ourly/data";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";

export default function JoinPage() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const [message, setMessage] = useState("Joining…");

  useEffect(() => {
    const sb = getSupabase();
    sb.auth.getSession().then(async ({ data }) => {
      if (!data.session) {
        router.replace(`/login?next=${encodeURIComponent(`/join/${code}`)}`);
        return;
      }
      try {
        await joinFamily(sb, code);
        router.replace("/family");
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "Could not join.");
      }
    });
  }, [code, router]);

  return <main className="flex h-full items-center justify-center p-6 text-sm text-ink-muted">{message}</main>;
}
