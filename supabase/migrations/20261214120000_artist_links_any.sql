-- ============================================================================
-- NO.IDENTITY RECORDS — artist profiles accept every kind of link
--
--   · links: an email becomes a mailto: button (it used to be saved as a broken
--     web address, e.g. https://name@gmail.com/)
--   · tracks: SoundCloud short links (on.soundcloud.com/…) and mobile links
--     don't play in the SoundCloud player, so /perfil/artista asks SoundCloud
--     which track they point to and stores api.soundcloud.com/tracks/{id};
--     tracks already saved that way are repaired below
--
-- Only the two URL checks in artists_guard change; the rest is the function
-- from 20261127120000_artist_kind.sql as is. Safe to run more than once.
-- ============================================================================

create or replace function public.artists_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  privileged boolean := public.is_admin() or current_user not in ('anon', 'authenticated');
  e jsonb;
begin
  new.name     := btrim(coalesce(new.name, ''));
  new.subtitle := nullif(btrim(new.subtitle), '');
  new.city     := nullif(btrim(new.city), '');
  new.bio      := nullif(btrim(new.bio), '');

  if char_length(new.name) not between 1 and 80 then
    raise exception 'artist name must be 1-80 characters' using errcode = '22023';
  end if;
  if char_length(coalesce(new.subtitle, '')) > 80
     or char_length(coalesce(new.city, '')) > 60
     or char_length(coalesce(new.bio, '')) > 4000 then
    raise exception 'artist text field too long' using errcode = '22023';
  end if;
  if new.image_url is not null and new.image_url !~ '^https://' then
    raise exception 'image_url must be https' using errcode = '22023';
  end if;

  -- links / documents render as hrefs: http(s) or, for links, mailto: (blocks javascript: etc.)
  if jsonb_typeof(new.links) <> 'array' or jsonb_array_length(new.links) > 12 then
    raise exception 'links must be an array of at most 12' using errcode = '22023';
  end if;
  for e in select * from jsonb_array_elements(new.links) loop
    if jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'url', '') !~ '^(https?://[^\s]+|mailto:[^\s@/?#]+@[^\s@/?#]+\.[^\s@/?#]+)$'
       or char_length(coalesce(e ->> 'label', '')) not between 1 and 40 then
      raise exception 'invalid link' using errcode = '22023';
    end if;
  end loop;

  if jsonb_typeof(new.documents) <> 'array' or jsonb_array_length(new.documents) > 6 then
    raise exception 'documents must be an array of at most 6' using errcode = '22023';
  end if;
  for e in select * from jsonb_array_elements(new.documents) loop
    if jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'url', '') !~ '^https://[^\s]+$'
       or char_length(coalesce(e ->> 'label', '')) not between 1 and 40 then
      raise exception 'invalid document' using errcode = '22023';
    end if;
  end loop;

  -- tracks are embedded through the SoundCloud widget: soundcloud URLs only.
  -- Short (on.) and mobile (m.) links don't play there, so the site stores the
  -- api.soundcloud.com address SoundCloud resolves them to.
  if jsonb_typeof(new.tracks) <> 'array' or jsonb_array_length(new.tracks) > 8 then
    raise exception 'tracks must be an array of at most 8' using errcode = '22023';
  end if;
  for e in select * from jsonb_array_elements(new.tracks) loop
    if jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'url', '') !~ '^https://((www\.|m\.|on\.)?soundcloud\.com/[^\s]+|api\.soundcloud\.com/(tracks|playlists|users)/[0-9]+(\?secret_token=s-[A-Za-z0-9]+)?)$'
       or char_length(coalesce(e ->> 'title', '')) > 160 then
      raise exception 'invalid track' using errcode = '22023';
    end if;
  end loop;

  if tg_op = 'INSERT' then
    if not privileged then
      -- self-service: always yours, pending review, an `artist`, slug from the name
      new.user_id  := auth.uid();
      new.status   := 'pending';
      new.kind     := 'artist';
      new.position := 0;
      new.slug     := null;
    end if;
    if new.slug is null or btrim(new.slug) = '' then
      new.slug := public.artist_unique_slug(new.name);
    end if;
  else
    if not privileged then
      new.user_id    := old.user_id;
      new.status     := old.status;
      new.kind       := old.kind;
      new.slug       := old.slug;
      new.position   := old.position;
      new.created_at := old.created_at;
    end if;
    new.updated_at := now();
  end if;

  if new.slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'invalid slug' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- repair emails that were saved as web addresses before this existed
update public.artists a
set links = (
  select jsonb_agg(
           case
             when e ->> 'url' ~* '^https?://[^/@\s:]+@[^/@\s]+\.[a-z]{2,}/?$'
             then jsonb_set(e, '{url}', to_jsonb('mailto:' || rtrim(regexp_replace(e ->> 'url', '^https?://', '', 'i'), '/')))
             else e
           end
           order by ord)
  from jsonb_array_elements(a.links) with ordinality as t(e, ord)
)
where exists (
  select 1 from jsonb_array_elements(a.links) e
  where e ->> 'url' ~* '^https?://[^/@\s:]+@[^/@\s]+\.[a-z]{2,}/?$'
);

-- repair tracks saved as short (on.) or mobile (m.) links: they were stored
-- but never played. Mobile → the same address on soundcloud.com; short →
-- asked to SoundCloud (oEmbed). A link that can't be resolved stays as it was.
create extension if not exists http with schema extensions;

do $$
declare
  r       record;
  t       jsonb;
  fixed   jsonb;
  u       text;
  src     text;
  res     extensions.http_response;
  body    jsonb;
  changed boolean;
begin
  for r in
    select id, tracks from public.artists
    where exists (
      select 1 from jsonb_array_elements(tracks) e
      where e ->> 'url' ~* '^https://(m|on)\.soundcloud\.com/'
    )
  loop
    fixed := '[]'::jsonb;
    changed := false;
    for t in select e from jsonb_array_elements(r.tracks) as x(e) loop
      u := t ->> 'url';
      if u ~* '^https://m\.soundcloud\.com/' then
        t := jsonb_set(t, '{url}', to_jsonb(regexp_replace(regexp_replace(u, '^https://m\.', 'https://', 'i'), '[?#].*$', '')));
        changed := true;
      elsif u ~* '^https://on\.soundcloud\.com/' then
        begin
          res := extensions.http_get('https://soundcloud.com/oembed?format=json&url=' || extensions.urlencode(u));
          if res.status = 200 then
            body := res.content::jsonb;
            src := substring(body ->> 'html' from '[?&]url=([^&"]+)');
            src := replace(replace(replace(replace(src, '%3A', ':'), '%2F', '/'), '%3F', '?'), '%3D', '=');
            if src ~ '^https://api\.soundcloud\.com/(tracks|playlists|users)/[0-9]+(\?secret_token=s-[A-Za-z0-9]+)?$' then
              t := jsonb_set(t, '{url}', to_jsonb(src));
              if coalesce(t ->> 'title', '') = '' and coalesce(body ->> 'title', '') <> '' then
                t := jsonb_set(t, '{title}', to_jsonb(left(body ->> 'title', 160)));
              end if;
              changed := true;
            end if;
          end if;
        exception when others then
          null; -- SoundCloud unreachable or odd answer: keep the link as it was
        end;
      end if;
      fixed := fixed || jsonb_build_array(t);
    end loop;
    if changed then
      update public.artists set tracks = fixed where id = r.id;
    end if;
  end loop;
end
$$;

notify pgrst, 'reload schema';
