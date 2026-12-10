# Ourly

A family planner: calendar, to-dos, shopping list, gym log and budget in one place, shared with the
people you live with. There's a website (live at https://ourly-jade.vercel.app) and an iPhone app
with a home-screen widget.

Architecture doc: https://claude.ai/artifact/AZcjTUoWy6vgSfEGxGZr1H

## What it does

**Planner** (`/calendar`). Calendar and to-dos on one page: the to-do panel sits beside the
calendar on a computer and becomes a tab on a phone.

- Day, week and month views. Click an empty slot to add an event, drag a block to move it, drag
  its bottom edge to change its length. A "Show" filter picks which calendars are visible.
- Each item goes on your personal calendar and/or any family calendar, with assignees, an event
  type (built-in or custom, colored per person; unknown types show grey with a warning) and an
  optional repeat. Repeats can be daily (with chosen weekdays), weekly, monthly or yearly, and an
  edit can apply to this one, the next N, this and following, or all.
- To-dos have five urgency levels, subtasks and a progress bar you drag (100% means done). Type a
  day or time at the end of the quick-add box ("Call vet tomorrow 3pm") to set the due date.
  "Schedule" turns a to-do into a time block; "Unschedule" turns it back. Done to-dos stay
  crossed out for a few days (3 by default) and then move to the archive.
- Reminders: per-person push notifications a chosen number of minutes before an item. Turn them
  on per device in Settings. On iPhone this needs the site added to the Home Screen (iOS 16.4+).

**Shopping** (`/shopping`). A live list for the family (or just you), grouped by aisle, with a
guess at each item's aisle and suggestions from things already checked off.

**Gym** (`/gym`). Workouts, Exercises and Progress tabs: log sets (weight, distance, time,
warm-ups), see last time's numbers, repeat a workout, add custom exercises, chart progress.
Workouts can link to a Planner item. lb or kg. Private to each person.

**Budget** (`/budget`). Link banks with Plaid (only accounts allowed in `profiles.plaid_enabled`),
or add accounts and loans by hand.

- Overview, Spending, Budgets, Plan and Accounts tabs, for you or for a family.
- Spending charts, averages and per-retailer totals with search; recategorize transactions.
- Monthly budgets overall, per category or per retailer.
- Accounts are private by default and can be shared with a family at Full or Balance-only.
- Plan: savings and payoff goals. Give a target date and it works out the monthly amount; expand a
  goal to see its payment schedule and a growth chart; connect a goal to an account.

**Family** (`/family`). Create a family, invite by link or code (`/join/CODE`), join, leave.
Family members see and edit items on that family's calendar.

**Settings** (`/settings`). Seven themes (Hearth, Meadow, Marigold, Lagoon, Lilac, Blush, Ember),
name and color, time zone, week start, how long done to-dos stay visible, event type colors,
custom and family types, reminders on this device, password.

**iPhone app** (`apps/mobile`). The same features laid out for a phone, plus a "Due today"
home-screen and lock-screen widget. Build steps are in [`apps/mobile/README.md`](apps/mobile/README.md).
Without building it, you can open the website in Safari and use Share > Add to Home Screen.

## Layout

| Path | Tier | What |
| --- | --- | --- |
| `apps/web` | Presentation | Next.js website and its API routes (Plaid, push reminders) |
| `apps/mobile` | Presentation | Expo iPhone app + SwiftUI widget |
| `packages/core` | Domain | Types, recurrence, time zones, calendar layout, urgency, to-dos, quick add, reminders, shopping, gym and budget math, widget payload. Pure TypeScript, unit tested |
| `packages/data` | Data access | Supabase queries and mutations + React Query hooks shared by both apps |
| `packages/theme` | Design | Themes, colors, spacing, swatches |
| `supabase/migrations` | Backend | Schema, row-level security, RPCs, cron jobs |

### One model for events and to-dos

Everything on the Planner is a row in `items`:

- `start_at` + `end_at` → a time block on the calendar
- `due_at` only → a due marker on the calendar
- no dates → to-do list only

`is_task` decides whether it can be checked off, and `progress` fills its bar. Subtasks use
`parent_id`. Repeating items store an iCalendar `rrule` and are expanded on the client in the
series' time zone (`packages/core/src/recurrence.ts`, `tz.ts`); per-occurrence edits live in
`item_occurrences`, and "next N" / "this and following" edits split the series
(`packages/core/src/seriesEdit.ts`).

### Privacy

Row-level security does the enforcement. Items on only your personal calendar are visible to you
alone and only you can delete them; items on a family calendar can be seen, edited and deleted by
that family. Gym data is private to each person. Bank accounts are private unless shared, and Plaid
access tokens are in a table that browsers can't read at all; only the server touches them.

## Run it

Requires Node 22 and pnpm 10 (`corepack enable`).

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local   # public Supabase URL + publishable key
pnpm dev                                       # website at http://localhost:3000
pnpm mobile                                    # Expo dev server for the iPhone app
pnpm test                                      # unit tests (core, theme)
pnpm typecheck
```

The Planner, Shopping, Gym and Family pages only need the two public Supabase values. Budget and
reminders also need the server-only variables below.

### Server environment variables

Set these in Vercel (Production and Preview) or in `apps/web/.env.local`. Never prefix them with
`NEXT_PUBLIC_`.

| Variable | Used by |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Plaid and reminder routes |
| `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV` | Bank linking (`sandbox` or `production`) |
| `CRON_SECRET` | Daily transaction sync (`/api/plaid/cron`, scheduled in `apps/web/vercel.json`) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Push reminders. Generate with `npx web-push generate-vapid-keys` |
| `VAPID_SUBJECT` | Optional contact URL for push (defaults to the site URL) |
| `REMINDERS_SECRET` | Guards `/api/reminders/send`; must match the `reminders_secret` Vault secret in Supabase |

Reminders are sent every minute by a Supabase `pg_cron` job that calls `/api/reminders/send`
(see `supabase/migrations/20261210190100_reminders_cron.sql`), because Vercel's free plan only
runs cron daily.

## Database changes

Migrations live in `supabase/migrations`. Every new table needs RLS policies in its migration.
Apply them with the Supabase CLI (`supabase link --project-ref tqadqxlrdvqlpqbwrgnl && supabase db push`)
or paste the SQL into the Supabase SQL Editor, then regenerate `packages/data/src/database.types.ts`
(`supabase gen types typescript --linked`).

## Backups

The Supabase free plan has no automatic backups. `.github/workflows/backup.yml` dumps the database
every Sunday and encrypts it. It needs the `SUPABASE_DB_URL` and `BACKUP_PASSPHRASE` repository
secrets. This repository is public, so never upload unencrypted data as an Actions artifact.
