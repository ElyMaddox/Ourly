"use client";
/**
 * Small, app-wide notices ("Couldn't save: ..."). Background saves (checking
 * off, dragging, quick add) have no form to show an error in, so they report
 * here instead of failing silently.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

interface Toast {
  id: number;
  text: string;
  tone: "error" | "info";
}

interface ToastApi {
  /** Show a message for a few seconds. */
  notify: (text: string, tone?: Toast["tone"]) => void;
  /** Show a failed action: "Couldn't <what>: <reason>". */
  fail: (what: string, error: unknown) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  return "Something went wrong.";
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const notify = useCallback(
    (text: string, tone: Toast["tone"] = "info") => {
      const id = nextId.current++;
      // Keep at most three on screen; the same message twice shows once.
      setToasts((list) => [...list.filter((t) => t.text !== text), { id, text, tone }].slice(-3));
      setTimeout(() => dismiss(id), tone === "error" ? 6000 : 3000);
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      notify,
      fail: (what, error) => {
        const reason = errorMessage(error);
        const offline = typeof navigator !== "undefined" && !navigator.onLine;
        notify(offline ? `Couldn't ${what}: you're offline.` : `Couldn't ${what}: ${reason}`, "error");
      },
    }),
    [notify],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite" role="status">
        {toasts.map((t) => (
          <div key={t.id}
            className={`pointer-events-auto flex max-w-md items-start gap-3 rounded-lg px-3 py-2 text-sm shadow-lg ${t.tone === "error" ? "bg-red-700 text-white" : "bg-ink text-bg"}`}>
            <span className="min-w-0 flex-1">{t.text}</span>
            <button type="button" aria-label="Dismiss" className="shrink-0 opacity-80 hover:opacity-100" onClick={() => dismiss(t.id)}>✕</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}
