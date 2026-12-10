"use client";
import {
  addChecklistLines,
  costRangeInput,
  estimateTotal,
  formatCost,
  formatTripDates,
  mapsUrl,
  normalizeRecipeUrl,
  parseCostRange,
  recipeSiteLabel,
  roughTotal,
  searchTravel,
  sortTravel,
  TRAVEL_COST_PER,
  TRAVEL_LIMITS,
  TRAVEL_STATUSES,
  toggleInterest,
  toInputDate,
  tripCalendarDraft,
  tripCountdown,
  tripNights,
  type TravelCheck,
  type TravelCostPer,
  type TravelIdea,
  type TravelSort,
  type TravelStatus,
} from "@ourly/core";
import {
  PERSONAL_LIST,
  TravelNotSetUpError,
  useRealtimeTravel,
  useTravelIdeas,
  useTravelMutations,
  type TravelFields,
  type TravelListId,
} from "@ourly/data";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { useAppData, type AppData } from "@/lib/useAppData";

const LIST_KEY = "ourly.travelList";
const SORT_KEY = "ourly.travelSort";

type ListOption = { id: string; label: string; icon: string };
const statusInfo = (s: TravelStatus) => TRAVEL_STATUSES.find((x) => x.value === s) ?? TRAVEL_STATUSES[0]!;

