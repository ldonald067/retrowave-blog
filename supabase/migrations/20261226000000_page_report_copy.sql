-- A page report keeps the page's words as they were when it was filed.
--
-- The reports screen read the page live, so an owner could reword an abusive bio
-- before the operator looked and the report seemed baseless. The mood was missing
-- too: the app offers a fixed list, but a direct request can save any 100
-- characters there, and the public page shows them.
--
-- Entries are still read live. Only a page's own words are copied.

alter table public.content_reports add column if not exists page_copy text;

-- Every word a public page shows of its owner's, labelled, skipping empty fields.
create or replace function public.page_words(p public.profiles)
returns text
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select concat_ws(E'\n',
    'username: ' || p.username,
    'name: ' || nullif(btrim(p.display_name), ''),
    'status: ' || nullif(btrim(p.status_message), ''),
    'mood: ' || nullif(btrim(p.current_mood), ''),
    'song: ' || nullif(btrim(p.current_music), ''),
    'bio: ' || nullif(btrim(p.bio), ''));
$$;

-- Only the two functions below call it, as their owner.
revoke all on function public.page_words(public.profiles) from public, anon, authenticated;

-- As in 20261224000000, plus the copy.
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
  v_copy     text;
begin
  if p_reason is null or p_reason not in ('harassment', 'adult', 'violence', 'spam', 'other') then
    raise exception 'Invalid report reason';
  end if;

  select pr.id, public.page_words(pr) into v_owner, v_copy
  from public.profiles pr
  where pr.username = p_username and pr.is_public = true;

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

  insert into public.content_reports
    (post_id, reported_user_id, reporter_id, reason, details, page_copy)
  values
    (null, v_owner, v_reporter, p_reason, nullif(btrim(coalesce(p_details, '')), ''), v_copy);

  return jsonb_build_object('reported', true);
end;
$$;

revoke all on function public.report_public_profile(text, text, text) from public;
grant execute on function public.report_public_profile(text, text, text) to anon, authenticated;

-- Same columns as before, so older builds still read it. They call every report an
-- "entry", so a page's title says that it is a whole page. The excerpt is the
-- page as it was reported, then as it is now if it changed.
-- author.* and not author: posts has a column of that name, which would win.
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
      then 'WHOLE PAGE: ' || coalesce(nullif(btrim(author.display_name), ''), author.username, '')
      else p.title end,
    case
      when r.post_id is not null then left(p.content, 600)
      when r.page_copy is null or r.page_copy = public.page_words(author.*)
        then public.page_words(author.*)
      else r.page_copy || E'\n\n(changed since the report. now it says:)\n'
        || public.page_words(author.*)
    end,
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

revoke all on function public.admin_list_reports(text) from public, anon;
grant execute on function public.admin_list_reports(text) to authenticated;

notify pgrst, 'reload schema';
