-- ---------------------------------------------------------------------------
-- Images & Videos ("Shoebox"), part 1 of 4: the account and everything it keeps.
--
-- Full-size originals live in the person's own Google Drives. These tables hold
-- the words, the albums, small-preview pointers and a ledger of where every
-- original is. Types: src/lib/images-videos/types.ts. Safe to run twice.
--
-- `user_id` is always the account that OWNS the row. Every child carries it and
-- points at its parent with (user_id, parent_id), so a row cannot reach into
-- another account whatever a caller sends.
--
-- An account row is what makes someone a "holder" of a shoebox. The app is
-- invite only, so signed-in sessions may read and change their own row but not
-- create one: only the server does that, after deciding who may come in.
-- ---------------------------------------------------------------------------

create table if not exists public.media_accounts (
  user_id             uuid primary key references auth.users(id) on delete cascade,
  created_at          timestamptz not null default now(),
  face_grouping_at    timestamptz,
  face_notice_version int,
  minors_attested_at  timestamptz,
  caretaker_on        boolean not null default true,
  reserve_bytes       bigint not null default 1073741824 check (reserve_bytes >= 0),
  migrated_at         timestamptz,
  migration_report    jsonb
);

create table if not exists public.media_files (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  created_at      timestamptz not null default now(),
  kind            text not null check (kind in ('photo','video')),
  name            text not null,
  mime            text not null,
  bytes           bigint not null check (bytes >= 0),
  sha256          text,
  width           int,
  height          int,
  duration_ms     int,
  taken_at        timestamptz,
  taken_at_source text not null default 'file' check (taken_at_source in ('exif','phone','file','typed')),
  place           text,
  source          text not null check (source in ('phone','upload','room','legacy')),
  room_id         uuid,
  uploaded_by     uuid,
  approved_at     timestamptz,
  device_ref      text,
  phone_state     text not null default 'unknown' check (phone_state in ('unknown','on_phone','safe','asked','gone')),
  phash           text,
  sharpness       real,
  duplicate_of    uuid,
  extra_decision  text check (extra_decision in ('keep','remove')),
  legacy_item_id  text,
  trashed_at      timestamptz,
  unique (user_id, id),
  unique (user_id, legacy_item_id),
  unique (user_id, device_ref),
  -- Lets a version prove its video is in the same room (part 2).
  unique (room_id, id),
  foreign key (user_id, duplicate_of) references public.media_files (user_id, id) on delete set null (duplicate_of)
);
create index if not exists media_files_taken_idx on public.media_files (user_id, taken_at desc);
create index if not exists media_files_phone_idx on public.media_files (user_id, phone_state);
create index if not exists media_files_phash_idx on public.media_files (user_id, phash);
create index if not exists media_files_sha_idx on public.media_files (user_id, sha256);
create index if not exists media_files_double_idx on public.media_files (user_id, duplicate_of) where duplicate_of is not null;
create index if not exists media_files_bin_idx on public.media_files (user_id, trashed_at) where trashed_at is not null;

create table if not exists public.media_previews (
  media_id   uuid not null,
  variant    text not null check (variant in ('thumb','poster','strip')),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  bucket     text not null default 'media-previews',
  object_key text not null,
  mime       text not null,
  bytes      int not null check (bytes >= 0),
  width      int,
  height     int,
  primary key (media_id, variant),
  foreign key (user_id, media_id) references public.media_files (user_id, id) on delete cascade
);
create index if not exists media_previews_user_idx on public.media_previews (user_id);

create table if not exists public.media_drives (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users(id) on delete cascade,
  created_at           timestamptz not null default now(),
  position             int not null,
  google_sub           text not null,
  email                text not null,
  label                text,
  refresh_token_sealed text,
  scopes               text not null,
  root_folder_id       text,
  limit_bytes          bigint,
  used_bytes           bigint,
  trash_bytes          bigint,
  measured_at          timestamptz,
  state                text not null default 'ready' check (state in ('ready','full','needs_signin','paused','disconnected')),
  last_error           text,
  unique (user_id, id),
  unique (user_id, google_sub),
  unique (user_id, position) deferrable initially immediate
);

