-- How far along a to-do is, 0-100. Checking a task off sets it to 100.
alter table public.items add column progress smallint not null default 0 check (progress between 0 and 100);
