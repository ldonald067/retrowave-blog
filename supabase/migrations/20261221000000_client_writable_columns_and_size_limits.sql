-- What a signed-in client may write to its own entries, reactions and profile.
--
-- Row level security decides WHICH rows someone may write, not which columns.
-- anon and authenticated held INSERT and UPDATE on every column of posts and
-- post_reactions, so a request made without the app could:
--   * set created_at. The hourly limits (recent_post_count and
--     recent_reaction_count) count rows by created_at, so back-dated rows were
--     never counted;
--   * fill columns that have no length limit.
--
-- Column grants, not a trigger: the service role and the dashboard keep full
-- access, and a refused column fails loudly (42501) instead of being rewritten.
--
-- FROM NOW ON: a new posts column the app writes must be added to both grants
-- below, or every save that sends it is refused. createPost shows a 42501 as
-- the hourly-limit message, so that mistake would read as a rate limit.

-- -- posts ---------------------------------------------------------------
-- Not granted: id, created_at, updated_at (defaults and a trigger fill them),
-- author_id and excerpt (nothing writes them). user_id is set once, on insert.
revoke insert, update on public.posts from anon, authenticated;
grant insert (user_id, title, content, author, chapter, mood, music,
              embedded_links, has_media, is_private)
  on public.posts to authenticated;
grant update (title, content, author, chapter, mood, music,
              embedded_links, has_media, is_private)
  on public.posts to authenticated;

-- -- post_reactions ------------------------------------------------------
-- A reaction is added or removed, never edited (there is no UPDATE policy).
revoke insert, update on public.post_reactions from anon, authenticated;
grant insert (post_id, user_id, reaction_type)
  on public.post_reactions to authenticated;

-- -- Sizes ---------------------------------------------------------------
-- Far above anything real. Largest values in prod on 2026-12-21:
-- embedded_links 2 bytes, about 22 characters, private_chapters empty,
-- theme 13 characters.
alter table public.posts
  add constraint posts_embedded_links_size
    check (embedded_links is null or octet_length(embedded_links::text) <= 20000);

alter table public.profiles
  add constraint profiles_about_length
    check (about is null or char_length(about) <= 2000),
  add constraint profiles_theme_length
    check (theme is null or char_length(theme) <= 50),
  add constraint profiles_private_chapters_size
    check (cardinality(private_chapters) <= 1000
           and octet_length(private_chapters::text) <= 100000);

notify pgrst, 'reload schema';