create table if not exists public.media_locations (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  created_at      timestamptz not null default now(),
  media_id        uuid not null,
  drive_id        uuid not null,
  role            text not null default 'original' check (role in ('original','review')),
  drive_file_id   text not null,
  folder_id       text not null,
  folder_path     text not null,
  bytes           bigint not null,
  sha256          text,
  md5             text,
  state           text not null default 'uploaded' check (state in ('uploaded','verified','mismatch','missing','unreachable','superseded')),
  verified_at     timestamptz,
  last_checked_at timestamptz,
  last_error      text,
  unique (drive_id, drive_file_id),
  foreign key (user_id, media_id) references public.media_files (user_id, id) on delete cascade,
  -- A Drive with files in the ledger is disconnected, never deleted.
  foreign key (user_id, drive_id) references public.media_drives (user_id, id)
);
create unique index if not exists media_locations_current_idx on public.media_locations (media_id, role) where state <> 'superseded';
create index if not exists media_locations_check_idx on public.media_locations (user_id, last_checked_at nulls first);

create table if not exists public.media_albums (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users(id) on delete cascade,
  created_at         timestamptz not null default now(),
  name               text not null,
  kind               text not null default 'other' check (kind in ('person','event','meme','cooking','place','screenshot','other')),
  identity_id        text,
  cover_media_id     uuid,
  legacy_category_id text,
  position           int not null default 0,
  unique (user_id, id),
  unique (user_id, legacy_category_id),
  foreign key (user_id, cover_media_id) references public.media_files (user_id, id) on delete set null (cover_media_id)
);
create unique index if not exists media_albums_name_idx on public.media_albums (user_id, lower(name));

create table if not exists public.media_piles (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users(id) on delete cascade,
  created_at         timestamptz not null default now(),
  kind               text not null check (kind in ('person','event','meme','cooking','place','screenshot','other')),
  label              text not null,
  identity_id        text,
  suggested_album_id uuid,
  state              text not null default 'open' check (state in ('open','approved','dismissed')),
  count              int not null default 0,
  unique (user_id, id),
  foreign key (user_id, suggested_album_id) references public.media_albums (user_id, id) on delete set null (suggested_album_id)
);
create index if not exists media_piles_state_idx on public.media_piles (user_id, state, created_at desc);

create table if not exists public.media_pile_items (
  pile_id    uuid not null,
  media_id   uuid not null,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  confidence real,
  removed_at timestamptz,
  primary key (pile_id, media_id),
  foreign key (user_id, pile_id) references public.media_piles (user_id, id) on delete cascade,
  foreign key (user_id, media_id) references public.media_files (user_id, id) on delete cascade
);
-- A photo sits in one pile at a time.
create unique index if not exists media_pile_items_one_idx on public.media_pile_items (media_id) where removed_at is null;

create table if not exists public.media_approvals (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  pile_id    uuid,
  album_id   uuid,
  media_ids  uuid[] not null,
  action     text not null check (action in ('approve','undo')),
  by_user_id uuid not null,
  unique (user_id, id),
  foreign key (user_id, pile_id) references public.media_piles (user_id, id) on delete set null (pile_id),
  foreign key (user_id, album_id) references public.media_albums (user_id, id) on delete set null (album_id)
);

create table if not exists public.media_album_items (
  album_id    uuid not null,
  media_id    uuid not null,
  user_id     uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  -- Nothing is in an album without somebody's yes.
  approval_id uuid not null,
  primary key (album_id, media_id),
  foreign key (user_id, album_id) references public.media_albums (user_id, id) on delete cascade,
  foreign key (user_id, media_id) references public.media_files (user_id, id) on delete cascade,
  foreign key (user_id, approval_id) references public.media_approvals (user_id, id)
);
create index if not exists media_album_items_media_idx on public.media_album_items (media_id);

