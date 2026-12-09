-- Functions are executable by PUBLIC by default; only signed-in users should
-- reach the family RPCs, and nobody should call the private helpers directly.
revoke execute on function public.create_family(text) from public, anon;
revoke execute on function public.create_family_invite(uuid) from public, anon;
revoke execute on function public.join_family(text) from public, anon;
grant execute on function public.create_family(text) to authenticated;
grant execute on function public.create_family_invite(uuid) to authenticated;
grant execute on function public.join_family(text) to authenticated;
revoke execute on all functions in schema private from public, anon;
