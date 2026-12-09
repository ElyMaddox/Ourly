-- Hand-set progress for to-dos, 0-100. Shown as a bar that fills the row left to right.
alter table public.items
  add column progress smallint not null default 0 check (progress between 0 and 100);
