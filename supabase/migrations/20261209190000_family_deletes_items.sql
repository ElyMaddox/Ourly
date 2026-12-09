-- Family members can delete each other's items on shared family calendars
-- (same people who can edit them), not only the creator.
drop policy "creator deletes items" on public.items;
create policy "family deletes items" on public.items for delete to authenticated
  using (private.can_edit_item(id));
