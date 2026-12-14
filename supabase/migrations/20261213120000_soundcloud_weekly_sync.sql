-- ============================================================================
-- NO.IDENTITY RECORDS — weekly SoundCloud sync
--
-- Every Friday 18:00 Bogotá, whatever the label uploaded to
-- soundcloud.com/noidcol lands in media_embeds (podcast sessions → `podcast`,
-- everything else → `specials`), newest on top. It only ADDS rows: what the
-- label edits, hides, reorders or deletes in Gestión stays that way, because
-- each track is imported once (soundcloud_synced remembers it).
--
-- Runs entirely in Postgres (pg_cron + http): no secrets, no extra server.
-- Check the runs:  select * from cron.job_run_details order by start_time desc;
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists http with schema extensions;

create table if not exists public.soundcloud_synced (
  track_id  bigint primary key,
  title     text not null,
  synced_at timestamptz not null default now()
);
-- internal bookkeeping: RLS on, no policies, no grants
alter table public.soundcloud_synced enable row level security;
revoke all on table public.soundcloud_synced from anon, authenticated;

create or replace function public.sync_soundcloud()
returns text
language plpgsql
set search_path = ''
as $$
declare
  feed_url constant text := 'https://feeds.soundcloud.com/users/soundcloud:users:1351160535/sounds.rss';
  -- the catalog was curated by hand up to here; older tracks are never pulled in
  since    constant timestamptz := '2026-07-11 00:00+00';
  res      record;
  t        record;
  kind     text;
  label    text;
  who      text;
  podcasts int := 0;
  others   int := 0;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '30000');
  select r.status, r.content into res from extensions.http_get(feed_url) r;
  if res.status <> 200 then
    raise exception 'SoundCloud respondió %', res.status;
  end if;

  -- oldest first, so the newest ends up with the lowest position (= on top)
  for t in
    select x.link,
           x.pub::timestamptz as published,
           substring(x.guid from '(\d+)$')::bigint as track_id,
           btrim(regexp_replace(x.title, '\s+', ' ', 'g')) as title
    from xmltable('/rss/channel/item' passing xmlparse(document res.content)
           columns title text path 'title',
                   link  text path 'link',
                   guid  text path 'guid',
                   pub   text path 'pubDate') x
    where x.pub::timestamptz >= since
      and x.link like 'https://soundcloud.com/%'
      and x.guid ~ '\d+$'
    order by 2, 3
  loop
    insert into public.soundcloud_synced (track_id, title)
    values (t.track_id, t.title)
    on conflict do nothing;
    continue when not found; -- already imported on a previous run

    -- already added by hand from Gestión (track link or track id)
    continue when exists (
      select 1 from public.media_embeds m
      where position(t.link || '&' in
              replace(replace(m.embed_url, '%3A', ':'), '%2F', '/') || '&') > 0
         or position(t.track_id::text in m.embed_url) > 0
    );

    if t.title ~* 'podcast sessions' then
      -- "No.ID PODCAST SESSIONS: ETHERNET"
      kind  := 'podcast';
      label := 'Podcast Sessions';
      who   := regexp_replace(t.title, '^.*podcast sessions\s*:?\s*', '', 'i');
      podcasts := podcasts + 1;
    else
      kind   := 'specials';
      others := others + 1;
      if t.title ~* '\|\s*no\.?id specials' then
        -- "RTSN | No.ID Specials"
        label := 'Specials';
        who   := split_part(t.title, '|', 1);
      elsif t.title ~* '(ᴾᴿᴱᴹᴵᴱᴿᴱ|premiere)' then
        -- "ᴺᴼ.ᴵᴰ ᴾᴿᴱᴹᴵᴱᴿᴱ Xyzte - shallow pain"
        label := 'Premiere';
        who   := split_part(regexp_replace(t.title, '^.*?(ᴾᴿᴱᴹᴵᴱᴿᴱ|premiere)\s*:?\s*', '', 'i'), ' - ', 1);
      else
        -- "Lomgio - El Otro [NOID13] | FREE DOWNLOAD" → NOID13 · Lomgio
        label := coalesce(substring(t.title from '\[\s*(NOID[^\]]*?)\s*\]'), 'No.ID');
        who   := split_part(split_part(t.title, '|', 1), ' - ', 1);
      end if;
    end if;

    insert into public.media_embeds
      (platform, title, meta, embed_url, height, section, active, position, created_at)
    values (
      'soundcloud', label, nullif(btrim(who), ''),
      'https://w.soundcloud.com/player/?url='
        || replace(replace(t.link, ':', '%3A'), '/', '%2F')
        || '&color=%23171616&auto_play=false&hide_related=false&show_comments=true'
        || '&show_user=true&show_reposts=false&show_teaser=true&visual=true',
      280, kind, true,
      (select coalesce(min(m.position), 1) - 1 from public.media_embeds m where m.section = kind),
      t.published
    );
  end loop;

  return format('SoundCloud: %s podcasts y %s publicaciones nuevas', podcasts, others);
end;
$$;

-- not an API endpoint: only the scheduler (and the SQL Editor) runs it
revoke all on function public.sync_soundcloud() from public, anon, authenticated;

-- Fridays 23:00 UTC = 18:00 Bogotá (same name → re-running just updates it)
select cron.schedule('soundcloud-weekly', '0 23 * * 5', 'select public.sync_soundcloud()');

-- catch up right now; this is the result the SQL Editor shows
select public.sync_soundcloud();
