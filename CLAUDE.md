# Ourly: notes for Claude

- pnpm + Turborepo monorepo. Shared logic goes in `packages/core` (pure, tested) or `packages/data` (Supabase); apps only render.
- Events and to-dos are one `items` table; never add a separate tasks table.
- Times are `timestamptz` in UTC; repeating items expand in the series' `time_zone` (see `core/src/tz.ts`). Don't use `Date#getHours` for calendar math; use `toWall`/`fromWall`.
- Every new table needs RLS policies in a new migration under `supabase/migrations`, then regenerate `packages/data/src/database.types.ts`.
- Two-step sign-in is enforced in the database: every new `public` table also needs the restrictive `"two-step sign-in"` policy, and every `security definer` function that `authenticated` can call must check `private.mfa_ok()` (see the `mfa_enforcement` migration).
- Run `pnpm test` and `pnpm typecheck` before committing.
- Commits: author Ely (ElyMaddox), Claude as co-author.
