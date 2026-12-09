"use client";
import { useEffect, useState } from "react";

/**
 * A small text input that keeps its own text while typing and reports a parsed
 * value on blur or Enter, so each keystroke doesn't hit the database.
 */
export function CommitField<T>({
  value,
  format,
  parse,
  onCommit,
  placeholder,
  label,
  inputMode = "decimal",
  className = "",
}: {
  value: T | null;
  format: (v: T) => string;
  parse: (text: string) => T | null;
  onCommit: (v: T | null) => void;
  placeholder?: string;
  label: string;
  inputMode?: "decimal" | "numeric" | "text";
  className?: string;
}) {
  const shown = value == null ? "" : format(value);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);

  const commit = () => {
    const next = text.trim() === "" ? null : parse(text);
    if (text.trim() !== "" && next == null) {
      setText(shown); // unreadable: put the old value back
      return;
    }
    if (next == null ? value != null : next !== value) onCommit(next);
  };

  return (
    <input
      aria-label={label}
      inputMode={inputMode}
      className={`w-full rounded-md border border-line-strong bg-surface px-2 py-1 text-center text-sm tabular-nums outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 ${className}`}
      placeholder={placeholder}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") { setText(shown); (e.target as HTMLInputElement).blur(); }
      }}
    />
  );
}

export const parseNumber = (t: string): number | null => {
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export const parseWhole = (t: string): number | null => {
  const n = parseNumber(t);
  return n == null ? null : Math.round(n);
};

export function Modal({ onClose, children, wide }: { onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        className={`flex max-h-[90vh] w-full flex-col rounded-t-xl bg-surface shadow-xl sm:rounded-xl ${wide ? "max-w-2xl" : "max-w-lg"}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
