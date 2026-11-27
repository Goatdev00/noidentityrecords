-- ============================================================================
-- NO.IDENTITY RECORDS — catalog split: Productores vs Artistas
--
--   producer  made music for the label (NOID singles/EPs/albums, VA
--             compilations, remixes and edits put out by the label)
--   artist    took part in No.ID's podcasts, specials and resident sessions
--
-- /artistas shows Productores first. Only the label (admin/super) decides
-- the category: self-created profiles always start as `artist` and owners
-- can never change it.
-- ============================================================================

alter table public.artists
  add column if not exists kind text not null default 'artist';

alter table public.artists drop constraint if exists artists_kind_check;
alter table public.artists
  add constraint artists_kind_check check (kind in ('producer', 'artist'));

-- Seeded profiles with music released by the label (from soundcloud.com/noidcol
-- + the Bandcamp discography). Runs as the migration owner, so the guard allows it.
update public.artists
set kind = 'producer'
where slug in (
    '333', '9-8-r-p-m', 'a373', 'aeteris', 'alex-jockey', 'artyem', 'asmodeo',
    'blackjack', 'caotical-disordah', 'christian-nati', 'daboya',
    'dani-albert', 'dunkelheit', 'el-mamu', 'ever-l', 'felxhus', 'i-am',
    'ind-fx', 'jeronimo', 'joshua', 'kid-kronoz', 'lea-node', 'lomgio',
    'nico-lehoiat', 'nico-nova', 'oneiromancer', 'qv', 'red-black', 'rtsn',
    'sara-delirio', 'sinistermind', 'stain-x', 'tav-shvi', 'zewa'
  )
  and kind <> 'producer';

-- the seeded role line said "Artista del sello"; under Productores that reads
-- wrong. Only rows still carrying that exact seeded text (never an owner's own).
update public.artists
set subtitle = 'Productor del sello'
where kind = 'producer' and subtitle = 'Artista del sello';

create index if not exists idx_artists_status_kind on public.artists (status, kind);

-- ── guard: same rules as before + `kind` is the label's call ────────────────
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

  -- links / documents render as hrefs: http(s) only (blocks javascript: etc.)
  if jsonb_typeof(new.links) <> 'array' or jsonb_array_length(new.links) > 12 then
    raise exception 'links must be an array of at most 12' using errcode = '22023';
  end if;
  for e in select * from jsonb_array_elements(new.links) loop
    if jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'url', '') !~ '^https?://[^\s]+$'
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

  -- tracks are embedded through the SoundCloud widget: soundcloud URLs only
  if jsonb_typeof(new.tracks) <> 'array' or jsonb_array_length(new.tracks) > 8 then
    raise exception 'tracks must be an array of at most 8' using errcode = '22023';
  end if;
  for e in select * from jsonb_array_elements(new.tracks) loop
    if jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'url', '') !~ '^https://(www\.|m\.|on\.)?soundcloud\.com/[^\s]+$'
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

notify pgrst, 'reload schema';
