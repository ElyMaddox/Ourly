-- An item's owner, id and creation time can't be changed after it is made,
-- and moving an item under a parent needs edit rights on that parent (the same
-- check an insert already makes). Before this, anyone who knew another
-- person's item id could hang their own item under it as a subtask, or set
-- created_by to someone else so the item showed up in that person's lists.
-- families.created_by gets the same treatment.

create function private.items_keep_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.id := old.id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  -- Checked only when the parent changes, so editing a subtask whose parent
  -- you can't edit (allowed today) keeps working.
  if new.parent_id is distinct from old.parent_id and new.parent_id is not null
     and (select auth.uid()) is not null then
    if new.parent_id = new.id or not private.can_edit_item(new.parent_id) then
      raise exception 'you can only move an item under one you can edit' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.items_keep_owner() from public, anon;

create trigger items_keep_owner before update on public.items
  for each row execute function private.items_keep_owner();

create function private.families_keep_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.id := old.id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  return new;
end;
$$;
revoke execute on function private.families_keep_owner() from public, anon;

create trigger families_keep_owner before update on public.families
  for each row execute function private.families_keep_owner();