create table if not exists public.media_face_signatures (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  created_at       timestamptz not null default now(),
  -- The Profiles person id. A face with no name has no row here at all.
  identity_id      text not null,
  media_id         uuid,
  model            text not null,
  signature_sealed text not null,
  source           text not null check (source in ('profile_ref','named_pile','confirmed')),
  foreign key (user_id, media_id) references public.media_files (user_id, id) on delete cascade
);
create index if not exists media_face_signatures_person_idx on public.media_face_signatures (user_id, identity_id);
create index if not exists media_face_signatures_media_idx on public.media_face_signatures (media_id);

create table if not exists public.media_words (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  media_id    uuid not null,
  word        text not null,
  label       text not null,
  kind        text not null check (kind in ('person','event','holiday','place','thing')),
  source      text not null check (source in ('typed','spoken','suggested')),
  state       text not null default 'kept' check (state in ('suggested','kept','removed')),
  identity_id text,
  confidence  real,
  unique (media_id, kind, word),
  foreign key (user_id, media_id) references public.media_files (user_id, id) on delete cascade
);
create index if not exists media_words_word_idx on public.media_words (user_id, word) where state <> 'removed';

create table if not exists public.media_notes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  media_id   uuid not null,
  body       text not null,
  source     text not null check (source in ('typed','spoken')),
  audio_key  text,
  foreign key (user_id, media_id) references public.media_files (user_id, id) on delete cascade
);
create index if not exists media_notes_media_idx on public.media_notes (media_id);
create index if not exists media_notes_text_idx on public.media_notes using gin (to_tsvector('english', body));

create table if not exists public.media_transcripts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  media_id   uuid not null,
  start_ms   int not null check (start_ms >= 0),
  end_ms     int not null check (end_ms >= start_ms),
  body       text not null,
  lang       text,
  engine     text not null,
  edited_at  timestamptz,
  foreign key (user_id, media_id) references public.media_files (user_id, id) on delete cascade
);
create index if not exists media_transcripts_time_idx on public.media_transcripts (media_id, start_ms);
create index if not exists media_transcripts_text_idx on public.media_transcripts using gin (to_tsvector('english', body));

-- ----- who may touch what -----------------------------------------------------

do $$
declare t text;
begin
  -- The owner's own rows, read and written through their signed-in session.
  foreach t in array array['media_files','media_previews','media_piles','media_pile_items','media_albums','media_album_items','media_words','media_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists "owner" on public.%I', t);
    execute format('create policy "owner" on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;

  -- The owner may read; only the server writes.
  foreach t in array array['media_locations','media_transcripts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists "owner reads" on public.%I', t);
    execute format('create policy "owner reads" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;

  -- Sealed values: no policy and no grant. The server only.
  foreach t in array array['media_drives','media_face_signatures'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;

  foreach t in array array['media_accounts','media_files','media_previews','media_drives','media_locations','media_piles','media_pile_items','media_approvals',
    'media_albums','media_album_items','media_face_signatures','media_words','media_notes','media_transcripts'] loop
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Read and change your own settings; never create or delete the row (see the top).
alter table public.media_accounts enable row level security;
revoke all on public.media_accounts from public, anon, authenticated;
grant select, update on public.media_accounts to authenticated;
drop policy if exists "owner reads" on public.media_accounts;
create policy "owner reads" on public.media_accounts for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "owner changes" on public.media_accounts;
create policy "owner changes" on public.media_accounts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Every yes is written once and never edited.
alter table public.media_approvals enable row level security;
revoke all on public.media_approvals from public, anon, authenticated;
grant select, insert on public.media_approvals to authenticated;
drop policy if exists "owner reads" on public.media_approvals;
create policy "owner reads" on public.media_approvals for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "owner adds" on public.media_approvals;
create policy "owner adds" on public.media_approvals for insert to authenticated with check ((select auth.uid()) = user_id and (select auth.uid()) = by_user_id);
