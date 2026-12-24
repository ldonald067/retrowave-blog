-- Hiding a reported entry sticks, a public page can be reported, and the
-- operator can lift a hide.
--
-- "Hide entry" only set posts.is_private, which the author can set back: the one
-- entry ever hidden was public again when this was written. The report row is now
-- what holds it. While a report on an entry or a page is 'actioned', nobody can
-- make that entry or page public. content_reports has RLS and no policies, so no
-- client can touch the row; only admin_resolve_report changes it.
--
-- status: open -> actioned (hidden, and held) -> reviewed (hold lifted)
--         open -> dismissed

-- -- 1. a report can be about a page ----------------------------------------
-- post_id null = the report is about reported_user_id's public page.
alter table public.content_reports alter column post_id drop not null;
alter table public.content_reports drop constraint if exists content_reports_has_target;
alter table public.content_reports add constraint content_reports_has_target
  check (post_id is not null or reported_user_id is not null);

-- -- 2. hides the author already undid --------------------------------------
-- Left 'actioned', the entry would lock the next time its author made it private.
update public.content_reports r
   set status = 'reviewed'
  from public.posts p
 where p.id = r.post_id
   and r.status = 'actioned'
   and p.is_private is not true;

-- -- 3. the hold ------------------------------------------------------------
-- 42501 on purpose: builds without the new message show "You do not have
-- permission to perform this action", and the client does not retry it.
create or replace function public.hold_hidden_entry()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if exists (
    select 1 from public.content_reports
    where post_id = new.id and status = 'actioned'
  ) then
    raise exception 'hidden_by_moderation:entry' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists posts_hold_hidden_entry on public.posts;
create trigger posts_hold_hidden_entry
  before update on public.posts
  for each row
  when (old.is_private is true and new.is_private is not true)
  execute function public.hold_hidden_entry();

create or replace function public.hold_hidden_page()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if exists (
    select 1 from public.content_reports
    where post_id is null and reported_user_id = new.id and status = 'actioned'
  ) then
    raise exception 'hidden_by_moderation:page' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_hold_hidden_page on public.profiles;
create trigger profiles_hold_hidden_page
  before update on public.profiles
  for each row
  when (old.is_public is not true and new.is_public is true)
  execute function public.hold_hidden_page();

revoke all on function public.hold_hidden_entry() from public, anon, authenticated;
revoke all on function public.hold_hidden_page() from public, anon, authenticated;

-- -- 4. report a page -------------------------------------------------------
-- The same limits as report_public_post, counted per page.
create or replace function public.report_public_profile(
  p_username text,
  p_reason   text,
  p_details  text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_reporter uuid := auth.uid();
  v_owner    uuid;
begin
  if p_reason is null or p_reason not in ('harassment', 'adult', 'violence', 'spam', 'other') then
    raise exception 'Invalid report reason';
  end if;

  select id into v_owner
  from public.profiles
  where username = p_username and is_public = true;

  -- One answer for a private page and a missing one.
  if v_owner is null then
    raise exception 'Page not found';
  end if;

  perform pg_advisory_xact_lock(hashtext('report-page:' || v_owner::text));

  if v_reporter is not null then
    if (
      select count(*) from public.content_reports
      where reporter_id = v_reporter and created_at > now() - interval '1 hour'
    ) >= 20 then
      raise exception 'Too many reports, please try again later';
    end if;

    if exists (
      select 1 from public.content_reports
      where post_id is null
        and reported_user_id = v_owner
        and reporter_id = v_reporter
        and created_at > now() - interval '1 day'
    ) then
      return jsonb_build_object('reported', true, 'duplicate', true);
    end if;
  elsif (
    select count(*) from public.content_reports
    where post_id is null
      and reported_user_id = v_owner
      and reporter_id is null
      and created_at > now() - interval '1 hour'
  ) >= 10 then
    raise exception 'Too many reports, please try again later';
  end if;

  insert into public.content_reports (post_id, reported_user_id, reporter_id, reason, details)
  values (null, v_owner, v_reporter, p_reason, nullif(btrim(coalesce(p_details, '')), ''));

  return jsonb_build_object('reported', true);
end;
$$;

revoke all on function public.report_public_profile(text, text, text) from public;
grant execute on function public.report_public_profile(text, text, text) to anon, authenticated;

-- -- 5. the operator's queue ------------------------------------------------
-- Same columns as before, so older builds still read it. For a page, post_id is
-- null, the title is the display name and the excerpt is the page's own words.
create or replace function public.admin_list_reports(p_status text default 'open')
returns table (
  report_id uuid,
  reason text,
  details text,
  status text,
  created_at timestamptz,
  post_id uuid,
  post_title text,
  post_excerpt text,
  post_is_private boolean,
  author_username text,
  reporter_username text,
  report_count bigint
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;

  return query
  select
    r.id,
    r.reason,
    r.details,
    r.status,
    r.created_at,
    r.post_id,
    case when r.post_id is null
      then coalesce(nullif(btrim(author.display_name), ''), author.username)
      else p.title end,
    case when r.post_id is null
      then concat_ws(E'\n\n',
        nullif(btrim(author.status_message), ''),
        nullif(btrim(author.bio), ''),
        nullif(btrim(author.current_music), ''))
      else left(p.content, 600) end,
    case when r.post_id is null
      then author.is_public is not true
      else p.is_private end,
    author.username,
    reporter.username,
    case when r.post_id is null
      then (select count(*) from public.content_reports c2
            where c2.post_id is null and c2.reported_user_id = r.reported_user_id)
      else (select count(*) from public.content_reports c2 where c2.post_id = r.post_id) end
  from public.content_reports r
  left join public.posts p on p.id = r.post_id
  left join public.profiles author on author.id = r.reported_user_id
  left join public.profiles reporter on reporter.id = r.reporter_id
  where p_status is null or r.status = p_status
  order by r.created_at desc;
end;
$$;

create or replace function public.admin_resolve_report(p_report_id uuid, p_action text)
returns text
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_post_id uuid;
  v_user_id uuid;
  v_new_status text;
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;

  if p_action not in ('remove', 'dismiss', 'restore') then
    raise exception 'unknown action: %', p_action;
  end if;

  select post_id, reported_user_id into v_post_id, v_user_id
  from public.content_reports
  where id = p_report_id;

  if not found then
    raise exception 'report not found';
  end if;

  -- Lifts the hold and publishes nothing: that stays the author's choice. Every
  -- report holding the same entry or page goes, or one would keep it held.
  if p_action = 'restore' then
    update public.content_reports
       set status = 'reviewed'
     where status = 'actioned'
       and case when v_post_id is null
             then post_id is null and reported_user_id = v_user_id
             else post_id = v_post_id end;
    return 'reviewed';
  end if;

  if p_action = 'remove' then
    if v_post_id is null then
      update public.profiles set is_public = false where id = v_user_id;
    else
      update public.posts set is_private = true where id = v_post_id;
    end if;
    v_new_status := 'actioned';
  else
    v_new_status := 'dismissed';
  end if;

  update public.content_reports set status = v_new_status where id = p_report_id;
  return v_new_status;
end;
$$;

revoke all on function public.admin_list_reports(text) from public, anon;
revoke all on function public.admin_resolve_report(uuid, text) from public, anon;
grant execute on function public.admin_list_reports(text) to authenticated;
grant execute on function public.admin_resolve_report(uuid, text) to authenticated;

notify pgrst, 'reload schema';
