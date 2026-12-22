-- The smaller items from the security audit of 2026-12-21 that live in the
-- database.

-- -- A new profile names only the columns the app sends ----------------------
-- protect_is_admin and protect_coppa_fields fire on UPDATE only, and the INSERT
-- policy checks only the id, so an insert could have said is_admin = true. Not
-- reachable today (every account that can sign in already has a profile, and
-- there is one per account), but nothing else would have stopped it.
-- UPDATE stays as it is for authenticated: the triggers guard those columns.
revoke insert, update on public.profiles from anon;
revoke insert on public.profiles from authenticated;
grant insert (id, username, display_name, age_verified, tos_accepted, birth_year)
  on public.profiles to authenticated;

-- -- Avatars come from the avatar service ------------------------------------
-- The app only offers DiceBear pictures, but a request made without it could
-- save any address, and a public page loads it for every visitor: an image
-- nobody moderates, from a host that then sees their IP address.
-- No profile had an avatar_url on 2026-12-22.
alter table public.profiles drop constraint profiles_avatar_url_check;
alter table public.profiles add constraint profiles_avatar_url_check
  check (avatar_url is null
         or (char_length(avatar_url) <= 500
             and avatar_url like 'https://api.dicebear.com/%'));

-- -- New functions start closed to signed-out visitors -----------------------
-- Supabase's defaults let anon call every new function in public, once directly
-- and once through PUBLIC, so each migration had to remember to revoke both.
-- Existing functions keep their grants, and CREATE OR REPLACE keeps them too.
-- FROM NOW ON: a function that signed-out visitors need, or one that is dropped
-- and recreated, needs its own GRANT EXECUTE ... TO anon.
alter default privileges for role postgres in schema public
  revoke execute on functions from anon;
alter default privileges for role postgres
  revoke execute on functions from public;

notify pgrst, 'reload schema';