/** Places the family wants to go, with a rough price and the basics. */
export default function TravelPage() {
  const app = useAppData();
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => setStored(localStorage.getItem(LIST_KEY)), []);

  const lists: ListOption[] = useMemo(
    () => [
      ...app.families.map((f) => ({ id: f.id, label: f.name, icon: "👪" })),
      { id: PERSONAL_LIST, label: "Just me", icon: "🙋" },
    ],
    [app.families],
  );
  const listId: TravelListId | undefined = app.loading
    ? undefined
    : lists.some((l) => l.id === stored)
      ? stored!
      : lists[0]!.id;
  const choose = (id: string) => {
    setStored(id);
    localStorage.setItem(LIST_KEY, id);
  };

  const q = useTravelIdeas(listId);
  const notSetUp = q.error instanceof TravelNotSetUpError;
  useRealtimeTravel(!!listId && !notSetUp);

  return (
    <div className="mx-auto h-full max-w-2xl space-y-4 overflow-y-auto p-4 pb-28">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="font-display text-2xl font-bold tracking-tight">Travel</h1>
        {lists.length > 1 && (
          <div className="ml-auto flex flex-wrap gap-1" role="tablist" aria-label="Whose travel ideas">
            {lists.map((l) => (
              <button key={l.id} role="tab" aria-selected={l.id === listId} onClick={() => choose(l.id)}
                className={`rounded-full px-3 py-1 text-sm font-medium ${l.id === listId ? "bg-accent-soft text-accent" : "text-ink-muted hover:bg-surface-muted"}`}>
                {l.icon} {l.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {notSetUp ? (
        <section className="card space-y-2 p-4 text-sm">
          <h2>Almost ready</h2>
          <p className="text-ink-muted">
            Travel ideas need a one-time database update. Run <code className="break-all font-mono">supabase/migrations/20261210220000_travel_ideas.sql</code> in
            the Supabase SQL Editor, then reload this page.
          </p>
        </section>
      ) : q.error ? (
        <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{q.error.message}</p>
      ) : !listId || q.isLoading ? (
        <p className="text-sm text-ink-muted">Loading…</p>
      ) : (
        <TravelList key={listId} listId={listId} ideas={q.data ?? []} app={app} />
      )}
    </div>
  );
}

function TravelList({ listId, ideas, app }: { listId: TravelListId; ideas: TravelIdea[]; app: AppData }) {
  const { create, update, remove, toCalendar } = useTravelMutations(listId);
  const today = toInputDate(new Date(), app.tz);
  const meId = app.me?.id;
  // Family trips go on that family's calendar; "Just me" trips on the personal one.
  const calendarId = listId === PERSONAL_LIST
    ? app.personalCalendar?.id
    : app.familyCalendars.find((c) => c.family_id === listId)?.id;
  const travelType = app.types.find((t) => t.key === "travel")?.id ?? null;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<TravelStatus | "all">("all");
  const [sort, setSort] = useState<TravelSort>("name");
  useEffect(() => {
    const s = localStorage.getItem(SORT_KEY);
    if (s === "name" || s === "recent" || s === "cheapest" || s === "soonest") setSort(s);
  }, []);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<TravelIdea | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: ideas.length };
    for (const i of ideas) c[i.status] = (c[i.status] ?? 0) + 1;
    return c;
  }, [ideas]);
  const committed = roughTotal(ideas.filter((i) => i.status === "planning" || i.status === "booked"));
  const shown = useMemo(
    () => sortTravel(searchTravel(filter === "all" ? ideas : ideas.filter((i) => i.status === filter), query), sort),
    [ideas, filter, query, sort],
  );

  function save(fields: TravelFields) {
    setError(null);
    if (editing === "new") {
      create.mutate(fields, { onError: fail, onSuccess: (t) => { setEditing(null); setOpen(t.id); } });
    } else if (editing) {
      update.mutate({ id: editing.id, changes: fields }, { onError: fail, onSuccess: () => setEditing(null) });
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" onClick={() => setEditing("new")}>+ New place</button>
        {committed > 0 && (
          <span className="ml-auto text-sm text-ink-muted" title="Rough prices of trips you're planning or have booked">
            Planning + booked: about <span className="font-semibold text-ink">${committed.toLocaleString("en-US")}</span>
          </span>
        )}
      </div>
      {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}

      {ideas.length === 0 ? (
        <div className="py-12 text-center text-sm text-ink-muted">
          <p className="mb-1 text-3xl">🧳</p>
          <p>No travel ideas yet. Add somewhere you'd like to go.</p>
          <p className="mt-1 text-xs">Just the basics: where, a rough price, when, and any notes or a link.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter by status">
            {[{ value: "all" as const, label: "All", icon: "" }, ...TRAVEL_STATUSES].map((s) =>
              s.value !== "all" && !counts[s.value] ? null : (
                <button key={s.value} role="tab" aria-selected={filter === s.value} onClick={() => setFilter(s.value)}
                  className={`rounded-full px-3 py-1 text-sm font-medium ${filter === s.value ? "bg-accent-soft text-accent" : "text-ink-muted hover:bg-surface-muted"}`}>
                  {s.icon && `${s.icon} `}{s.label} <span className="text-xs opacity-70">{counts[s.value] ?? 0}</span>
                </button>
              ))}
          </div>
          <div className="flex gap-2">
            <input className="input" type="search" placeholder="Search places or notes" value={query}
              onChange={(e) => setQuery(e.target.value)} aria-label="Search travel ideas" />
            <select className="input w-auto!" value={sort} aria-label="Sort travel ideas"
              onChange={(e) => { const v = e.target.value as TravelSort; setSort(v); localStorage.setItem(SORT_KEY, v); }}>
              <option value="name">A to Z</option>
              <option value="recent">Newest</option>
              <option value="cheapest">Cheapest</option>
              <option value="soonest">Soonest</option>
            </select>
          </div>
          {shown.length === 0 && <p className="text-sm text-ink-muted">Nothing matches.</p>}
          <ul className="space-y-2">
            {shown.map((t) => (
              <TravelCard key={t.id} idea={t} open={open === t.id} today={today} meId={meId} people={app.people}
                canCalendar={!!calendarId} calendarBusy={toCalendar.isPending && toCalendar.variables?.idea.id === t.id}
                onInterest={() => meId && update.mutate({ id: t.id, changes: { interested: toggleInterest(t.interested, meId) } }, { onError: fail })}
                onChecklist={(checklist) => update.mutate({ id: t.id, changes: { checklist } }, { onError: fail })}
                onCalendar={() => {
                  const draft = tripCalendarDraft(t, app.tz, travelType);
                  if (!draft || !calendarId) return;
                  setError(null);
                  toCalendar.mutate({ idea: t, draft, calendarId }, { onError: fail });
                }}
                onOpen={() => setOpen(open === t.id ? null : t.id)}
                onFavorite={() => update.mutate({ id: t.id, changes: { favorite: !t.favorite } }, { onError: fail })}
                onStatus={(status) => update.mutate({ id: t.id, changes: { status } }, { onError: fail })}
                onEdit={() => setEditing(t)}
                onDelete={() => {
                  if (!confirm(`Delete “${t.destination}”?`)) return;
                  remove.mutate(t.id, { onError: fail });
                }} />
            ))}
          </ul>
        </>
      )}

      {editing && <TravelEditor idea={editing === "new" ? null : editing} busy={create.isPending || update.isPending}
        onSave={save} onClose={() => setEditing(null)} />}
    </>
  );
}

function TravelCard({ idea, open, today, meId, people, canCalendar, calendarBusy, onInterest, onChecklist, onCalendar, onOpen, onFavorite, onStatus, onEdit, onDelete }: {
  idea: TravelIdea;
  open: boolean;
  today: string;
  meId: string | undefined;
  people: AppData["people"];
  canCalendar: boolean;
  calendarBusy: boolean;
  onInterest: () => void;
  onChecklist: (c: TravelCheck[]) => void;
  onCalendar: () => void;
  onOpen: () => void;
  onFavorite: () => void;
  onStatus: (s: TravelStatus) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const status = statusInfo(idea.status);
  const cost = formatCost(idea);
  const href = normalizeRecipeUrl(idea.link);
  const site = recipeSiteLabel(idea.link);
  const total = idea.cost_per === "night" ? estimateTotal(idea) : null;
  const nights = tripNights(idea);
  const dates = formatTripDates(idea.start_date, idea.end_date);
  const countdown = idea.status !== "been" ? tripCountdown(idea.start_date, idea.end_date, today) : null;
  const imIn = !!meId && idea.interested.includes(meId);
  const done = idea.checklist.filter((c) => c.done).length;
  const bits = [
    cost,
    dates ?? idea.best_time,
    nights ? `${nights} night${nights > 1 ? "s" : ""}` : null,
    idea.checklist.length ? `${done}/${idea.checklist.length} done` : null,
  ].filter(Boolean);
  return (
    <li className={`card overflow-hidden ${idea.status === "been" ? "opacity-80" : ""}`}>
      <div className="flex items-center gap-3 px-3 py-2">
        <span aria-hidden className="text-xl" title={status.label}>{status.icon}</span>
        <button className="min-w-0 flex-1 text-left" onClick={onOpen} aria-expanded={open}>
          <span className="block truncate font-medium">{idea.destination}</span>
          {bits.length > 0 && <span className="block truncate text-xs text-ink-muted">{bits.join(" · ")}</span>}
        </button>
        {countdown && <span className="whitespace-nowrap rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">{countdown}</span>}
        {idea.interested.length > 0 && (
          <span className="flex -space-x-1.5 max-sm:hidden" title={`In: ${idea.interested.map((id) => people.get(id)?.display_name ?? "Someone").join(", ")}`}>
            {idea.interested.slice(0, 3).map((id) => {
              const p = people.get(id);
              return p ? <Avatar key={id} name={p.display_name} color={p.avatar_color} size={22} /> : null;
            })}
          </span>
        )}
        <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-ink-muted max-sm:hidden">{status.label}</span>
        <button onClick={onFavorite} aria-pressed={idea.favorite} aria-label={idea.favorite ? "Unfavorite" : "Favorite"}
          className={`text-xl leading-none ${idea.favorite ? "text-amber-500" : "text-ink-muted/50 hover:text-amber-500"}`}>
          {idea.favorite ? "★" : "☆"}
        </button>
      </div>
      {open && (
        <div className="space-y-3 border-t border-line bg-surface-muted/40 px-4 py-3 text-sm">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {cost && <><dt className="text-ink-muted">Rough price</dt><dd>{cost}</dd></>}
            {total && (
              <><dt className="text-ink-muted">Stay total</dt>
                <dd>{total.low === total.high ? `about $${total.low.toLocaleString("en-US")}` : `$${total.low.toLocaleString("en-US")}–${total.high.toLocaleString("en-US")}`} for {idea.nights} night{idea.nights! > 1 ? "s" : ""}</dd></>
            )}
            {dates && <><dt className="text-ink-muted">Dates</dt><dd>{dates}{countdown && ` (${countdown})`}</dd></>}
            {idea.best_time && <><dt className="text-ink-muted">{dates ? "Notes on timing" : "When"}</dt><dd>{idea.best_time}</dd></>}
            {nights ? <><dt className="text-ink-muted">How long</dt><dd>{nights} night{nights > 1 ? "s" : ""}</dd></> : null}
          </dl>
          <div className="flex flex-wrap items-center gap-2">
            <button className={imIn ? "btn-primary" : "btn"} aria-pressed={imIn} onClick={onInterest} disabled={!meId}>
              {imIn ? "🙌 I'm in" : "🙋 I'm in?"}
            </button>
            {idea.interested.length > 0 && (
              <span className="text-ink-muted">
                {idea.interested.map((id) => (id === meId ? "You" : people.get(id)?.display_name ?? "Someone")).join(", ")}
                {idea.interested.length === 1 && idea.interested[0] === meId ? " so far" : ""}
              </span>
            )}
          </div>
          {idea.notes && <p className="whitespace-pre-wrap">{idea.notes}</p>}
          <Checklist items={idea.checklist} onChange={onChecklist} />
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {href && (
              <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-accent underline">
                Open {site ?? "link"} ↗
              </a>
            )}
            <a href={mapsUrl(idea.destination)} target="_blank" rel="noopener noreferrer" className="font-medium text-accent underline">
              See on a map ↗
            </a>
            {idea.item_id ? (
              <Link href="/calendar" className="font-medium text-accent underline">📅 On the calendar</Link>
            ) : idea.start_date && canCalendar ? (
              <button className="font-medium text-accent underline disabled:opacity-50" onClick={onCalendar} disabled={calendarBusy}>
                {calendarBusy ? "Adding…" : "📅 Add to calendar"}
              </button>
            ) : null}
          </div>
          {!cost && !idea.best_time && !nights && !dates && !idea.notes && !href && (
            <p className="text-ink-muted">No details yet. Add a rough price, when you'd go, or some notes.</p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <label className="flex items-center gap-2"><span className="text-ink-muted">Status</span>
              <select className="input w-auto! py-1" value={idea.status} onChange={(e) => onStatus(e.target.value as TravelStatus)}>
                {TRAVEL_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.icon} {s.label}</option>)}
              </select>
            </label>
            <button className="btn" onClick={onEdit}>Edit</button>
            <button className="btn-ghost ml-auto text-red-600" onClick={onDelete}>Delete</button>
          </div>
        </div>
      )}
    </li>
  );
}

/** A short to-do/packing list for one trip: tick, remove, or add lines (pasting several works). */
function Checklist({ items, onChange }: { items: TravelCheck[]; onChange: (c: TravelCheck[]) => void }) {
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);
  const add = () => {
    const next = addChecklistLines(items, text);
    if (next.length !== items.length) onChange(next);
    setText("");
  };
  if (!items.length && !adding) {
    return <button className="btn-ghost -ml-2 text-accent" onClick={() => setAdding(true)}>+ Add a to-do or packing list</button>;
  }
  return (
    <div>
      <h3 className="mb-1 font-semibold">To do & pack</h3>
      <ul className="space-y-0.5">
        {items.map((c, i) => (
          <li key={i} className="group flex items-center gap-2">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
              <input type="checkbox" checked={c.done} className="size-4 shrink-0 accent-[var(--color-accent)]"
                onChange={() => onChange(items.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} />
              <span className={c.done ? "text-ink-muted line-through" : ""}>{c.text}</span>
            </label>
            <button className="px-1 text-ink-muted opacity-60 hover:text-red-600 hover:opacity-100" aria-label={`Remove ${c.text}`}
              onClick={() => onChange(items.filter((_, j) => j !== i))}>×</button>
          </li>
        ))}
      </ul>
      <form className="mt-1 flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input className="input py-1" value={text} onChange={(e) => setText(e.target.value)} autoFocus={adding && !items.length}
          maxLength={TRAVEL_LIMITS.checkText * 20} placeholder="Renew passports, book kennel, sunscreen…" aria-label="Add to the list"
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (t.includes("\n")) { e.preventDefault(); const next = addChecklistLines(items, t); if (next.length !== items.length) onChange(next); }
          }} />
        <button className="btn" disabled={!text.trim()}>Add</button>
      </form>
      {items.some((c) => c.done) && (
        <button className="btn-ghost -ml-2 mt-1 text-xs text-ink-muted" onClick={() => onChange(items.map((c) => ({ ...c, done: false })))}>
          Untick all
        </button>
      )}
    </div>
  );
}

function TravelEditor({ idea, busy, onSave, onClose }: {
  idea: TravelIdea | null;
  busy: boolean;
  onSave: (f: TravelFields) => void;
  onClose: () => void;
}) {
  const initialCost = costRangeInput(idea?.cost_low ?? null, idea?.cost_high ?? null);
  const [destination, setDestination] = useState(idea?.destination ?? "");
  const [status, setStatus] = useState<TravelStatus>(idea?.status ?? "idea");
  const [cost, setCost] = useState(initialCost);
  const [costPer, setCostPer] = useState<TravelCostPer>(idea?.cost_per ?? "trip");
  const [bestTime, setBestTime] = useState(idea?.best_time ?? "");
  const [nights, setNights] = useState(idea?.nights != null ? String(idea.nights) : "");
  const [startDate, setStartDate] = useState(idea?.start_date ?? "");
  const [endDate, setEndDate] = useState(idea?.end_date ?? "");
  const datedNights = startDate && endDate && endDate >= startDate ? tripNights({ start_date: startDate, end_date: endDate, nights: null }) : null;
  const [link, setLink] = useState(idea?.link ?? "");
  const [notes, setNotes] = useState(idea?.notes ?? "");
  const range = parseCostRange(cost);
  const nightsNum = nights.trim() === "" ? null : Number(nights);
  const nightsOk = nightsNum === null || (Number.isInteger(nightsNum) && nightsNum >= 0 && nightsNum <= TRAVEL_LIMITS.nights);
  const datesOk = !startDate || !endDate || endDate >= startDate;
  const dirty = startDate !== (idea?.start_date ?? "") || endDate !== (idea?.end_date ?? "") || status !== (idea?.status ?? "idea") || costPer !== (idea?.cost_per ?? "trip") || destination !== (idea?.destination ?? "") || cost !== initialCost || bestTime !== (idea?.best_time ?? "") ||
    nights !== (idea?.nights != null ? String(idea.nights) : "") || link !== (idea?.link ?? "") || notes !== (idea?.notes ?? "");
  const canSave = !!destination.trim() && !!range && nightsOk && datesOk && !busy;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 sm:items-center sm:p-4" onClick={() => { if (!dirty && !busy) onClose(); }}>
      <form className="card max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-b-none p-4 sm:rounded-b-lg"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!canSave || !range) return;
          onSave({
            destination: destination.trim(),
            status,
            cost_low: range.low,
            cost_high: range.high,
            cost_per: costPer,
            best_time: bestTime.trim() || null,
            nights: datedNights ?? nightsNum,
            start_date: startDate || null,
            end_date: startDate ? endDate || null : null,
            link: link.trim() || null,
            notes: notes.trim() || null,
          });
        }}>
        <h2>{idea ? "Edit travel idea" : "New travel idea"}</h2>
        <label className="block"><span className="label">Where</span>
          <input className="input" value={destination} onChange={(e) => setDestination(e.target.value)} maxLength={TRAVEL_LIMITS.destination}
            placeholder="e.g. Lisbon, Portugal" autoFocus required />
        </label>
        <div className="flex flex-wrap gap-2">
          <label className="block min-w-0 flex-1"><span className="label">Rough price <span className="font-normal text-ink-muted">(optional)</span></span>
            <input className="input" value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal"
              placeholder="$2,000 or 1500-2500" aria-invalid={!range} />
          </label>
          <label className="block"><span className="label">&nbsp;</span>
            <select className="input w-auto!" value={costPer} onChange={(e) => setCostPer(e.target.value as TravelCostPer)} aria-label="Price is">
              {TRAVEL_COST_PER.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </label>
        </div>
        {!range && <p className="-mt-2 text-xs text-red-600">Type a number like 1500, $2k, or a range like 1,200–2,000.</p>}
        <div className="flex flex-wrap gap-2">
          <label className="block min-w-0 flex-1"><span className="label">When <span className="font-normal text-ink-muted">(optional)</span></span>
            <input className="input" value={bestTime} onChange={(e) => setBestTime(e.target.value)} maxLength={TRAVEL_LIMITS.bestTime}
              placeholder="Spring, October 2027…" />
          </label>
          <label className="block w-28"><span className="label">Nights</span>
            <input className="input" value={datedNights != null ? String(datedNights) : nights} disabled={datedNights != null}
              onChange={(e) => setNights(e.target.value.replace(/\D/g, ""))} inputMode="numeric"
              placeholder="5" aria-invalid={!nightsOk} title={datedNights != null ? "Worked out from the trip dates" : undefined} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="block min-w-0 flex-1"><span className="label">Trip dates <span className="font-normal text-ink-muted">(once you know them)</span></span>
            <input className="input" type="date" value={startDate} aria-label="First day"
              onChange={(e) => { setStartDate(e.target.value); if (endDate && e.target.value > endDate) setEndDate(e.target.value); }} />
          </label>
          <label className="block min-w-0 flex-1"><span className="label">&nbsp;</span>
            <input className="input" type="date" value={endDate} min={startDate || undefined} disabled={!startDate} aria-label="Last day"
              onChange={(e) => setEndDate(e.target.value)} aria-invalid={!datesOk} />
          </label>
        </div>
        <label className="block"><span className="label">Status</span>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as TravelStatus)}>
            {TRAVEL_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.icon} {s.label}</option>)}
          </select>
        </label>
        <label className="block"><span className="label">Notes</span>
          <textarea className="input min-h-28" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={TRAVEL_LIMITS.notes}
            placeholder={"Where to stay, things to do, how to get there…"} />
        </label>
        <label className="block"><span className="label">Link <span className="font-normal text-ink-muted">(optional)</span></span>
          <input className="input" value={link} onChange={(e) => setLink(e.target.value)} maxLength={TRAVEL_LIMITS.link}
            placeholder="https://… (Airbnb, article, hotel)" inputMode="url" />
        </label>
        <div className="flex gap-2 pt-1">
          <button type="submit" className="btn-primary" disabled={!canSave}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
