"use client";
import { MUSCLE_GROUPS, type Exercise, type ExerciseKind } from "@ourly/core";
import { createExercise, deleteExercise, updateExercise, useGymMutation, type ExerciseDraft } from "@ourly/data";
import { useMemo, useState } from "react";
import { Modal } from "./fields";

const KINDS: { value: ExerciseKind; label: string; hint: string }[] = [
  { value: "strength", label: "Weight + reps", hint: "Bench press, curls" },
  { value: "bodyweight", label: "Reps (+ optional weight)", hint: "Pull-ups, push-ups" },
  { value: "cardio", label: "Distance + time", hint: "Running, rowing" },
  { value: "timed", label: "Time only", hint: "Plank, jump rope" },
];

/** Browse built-in exercises and manage your own. */
export function ExerciseLibrary({
  exercises,
  sessionsById,
  onOpen,
}: {
  exercises: Exercise[];
  /** How many workouts each exercise appears in. */
  sessionsById: Map<string, number>;
  onOpen: (e: Exercise) => void;
}) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const [editing, setEditing] = useState<Exercise | "new" | null>(null);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return exercises.filter(
      (e) => (!group || e.muscle_group === group) && (!needle || e.name.toLowerCase().includes(needle)),
    );
  }, [exercises, q, group]);
  const groups = MUSCLE_GROUPS.filter((g) => list.some((e) => e.muscle_group === g));

  return (
    <div className="mx-auto max-w-3xl space-y-3 p-4">
      <div className="flex gap-2">
        <input className="input" placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn-primary whitespace-nowrap" onClick={() => setEditing("new")}>+ Custom exercise</button>
      </div>
      <div className="flex flex-wrap gap-1">
        {MUSCLE_GROUPS.filter((g) => exercises.some((e) => e.muscle_group === g)).map((g) => (
          <button key={g} onClick={() => setGroup(group === g ? null : g)}
            className={`rounded-full border px-2.5 py-0.5 text-xs ${group === g ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-muted hover:bg-surface-muted"}`}>
            {g}
          </button>
        ))}
      </div>

      {groups.map((g) => (
        <section key={g} className="card overflow-hidden">
          <h2 className="bg-surface-muted px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">{g}</h2>
          <ul>
            {list.filter((e) => e.muscle_group === g).map((e) => {
              const n = sessionsById.get(e.id) ?? 0;
              return (
                <li key={e.id} className="flex items-center gap-2 border-t border-line px-4 py-2 first:border-t-0">
                  <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(e)}>
                    <span className="font-medium">{e.name}</span>
                    {e.owner_id && <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">Custom</span>}
                    <span className="block text-xs text-ink-muted">
                      {[e.equipment, KINDS.find((k) => k.value === e.kind)?.label].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                  {n > 0 && <span className="text-xs text-ink-muted">{n} workout{n === 1 ? "" : "s"}</span>}
                  {e.owner_id && <button className="btn-ghost text-xs" onClick={() => setEditing(e)}>Edit</button>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!list.length && (
        <div className="p-6 text-center text-sm text-ink-muted">
          <p className="mb-2">No exercises match.</p>
          <button className="btn" onClick={() => setEditing("new")}>+ Create {q.trim() ? `"${q.trim()}"` : "a custom exercise"}</button>
        </div>
      )}

      {editing && (
        <ExerciseForm exercise={editing === "new" ? null : editing} initialName={editing === "new" ? q : ""}
          used={editing !== "new" ? (sessionsById.get(editing.id) ?? 0) : 0} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

/** Create or edit a custom exercise. `onSaved` gets the saved exercise (new ones too). */
export function ExerciseForm({
  exercise,
  initialName,
  used,
  onClose,
  onSaved,
}: {
  exercise: Exercise | null;
  initialName: string;
  used: number;
  onClose: () => void;
  onSaved?: (e: Exercise) => void;
}) {
  const [f, setF] = useState<ExerciseDraft>({
    name: exercise?.name ?? initialName,
    muscle_group: exercise?.muscle_group ?? "Chest",
    equipment: exercise?.equipment ?? "",
    kind: exercise?.kind ?? "strength",
    notes: exercise?.notes ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const save = useGymMutation(async (sb, d: ExerciseDraft): Promise<Exercise> => {
    if (!exercise) return createExercise(sb, d);
    await updateExercise(sb, exercise.id, d);
    return { ...exercise, ...d, equipment: d.equipment ?? null, notes: d.notes ?? null };
  });
  const remove = useGymMutation(deleteExercise);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return setError("Give it a name.");
    save.mutate(
      { ...f, name: f.name.trim(), equipment: f.equipment?.trim() || null, notes: f.notes?.trim() || null },
      { onSuccess: (saved) => { onClose(); onSaved?.(saved); }, onError: (err) => setError(err.message) },
    );
  }

  return (
    <Modal onClose={onClose}>
      <form className="space-y-3 p-4" onSubmit={submit}>
        <h2 className="text-lg font-semibold">{exercise ? "Edit exercise" : "New custom exercise"}</h2>
        {!exercise && <p className="-mt-2 text-sm text-ink-muted">Only you can see your custom exercises.</p>}
        {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        <div>
          <label className="label" htmlFor="ex-name">Name</label>
          <input id="ex-name" autoFocus className="input" maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="ex-group">Muscle group</label>
            <select id="ex-group" className="input" value={f.muscle_group} onChange={(e) => setF({ ...f, muscle_group: e.target.value })}>
              {MUSCLE_GROUPS.map((g) => <option key={g}>{g}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ex-eq">Equipment</label>
            <input id="ex-eq" className="input" placeholder="Barbell, machine…" maxLength={40} value={f.equipment ?? ""} onChange={(e) => setF({ ...f, equipment: e.target.value })} />
          </div>
        </div>
        <fieldset>
          <legend className="label">What you track</legend>
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {KINDS.map((k) => (
              <label key={k.value} className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm ${f.kind === k.value ? "border-accent bg-accent-soft" : "border-line"}`}>
                <input type="radio" name="kind" className="mt-0.5" checked={f.kind === k.value} onChange={() => setF({ ...f, kind: k.value })} />
                <span>{k.label}<span className="block text-xs text-ink-muted">{k.hint}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label className="label" htmlFor="ex-notes">Notes</label>
          <textarea id="ex-notes" className="input" placeholder="Seat height, grip, cues…" value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </div>
        <div className="flex items-center gap-2 pt-1">
          {exercise && (
            <button type="button" className="btn-ghost text-red-600" onClick={() => {
              const warn = used ? ` It is in ${used} workout${used === 1 ? "" : "s"}, and those sets will be deleted too.` : "";
              if (confirm(`Delete "${exercise.name}"?${warn}`)) remove.mutate(exercise.id, { onSuccess: onClose, onError: (err) => setError(err.message) });
            }}>Delete</button>
          )}
          <button type="button" className="btn ml-auto" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Modal>
  );
}
