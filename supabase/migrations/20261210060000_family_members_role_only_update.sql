-- Security: the "owners change roles" policy covers any UPDATE on family_members,
-- so an owner could rewrite user_id and pull another user into their family
-- without an invite. Limit what authenticated users can update to the role column.
revoke update on public.family_members from authenticated;
grant update (role) on public.family_members to authenticated;
