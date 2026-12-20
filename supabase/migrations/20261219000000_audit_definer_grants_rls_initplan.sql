-- Finding 123 (code audit, 2026-12-19). Applied to prod via the Management API
-- on 2026-12-20; verified with has_function_privilege, a rolled-back DO block as
-- authenticated, anon REST calls, and the advisors.
--
-- 1. SECURITY DEFINER functions anon has no use for. Anon could call them two
--    ways: Supabase's default privileges grant anon EXECUTE directly, and
--    Postgres grants EXECUTE to PUBLIC, which anon inherits. Both have to go
--    (gotchas, Supabase section: revoking from public alone leaves the direct
--    grant). These return nothing or raise for a null auth.uid(), so this is
--    defense in depth.
--    is_admin() had no direct grant to authenticated and reached it only
--    through PUBLIC, while posts' UPDATE and DELETE policies call it. Grant it
--    first, or revoking PUBLIC stops every signed-in edit and delete. Anon
--    writes on posts now fail with a permission error instead of matching zero
--    rows; anon has no legitimate write there.
--    Left callable on purpose: get_public_profile, is_username_available,
--    report_public_post (anonymous reporting, Guideline 1.2) and
--    is_post_publicly_visible. The trigger functions lose only the direct anon
--    grant and keep PUBLIC: handle_new_user runs for every sign-up, and called
--    as an RPC a trigger function only raises.
grant execute on function public.is_admin() to authenticated;
revoke execute on function public.block_user_by_username(p_username text) from public, anon;
revoke execute on function public.delete_user_account() from public, anon;
revoke execute on function public.export_user_data() from public, anon;
revoke execute on function public.get_post_by_id(p_post_id uuid) from public, anon;
revoke execute on function public.get_posts_with_reactions(p_cursor timestamp with time zone, p_limit integer) from public, anon;
revoke execute on function public.set_age_verification(p_birth_year integer, p_tos_accepted boolean) from public, anon;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.guard_username_change() from anon;
revoke execute on function public.handle_new_user() from anon;
revoke execute on function public.update_updated_at_column() from anon;

-- 2. A fixed search_path (advisor: function_search_path_mutable).
alter function public.get_user_chapters() set search_path = public, pg_temp;
alter function public.is_reserved_username(p_username text) set search_path = public, pg_temp;

-- 3. auth.uid() evaluated once per statement, not once per row (advisor:
--    auth_rls_initplan). Same expressions as prod's, wrapped in a select.
alter policy "Users can delete own reactions" on public.post_reactions
  using (((select auth.uid()) = user_id));

alter policy "Users can insert own reactions (block-aware, rate-limited)" on public.post_reactions
  with check ((((select auth.uid()) = user_id) AND can_react_to_post(post_id) AND (recent_reaction_count((select auth.uid())) < 60)));

alter policy "Users can read own or own-post reactions" on public.post_reactions
  using ((((select auth.uid()) = user_id) OR (EXISTS ( SELECT 1
   FROM public.posts p
  WHERE ((p.id = post_reactions.post_id) AND (p.user_id = (select auth.uid())))))));

alter policy "Rate limit post creation" on public.posts
  with check ((recent_post_count((select auth.uid())) < 10));

alter policy "Users can view own posts" on public.posts
  using (((select auth.uid()) = user_id));

alter policy "Users can insert own profile" on public.profiles
  with check (((select auth.uid()) = id));

alter policy "Users can update own profile" on public.profiles
  using (((select auth.uid()) = id));

alter policy "Users can view own profile" on public.profiles
  using (((select auth.uid()) = id));

alter policy "Users can delete own blocks" on public.user_blocks
  using (((select auth.uid()) = blocker_id));

alter policy "Users can read own blocks" on public.user_blocks
  using (((select auth.uid()) = blocker_id));

alter policy "Users read their own released usernames" on public.username_history
  using (((select auth.uid()) = user_id));

-- 4. The app does not use GraphQL, and pg_graphql published posts, profiles,
--    post_reactions and content_reports in its schema to anon (RLS still
--    applied). Supabase's event triggers leave graphql_public.graphql as a
--    placeholder, so PostgREST's exposed schemas are unaffected.
--    Re-enable with: create extension pg_graphql with schema graphql;
drop extension if exists pg_graphql;
