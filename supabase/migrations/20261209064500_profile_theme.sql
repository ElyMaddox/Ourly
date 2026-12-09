-- Per-profile color theme, applied site-wide. Keys live in packages/theme;
-- unknown keys fall back to the default in the app, so no enum here.
-- profiles already has RLS (read: self + family, update: self), which covers this column.
alter table public.profiles
  add column theme text not null default 'hearth'
  check (theme ~ '^[a-z][a-z0-9-]{0,31}$');
