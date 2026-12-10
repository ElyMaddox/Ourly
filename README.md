# Ourly

Calendar, to-dos and (later) gym and budget for the whole family. Website first, iPhone app next.

Architecture doc: https://claude.ai/artifact/AZcjTUoWy6vgSfEGxGZr1H

## Layout

| Path | Tier | What |
| --- | --- | --- |
| `apps/web` | Presentation | Next.js website |
| `apps/mobile` | Presentation | Expo iPhone app + home-screen widget (see `apps/mobile/README.md`) |
| `packages/core` | Domain | Types, recurrence, time zones, week-grid layout, colors, urgency, to-do grouping. Pure TypeScript, unit tested |
| `packages/data` | Data access | Supabase queries and mutations + React Query hooks shared by both apps |
| `packages/theme` | Design | Colors, spacing, swatches |
| `supabase/migrations` | Backend | Schema, row-level security, family RPCs, built-in event types |

### One model for events and to-dos

Everything is a row in `items`:

- `start_at` + `end_at` → a time block on the calendar
- `due_at` only → a due marker on the calendar
- no dates → to-do list only

`is_task` decides whether it can be checked off. "Schedule" adds a time, "Unschedule" removes it.
Subtasks use `parent_id`. Repeating items store an iCalendar `rrule` and are expanded on the client
(`packages/core/src/recurrence.ts`); per-occurrence edits live in `item_occurrences`, and
"next N" / "this and following" edits split the series (`packages/core/src/seriesEdit.ts`).

### Privacy

Row-level security does the enforcement. Items on only your personal calendar are visible to you
alone; items on a family calendar are visible to, editable by and deletable by that family. An item's
creator can't be changed after it is made. Plaid access tokens are kept encrypted in Supabase Vault
and read only by the server. See `supabase/migrations/20261209000001_init.sql`.

## Run it

Requires Node 22 and pnpm 10 (`corepack enable`).

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local   # public Supabase URL + publishable key
pnpm dev                                       # http://localhost:3000
pnpm test                                      # core unit tests
pnpm typecheck
```

The iPhone app lives in `apps/mobile`; build steps are in `apps/mobile/README.md`.
Without building it, you can still open the site in Safari and use Share > Add to Home Screen.

## Database changes

Migrations live in `supabase/migrations`. Each file needs its own version number (the digits before
the underscore). Apply changes only with `supabase db push`, not by running SQL on the live database,
so the history stays in step with these files. Apply them with the Supabase CLI
(`supabase link --project-ref tqadqxlrdvqlpqbwrgnl && supabase db push`) and regenerate
`packages/data/src/database.types.ts` (`supabase gen types typescript --linked`).

## Backups

The Supabase free plan has no automatic backups. `.github/workflows/backup.yml` dumps the database
weekly once the `SUPABASE_DB_URL` repository secret is set.
