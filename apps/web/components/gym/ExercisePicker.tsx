"use client";
import { MUSCLE_GROUPS, type Exercise } from "@ourly/core";
import { useMemo, useState } from "react";
import { ExerciseForm } from "./ExerciseLibrary";
import { Modal } from "./fields";

/** Search the library and pick an exercise to add to a workout. */
export function ExercisePicker({
  exercises,
  recentIds,
  onPick,
  onClose,
}: {
  exercises: Exercise[];
  /** Exercises used lately, shown first. */
  recentIds: string[];
  onPick: (e: Exercise) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return exercises.filter(
      (e) =>
        (!group || e.muscle_group === group) &&
        (!needle || e.name.toLowerCase().includes(needle) || (e.equipment ?? "").toLowerCase().includes(needle)),
    );
  }, [exercises, q, group]);

  const byId = new Map(exercises.map((e) => [e.id, e]));
  const recent = !q && !group ? recentIds.map((id) => byId.get(id)).filter((e): e is Exercise => !!e).slice(0, 6) : [];
  const groups = MUSCLE_GROUPS.filter((g) => exercises.some((e) => e.muscle_group === g));

  if (creating) {
    // Make the exercise, then add it straight to the workout.
    return <ExerciseForm exercise={null} initialName={q.trim()} used={0} onClose={() => setCreating(false)} onSaved={onPick} />;
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-2 border-b border-line p-3">
        <div className="flex items-center gap-2">
          <input autoFocus className="input" placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
        </div>
        <div className="flex flex-wrap gap-1">
          {groups.map((g) => (
            <button key={g} onClick={() => setGroup(group === g ? null : g)}
              className={`rounded-full border px-2.5 py-0.5 text-xs ${group === g ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-muted hover:bg-surface-muted"}`}>
              {g}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        <button onClick={() => setCreating(true)}
          className="mb-1 flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm font-medium text-accent hover:bg-accent-soft">
          + Create custom exercise{q.trim() ? ` "${q.trim()}"` : ""}
        </button>
        {recent.length > 0 && (
          <>
            <p className="px-2 pb-1 pt-1 text-xs font-medium text-ink-muted">Recent</p>
            {recent.map((e) => <Row key={`r${e.id}`} e={e} onPick={onPick} />)}
            <p className="px-2 pb-1 pt-3 text-xs font-medium text-ink-muted">All exercises</p>
          </>
        )}
        {list.map((e) => <Row key={e.id} e={e} onPick={onPick} />)}
        {!list.length && <p className="p-4 text-center text-sm text-ink-muted">No match. Use “Create custom exercise” above.</p>}
      </div>
    </Modal>
  );
}

function Row({ e, onPick }: { e: Exercise; onPick: (e: Exercise) => void }) {
  return (
    <button onClick={() => onPick(e)} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-surface-muted">
      <span className="font-medium">{e.name}</span>
      <span className="ml-auto text-xs text-ink-muted">{[e.muscle_group, e.equipment].filter(Boolean).join(" · ")}</span>
    </button>
  );
}
