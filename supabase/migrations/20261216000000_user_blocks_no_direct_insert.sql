-- Finding 118: blocks are made only through block_user_by_username.
--
-- 20261022010000 (finding 115) made toggle_user_block unblock-only so that an id
-- read off a reaction could not be blocked and then named by get_blocked_users.
-- But the table's own INSERT policy, "Users can insert own blocks"
-- (20260225000001), checks only blocker_id, and authenticated holds INSERT. So
-- an entry's owner could still read a reactor's user_id (post_reactions' SELECT
-- policy shows it), POST it straight to /rest/v1/user_blocks, call
-- get_blocked_users to read their username and display name (when their page is
-- public), and DELETE the row. The reactor never knows.
--
-- Nothing needs the policy or the grant: the app never inserts into the table,
-- and the only function that does, block_user_by_username, is SECURITY DEFINER
-- and owned by postgres, the table's owner, which RLS does not apply to
-- (relforcerowsecurity is false). Checked in prod 2026-12-16.
--
-- Unblocking (toggle_user_block, SECURITY DEFINER) and the SELECT and DELETE
-- policies are unchanged.
--
-- Applied through the Management API (db push does not work on this project).

begin;

do $$
begin
  if not exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'user_blocks'
       and policyname = 'Users can insert own blocks' and cmd = 'INSERT'
  ) then
    raise exception 'user_blocks INSERT policy not as expected; nothing changed';
  end if;
  if not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'block_user_by_username'
       and p.prosecdef
       and p.proowner = (select relowner from pg_class where oid = 'public.user_blocks'::regclass)
  ) then
    raise exception 'block_user_by_username is not SECURITY DEFINER owned by the table owner; nothing changed';
  end if;
  if (select relforcerowsecurity from pg_class where oid = 'public.user_blocks'::regclass) then
    raise exception 'user_blocks forces RLS, so block_user_by_username needs the policy; nothing changed';
  end if;
end
$$;

drop policy "Users can insert own blocks" on public.user_blocks;

revoke insert on table public.user_blocks from anon, authenticated;

comment on table public.user_blocks is
  'Who blocked whom. Rows are inserted only by block_user_by_username (by username) and deleted by toggle_user_block (unblock-only): clients cannot insert directly, so an id read off a reaction cannot be blocked to read its name from get_blocked_users (findings 115, 118).';

commit;

notify pgrst, 'reload schema';
