-- ============================================================================
-- GENERATED FILE — do not edit by hand.
--
-- Every migration in ./migrations concatenated in order, for the one case the
-- Supabase CLI cannot cover: applying the schema by pasting into the dashboard
-- SQL Editor when no database credential is available locally.
--
-- The migrations themselves are the source of truth. Regenerate with:
--   scripts/build-all-schemas.sh
--
-- Every statement is idempotent (create ... if not exists / drop policy if
-- exists / duplicate_object guards), so running this more than once is safe.
-- ============================================================================



-- ####################################################################
-- MIGRATION: 20260831000000_projects_timeline.sql
-- ####################################################################

-- ============================================================================
-- Projects Timeline — Supabase schema
-- Run this in the Supabase SQL editor (or via `supabase db push`).
-- Provides: tables, relationships, Row Level Security (per-user isolation),
-- an updated_at trigger, and a private storage bucket for version files.
-- ============================================================================

-- ----- Enums ---------------------------------------------------------------
do $$ begin
  create type feature_group as enum ('core', 'supporting');
exception when duplicate_object then null; end $$;

do $$ begin
  create type knowledge_kind as enum (
    'note', 'idea', 'feature_request', 'ai_conversation',
    'claude_conversation', 'chatgpt_conversation', 'dev_update',
    'documentation', 'bug_report', 'brain_dump'
  );
exception when duplicate_object then null; end $$;

-- ----- Tables --------------------------------------------------------------
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  one_liner   text not null default '',
  overview    text not null default '',      -- short "basic overview"
  detailed    text not null default '',      -- long-form "detailed explanation"
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- If upgrading an existing database, add the column:
alter table public.projects add column if not exists detailed text not null default '';

create table if not exists public.features (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  title       text not null,
  description text not null default '',
  "group"     feature_group not null default 'supporting',
  created_at  timestamptz not null default now()
);

create table if not exists public.versions (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  number      text not null,
  summary     text not null default '',
  created_at  timestamptz not null default now()
);

create table if not exists public.files (
  id          uuid primary key default gen_random_uuid(),
  version_id  uuid not null references public.versions (id) on delete cascade,
  name        text not null,
  type        text not null default '',
  size        bigint not null default 0,
  url         text,                       -- storage path within the bucket
  created_at  timestamptz not null default now()
);

create table if not exists public.knowledge_entries (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  kind        knowledge_kind not null default 'note',
  title       text not null default '',
  content     text not null,
  attachment  jsonb,                      -- { name, type, size, url } of a summarised source file
  created_at  timestamptz not null default now()
);

-- If upgrading an existing database, add the column:
alter table public.knowledge_entries add column if not exists attachment jsonb;

-- ----- Indexes -------------------------------------------------------------
create index if not exists idx_projects_user        on public.projects (user_id, updated_at desc);
create index if not exists idx_features_project      on public.features (project_id);
create index if not exists idx_versions_project      on public.versions (project_id, created_at);
create index if not exists idx_files_version         on public.files (version_id);
create index if not exists idx_knowledge_project     on public.knowledge_entries (project_id, created_at);

-- ----- updated_at trigger --------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function public.touch_updated_at();

-- ============================================================================
-- Row Level Security — every row is owned by a user (directly or via project).
-- ============================================================================
alter table public.projects          enable row level security;
alter table public.features          enable row level security;
alter table public.versions          enable row level security;
alter table public.files             enable row level security;
alter table public.knowledge_entries enable row level security;

-- Helper: does the current user own this project?
create or replace function public.owns_project(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.projects p
    where p.id = pid and p.user_id = auth.uid()
  );
$$;

-- projects: full access to your own rows
drop policy if exists projects_owner on public.projects;
create policy projects_owner on public.projects
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- features
drop policy if exists features_owner on public.features;
create policy features_owner on public.features
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

-- versions
drop policy if exists versions_owner on public.versions;
create policy versions_owner on public.versions
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

-- knowledge entries
drop policy if exists knowledge_owner on public.knowledge_entries;
create policy knowledge_owner on public.knowledge_entries
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

-- files: owned via version -> project
create or replace function public.owns_version(vid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.versions v
    join public.projects p on p.id = v.project_id
    where v.id = vid and p.user_id = auth.uid()
  );
$$;

drop policy if exists files_owner on public.files;
create policy files_owner on public.files
  for all using (public.owns_version(version_id))
  with check (public.owns_version(version_id));

-- ============================================================================
-- Storage bucket for version files (private; access via signed URLs).
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('project-files', 'project-files', false)
on conflict (id) do nothing;

-- Authenticated users can manage objects in the bucket. Tighten further by
-- encoding ownership in the object path if you need per-user object isolation.
drop policy if exists project_files_rw on storage.objects;
create policy project_files_rw on storage.objects
  for all to authenticated
  using (bucket_id = 'project-files')
  with check (bucket_id = 'project-files');


-- ####################################################################
-- MIGRATION: 20260831000100_cookbook_genie.sql
-- ####################################################################

-- ============================================================================
-- Cookbook Genie — Supabase schema
-- Run this in the Supabase SQL editor (or via `supabase db push`).
-- Provides: tables, enums, Row Level Security (per-user isolation + sharing),
-- an updated_at trigger, a profiles auto-insert trigger, and a public storage
-- bucket for recipe images.
-- ============================================================================

-- ----- Enums ---------------------------------------------------------------
do $$ begin
  create type cookbook_privacy as enum ('private', 'shared', 'public');
exception when duplicate_object then null; end $$;
-- If upgrading an existing database, add the new value:
do $$ begin
  alter type cookbook_privacy add value if not exists 'public';
exception when others then null; end $$;

do $$ begin
  create type share_access_level as enum ('view_only', 'copy');
exception when duplicate_object then null; end $$;

-- ----- Tables --------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null unique references auth.users (id) on delete cascade,
  display_name text,
  username     text,
  avatar_url   text,
  bio          text,
  preferences  jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
-- If upgrading an existing database, add the column:
alter table public.profiles add column if not exists bio text;

create table if not exists public.cookbooks (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references auth.users (id) on delete cascade,
  name            text not null,
  description     text,
  color_theme     text,
  cover_image_url text,
  privacy         cookbook_privacy not null default 'public',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Social: stars (likes) on cookbooks, and follows between users.
create table if not exists public.cookbook_stars (
  id          uuid primary key default gen_random_uuid(),
  cookbook_id uuid not null references public.cookbooks (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (cookbook_id, user_id)
);

create table if not exists public.follows (
  id           uuid primary key default gen_random_uuid(),
  follower_id  uuid not null references auth.users (id) on delete cascade,
  following_id uuid not null references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  unique (follower_id, following_id),
  check (follower_id <> following_id)
);

create table if not exists public.recipes (
  id             uuid primary key default gen_random_uuid(),
  cookbook_id    uuid not null references public.cookbooks (id) on delete cascade,
  title          text not null,
  description    text,
  ingredients    jsonb,
  instructions   jsonb,
  prep_time      integer,
  cook_time      integer,
  servings       integer,
  calories       integer,
  dietary_tags   text[],
  protein_tags   text[],
  meal_type_tags text[],
  cuisine_tags   text[],
  image_url      text,
  plating_style  text,
  lighting_style text,
  notes          text,
  position       integer,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.recipe_versions (
  id             uuid primary key default gen_random_uuid(),
  recipe_id      uuid not null references public.recipes (id) on delete cascade,
  version_number integer not null default 1,
  recipe_data    jsonb not null,
  created_at     timestamptz not null default now()
);

create table if not exists public.cookbook_shares (
  id                  uuid primary key default gen_random_uuid(),
  cookbook_id         uuid not null references public.cookbooks (id) on delete cascade,
  shared_by           uuid not null references auth.users (id) on delete cascade,
  shared_with_email   text,
  shared_with_user_id uuid references auth.users (id) on delete cascade,
  share_link_token    text unique,
  access_level        share_access_level not null default 'copy',
  expires_at          timestamptz,
  created_at          timestamptz not null default now()
);

create table if not exists public.favorite_cities (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  name       text not null,
  country    text,
  notes      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.favorite_restaurants (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  city_id      uuid not null references public.favorite_cities (id) on delete cascade,
  name         text not null,
  cuisine_type text,
  rating       integer,
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.favorite_dishes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  restaurant_id uuid not null references public.favorite_restaurants (id) on delete cascade,
  name          text not null,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ----- updated_at trigger --------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','cookbooks','recipes','favorite_cities','favorite_restaurants','favorite_dishes']
  loop
    execute format('drop trigger if exists trg_touch_%1$s on public.%1$s', t);
    execute format('create trigger trg_touch_%1$s before update on public.%1$s for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ----- Auto-create profile on signup --------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, display_name, username)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    split_part(new.email, '@', 1)
  )
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----- Helper: can this user view this cookbook? ---------------------------
create or replace function public.can_view_cookbook(_cookbook_id uuid, _user_id uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from public.cookbooks c
    where c.id = _cookbook_id and (c.owner_id = _user_id or c.privacy = 'public')
  ) or exists (
    select 1 from public.cookbook_shares s
    where s.cookbook_id = _cookbook_id
      and (s.shared_with_user_id = _user_id
           or s.shared_with_email = (select email from auth.users where id = _user_id)
           or s.share_link_token is not null)
  );
$$;

create or replace function public.is_cookbook_owner(_cookbook_id uuid, _user_id uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.cookbooks c where c.id = _cookbook_id and c.owner_id = _user_id);
$$;

-- ----- Row Level Security --------------------------------------------------
alter table public.profiles             enable row level security;
alter table public.cookbooks            enable row level security;
alter table public.cookbook_stars       enable row level security;
alter table public.follows              enable row level security;
alter table public.recipes              enable row level security;
alter table public.recipe_versions      enable row level security;
alter table public.cookbook_shares      enable row level security;
alter table public.favorite_cities      enable row level security;
alter table public.favorite_restaurants enable row level security;
alter table public.favorite_dishes      enable row level security;

-- cookbook_stars: everyone can read (for counts & leaderboards); star/unstar your own.
drop policy if exists stars_select on public.cookbook_stars;
create policy stars_select on public.cookbook_stars for select using (true);
drop policy if exists stars_insert on public.cookbook_stars;
create policy stars_insert on public.cookbook_stars for insert with check (auth.uid() = user_id);
drop policy if exists stars_delete on public.cookbook_stars;
create policy stars_delete on public.cookbook_stars for delete using (auth.uid() = user_id);

-- follows: everyone can read (for counts); follow/unfollow as yourself.
drop policy if exists follows_select on public.follows;
create policy follows_select on public.follows for select using (true);
drop policy if exists follows_insert on public.follows;
create policy follows_insert on public.follows for insert with check (auth.uid() = follower_id);
drop policy if exists follows_delete on public.follows;
create policy follows_delete on public.follows for delete using (auth.uid() = follower_id);

-- profiles: readable by all authenticated users, writable by owner
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select using (true);
drop policy if exists profiles_upsert on public.profiles;
create policy profiles_upsert on public.profiles for insert with check (auth.uid() = user_id);
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update using (auth.uid() = user_id);

-- cookbooks: owner full access; shared users can view
drop policy if exists cookbooks_select on public.cookbooks;
create policy cookbooks_select on public.cookbooks for select
  using (public.can_view_cookbook(id, auth.uid()));
drop policy if exists cookbooks_insert on public.cookbooks;
create policy cookbooks_insert on public.cookbooks for insert with check (auth.uid() = owner_id);
drop policy if exists cookbooks_update on public.cookbooks;
create policy cookbooks_update on public.cookbooks for update using (auth.uid() = owner_id);
drop policy if exists cookbooks_delete on public.cookbooks;
create policy cookbooks_delete on public.cookbooks for delete using (auth.uid() = owner_id);

-- recipes: viewable if you can view the cookbook; writable by cookbook owner
drop policy if exists recipes_select on public.recipes;
create policy recipes_select on public.recipes for select
  using (public.can_view_cookbook(cookbook_id, auth.uid()));
drop policy if exists recipes_insert on public.recipes;
create policy recipes_insert on public.recipes for insert
  with check (public.is_cookbook_owner(cookbook_id, auth.uid()));
drop policy if exists recipes_update on public.recipes;
create policy recipes_update on public.recipes for update
  using (public.is_cookbook_owner(cookbook_id, auth.uid()));
drop policy if exists recipes_delete on public.recipes;
create policy recipes_delete on public.recipes for delete
  using (public.is_cookbook_owner(cookbook_id, auth.uid()));

-- recipe_versions: follow the recipe's cookbook
drop policy if exists recipe_versions_all on public.recipe_versions;
create policy recipe_versions_all on public.recipe_versions for all
  using (exists (select 1 from public.recipes r where r.id = recipe_id and public.can_view_cookbook(r.cookbook_id, auth.uid())))
  with check (exists (select 1 from public.recipes r where r.id = recipe_id and public.is_cookbook_owner(r.cookbook_id, auth.uid())));

-- cookbook_shares: sharer manages; recipients can read their own shares
drop policy if exists shares_select on public.cookbook_shares;
create policy shares_select on public.cookbook_shares for select
  using (
    shared_by = auth.uid()
    or shared_with_user_id = auth.uid()
    or shared_with_email = (auth.jwt() ->> 'email')
    or share_link_token is not null
  );
drop policy if exists shares_insert on public.cookbook_shares;
create policy shares_insert on public.cookbook_shares for insert
  with check (auth.uid() = shared_by and public.is_cookbook_owner(cookbook_id, auth.uid()));
drop policy if exists shares_update on public.cookbook_shares;
create policy shares_update on public.cookbook_shares for update
  using (shared_by = auth.uid() or shared_with_user_id is null);
drop policy if exists shares_delete on public.cookbook_shares;
create policy shares_delete on public.cookbook_shares for delete using (shared_by = auth.uid());

-- favorites: writes are per-user. Cities and restaurants are world-readable so
-- the per-city restaurant leaderboard can aggregate across all members; dishes
-- stay private to their owner.
do $$
declare t text;
begin
  foreach t in array array['favorite_cities','favorite_restaurants','favorite_dishes']
  loop
    execute format('drop policy if exists %1$s_all on public.%1$s', t);
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('drop policy if exists %1$s_insert on public.%1$s', t);
    execute format('drop policy if exists %1$s_update on public.%1$s', t);
    execute format('drop policy if exists %1$s_delete on public.%1$s', t);
    execute format('create policy %1$s_insert on public.%1$s for insert with check (auth.uid() = user_id)', t);
    execute format('create policy %1$s_update on public.%1$s for update using (auth.uid() = user_id)', t);
    execute format('create policy %1$s_delete on public.%1$s for delete using (auth.uid() = user_id)', t);
  end loop;
end $$;

-- Read policies: cities & restaurants public (leaderboard), dishes private.
drop policy if exists favorite_cities_select on public.favorite_cities;
create policy favorite_cities_select on public.favorite_cities for select using (true);
drop policy if exists favorite_restaurants_select on public.favorite_restaurants;
create policy favorite_restaurants_select on public.favorite_restaurants for select using (true);
drop policy if exists favorite_dishes_select on public.favorite_dishes;
create policy favorite_dishes_select on public.favorite_dishes for select using (auth.uid() = user_id);

-- ----- Storage bucket for recipe images ------------------------------------
insert into storage.buckets (id, name, public)
values ('recipe-images', 'recipe-images', true)
on conflict (id) do nothing;

drop policy if exists recipe_images_read on storage.objects;
create policy recipe_images_read on storage.objects for select
  using (bucket_id = 'recipe-images');

drop policy if exists recipe_images_write on storage.objects;
create policy recipe_images_write on storage.objects for insert to authenticated
  with check (bucket_id = 'recipe-images');

drop policy if exists recipe_images_update on storage.objects;
create policy recipe_images_update on storage.objects for update to authenticated
  using (bucket_id = 'recipe-images');


-- ####################################################################
-- MIGRATION: 20260831000200_skills_library.sql
-- ####################################################################

-- ============================================================================
-- Skills Library — Supabase schema
-- Run this in the Supabase SQL editor (or via `supabase db push`).
-- Provides: a single `skills` table, Row Level Security (per-user isolation),
-- and an updated_at trigger. Single-owner private vault: each signed-in user
-- only ever sees and edits their own rows.
-- ============================================================================

-- ----- Table ---------------------------------------------------------------
create table if not exists public.skills (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  title      text not null,
  overview   text not null default '',
  body       text not null default '',
  -- Sync metadata. `source` = 'manual' | 'claude-code'; `slug` is a stable key
  -- for synced skills (folder name or "plugin:name"), null for hand-added ones;
  -- `origin` is a human label like "Personal", "superpowers", "vercel".
  source     text not null default 'manual',
  slug       text,
  origin     text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- If upgrading an existing database, add the sync columns:
do $$ begin
  alter table public.skills add column if not exists source text not null default 'manual';
  alter table public.skills add column if not exists slug text;
  alter table public.skills add column if not exists origin text;
exception when others then null; end $$;

create index if not exists skills_user_id_idx on public.skills (user_id);
create index if not exists skills_created_at_idx on public.skills (created_at desc);

-- Upsert target for sync: one row per (user, slug). Manual skills have a null
-- slug; nulls are distinct in Postgres, so many hand-added rows can coexist.
create unique index if not exists skills_user_slug_key on public.skills (user_id, slug);

-- ----- updated_at trigger --------------------------------------------------
create or replace function public.skills_touch_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists skills_set_updated_at on public.skills;
create trigger skills_set_updated_at
  before update on public.skills
  for each row execute function public.skills_touch_updated_at();

-- ----- Row Level Security --------------------------------------------------
alter table public.skills enable row level security;

drop policy if exists "skills_select_own" on public.skills;
create policy "skills_select_own" on public.skills
  for select using (auth.uid() = user_id);

drop policy if exists "skills_insert_own" on public.skills;
create policy "skills_insert_own" on public.skills
  for insert with check (auth.uid() = user_id);

drop policy if exists "skills_update_own" on public.skills;
create policy "skills_update_own" on public.skills
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "skills_delete_own" on public.skills;
create policy "skills_delete_own" on public.skills
  for delete using (auth.uid() = user_id);


-- ####################################################################
-- MIGRATION: 20260905000000_app_state.sql
-- ####################################################################

-- ============================================================================
-- Shared per-user app state — the cross-device sync table.
--
-- Most apps in this hub keep their whole state as one JSON blob under a single
-- localStorage key (see src/lib/*/store.ts). That works on one machine and
-- fails the moment the same person opens the site on a phone: the two devices
-- keep separate, silently diverging copies.
--
-- Rather than give each app its own bespoke tables, this is one narrow table
-- holding the same blob each app already serializes, keyed by (user, app key).
-- The app's own shape stays its business; this only moves the bytes.
--
-- Last-write-wins on updated_at. That is the honest guarantee for a
-- single-person, few-devices workload: it cannot merge two concurrent edits,
-- and is not meant to. Anything needing real multi-party concurrency (the
-- Recall Lists board, STD Safe grants) gets its own modelled tables instead.
-- ============================================================================

create table if not exists public.app_state (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  key        text        not null,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

create index if not exists app_state_user_idx on public.app_state (user_id);

-- ----- Row level security --------------------------------------------------
-- A row is readable and writable only by the user it belongs to. `with check`
-- matters as much as `using` here: without it a signed-in user could write a
-- row carrying someone else's user_id.
alter table public.app_state enable row level security;

drop policy if exists app_state_all on public.app_state;
create policy app_state_all on public.app_state for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ----- updated_at trigger --------------------------------------------------
-- Set server-side so the conflict resolution cannot be skewed by a device
-- whose clock is wrong.
create or replace function public.touch_app_state_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists app_state_touch on public.app_state;
create trigger app_state_touch
  before update on public.app_state
  for each row execute function public.touch_app_state_updated_at();


-- ####################################################################
-- MIGRATION: 20260905000100_voice_clips_bucket.sql
-- ####################################################################

-- ============================================================================
-- Voice Studio — storage for recorded and generated audio.
--
-- Voice Studio kept its cloned-voice reference clips and its generated history
-- as base64 data: URLs inside one localStorage blob. That cannot follow the
-- user to another device the way the other apps now do: a 10-30 second clip is
-- far too big to sit in an app_state jsonb row, and a handful of them would
-- blow past sensible row limits and make every sync slow.
--
-- So the bytes live here and only the path travels in the row.
--
-- Unlike the older project-files bucket, ownership is encoded in the object
-- path — every object must sit under a folder named for the owner's user id —
-- and the policies below enforce that. Without it, "authenticated" would mean
-- any signed-in user could read every other user's voice recordings.
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('voice-clips', 'voice-clips', false)
on conflict (id) do nothing;

-- storage.foldername(name) splits the object path; [1] is the first segment,
-- which callers must set to the uploader's auth.uid().
drop policy if exists voice_clips_select on storage.objects;
create policy voice_clips_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'voice-clips'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists voice_clips_insert on storage.objects;
create policy voice_clips_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'voice-clips'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists voice_clips_update on storage.objects;
create policy voice_clips_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'voice-clips'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'voice-clips'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists voice_clips_delete on storage.objects;
create policy voice_clips_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'voice-clips'
    and (storage.foldername(name))[1] = auth.uid()::text
  );


-- ####################################################################
-- MIGRATION: 20260905000200_server_docs.sql
-- ####################################################################

-- ============================================================================
-- Server-owned JSON documents.
--
-- Two apps here are not per-user stores and cannot use app_state: STD Safe and
-- the Recall Lists board. Both are shared, multi-party, and keep their own
-- account systems — STD Safe's whole point is that a second person asks you for
-- a result and you approve it — so their state is one document owned by the
-- server, not a row owned by a viewer.
--
-- Both wrote that document to a JSON file next to the project. On Vercel the
-- filesystem is read-only and per-instance, so those writes either fail or
-- vanish at the next deploy. This table is where the document goes instead.
--
-- SECURITY: row level security is enabled and NO policy is created. That is
-- deliberate, not an oversight. Postgres denies every access to a table with
-- RLS on and no matching policy, so `anon` and `authenticated` — which is to
-- say anything holding the publishable key, including all browser code — can
-- neither read nor write these rows. Only the service role, which bypasses RLS
-- and is used exclusively in server routes, can reach them.
--
-- That matters more here than anywhere else in this schema: one of these
-- documents holds real health records, and every rule about who may see which
-- result is enforced in the route layer above. A client-readable copy would
-- route around all of it.
-- ============================================================================

create table if not exists public.server_docs (
  name       text        primary key,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Enabled with no policy: deny-all to every client-facing role. See above.
alter table public.server_docs enable row level security;

-- Should a policy ever have been added by hand, remove it — the deny-all
-- posture is the point, and this migration is the place that asserts it.
drop policy if exists server_docs_all on public.server_docs;

create or replace function public.touch_server_docs_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists server_docs_touch on public.server_docs;
create trigger server_docs_touch
  before update on public.server_docs
  for each row execute function public.touch_server_docs_updated_at();


-- ####################################################################
-- MIGRATION: 20260905000300_std_safe_reports_bucket.sql
-- ####################################################################

-- ============================================================================
-- STD Safe — storage for uploaded lab reports.
--
-- These are the most sensitive bytes in the hub: a real lab report carries a
-- full legal name, a date of birth and a medical record number next to the
-- results. They were written to std-safe-reports/<user>/ on local disk, which
-- on Vercel means the upload is accepted and then silently lost.
--
-- SECURITY: like server_docs, RLS is on and NO policy is created, so every
-- client-facing role is denied outright. This is stricter than the voice-clips
-- bucket on purpose, and the reason is that STD Safe does not use Supabase auth
-- at all — it has its own accounts, handles and share codes, so auth.uid() says
-- nothing about who owns a report and cannot be used to fence one off.
--
-- Ownership is therefore enforced where it is actually known: in the routes,
-- which re-derive the owner from the session rather than trusting the URL, and
-- never include a report in a shared view. Only the service role reaches these
-- objects, and only through that code.
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('std-safe-reports', 'std-safe-reports', false)
on conflict (id) do nothing;

-- No policy is created for this bucket. Any policy that previously existed is
-- removed: deny-all to anon and authenticated is the intended posture, and
-- this migration is the place that asserts it.
drop policy if exists std_safe_reports_rw on storage.objects;
drop policy if exists std_safe_reports_select on storage.objects;
drop policy if exists std_safe_reports_insert on storage.objects;
drop policy if exists std_safe_reports_update on storage.objects;
drop policy if exists std_safe_reports_delete on storage.objects;


-- ####################################################################
-- MIGRATION: 20260906000000_tighten_cross_user_access.sql
-- ####################################################################

-- ============================================================================
-- Close three ways one signed-in user could reach another's data.
--
-- Everything here is a policy or helper change. No table is altered, no row is
-- touched, and no object is moved, so it is safe to run against live data and
-- safe to run twice.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. project-files: ownership was never checked.
--
-- The old policy was `using (bucket_id = 'project-files')` for role
-- `authenticated` — every signed-in user could read, overwrite and delete
-- every other user's uploaded project files. Its own comment said to tighten
-- it "if you need per-user object isolation".
--
-- The obvious fix is the voice-clips pattern: put the owner's id in the object
-- path. That is not used here, because the paths already written do not carry
-- one (`<versionId>/<file>` and `knowledge/<projectId>/<file>`), and adopting
-- it would orphan every file uploaded so far.
--
-- Instead ownership is derived from the path by joining back to the row that
-- owns it — versions and projects already know who they belong to, and
-- owns_version() already encodes that. Existing objects keep working, and the
-- client needs no change.
-- ----------------------------------------------------------------------------

create or replace function public.owns_project_file(objname text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  parts     text[] := storage.foldername(objname);
  candidate text;
  uuid_re   constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  -- A bare filename at the bucket root belongs to no project, so nobody owns
  -- it and nobody may touch it.
  if parts is null or array_length(parts, 1) is null then
    return false;
  end if;

  -- knowledge/<projectId>/<file>
  if parts[1] = 'knowledge' then
    if array_length(parts, 1) < 2 then
      return false;
    end if;
    candidate := parts[2];
    -- Guard the cast: a malformed segment must return false, not raise, or the
    -- error surfaces as a broken request instead of a denied one.
    if candidate !~ uuid_re then
      return false;
    end if;
    return exists (
      select 1 from public.projects p
      where p.id = candidate::uuid and p.user_id = auth.uid()
    );
  end if;

  -- <versionId>/<file>
  candidate := parts[1];
  if candidate !~ uuid_re then
    return false;
  end if;
  return public.owns_version(candidate::uuid);
end;
$$;

drop policy if exists project_files_rw on storage.objects;
create policy project_files_rw on storage.objects
  for all to authenticated
  using (bucket_id = 'project-files' and public.owns_project_file(name))
  with check (bucket_id = 'project-files' and public.owns_project_file(name));


-- ----------------------------------------------------------------------------
-- 2. Cookbook share links granted access to everyone.
--
-- can_view_cookbook() ended with `or s.share_link_token is not null`. The token
-- was never compared to anything — its mere EXISTENCE satisfied the clause. So
-- the moment a cookbook had a share link created, every authenticated user
-- could read it and all its recipes, link or no link.
--
-- The clause is dropped. Share links keep working through redeem_cookbook_share
-- below, which is the right shape for this: a secret in a URL cannot be checked
-- by a row policy, but it can be checked as a function argument.
-- ----------------------------------------------------------------------------

create or replace function public.can_view_cookbook(_cookbook_id uuid, _user_id uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from public.cookbooks c
    where c.id = _cookbook_id and (c.owner_id = _user_id or c.privacy = 'public')
  ) or exists (
    select 1 from public.cookbook_shares s
    where s.cookbook_id = _cookbook_id
      and (s.shared_with_user_id = _user_id
           or s.shared_with_email = (select email from auth.users where id = _user_id))
  );
$$;

-- The same phantom-token clause let any user read every share row, which
-- carries shared_with_email — other people's email addresses.
drop policy if exists shares_select on public.cookbook_shares;
create policy shares_select on public.cookbook_shares for select
  using (
    shared_by = auth.uid()
    or shared_with_user_id = auth.uid()
    or shared_with_email = (auth.jwt() ->> 'email')
  );

-- `or shared_with_user_id is null` let ANY user rewrite a share that had not
-- been claimed yet — including pointing it at themselves to take access to a
-- private cookbook they were never sent. Claiming now goes through
-- redeem_cookbook_share(), which requires holding the token.
drop policy if exists shares_update on public.cookbook_shares;
create policy shares_update on public.cookbook_shares for update
  using (shared_by = auth.uid())
  with check (shared_by = auth.uid());

-- Redeem a share link: bind the caller to the share identified by the token.
-- Returns the cookbook id when the caller now holds the share, else null.
-- Security definer so it can update a row the caller cannot otherwise see —
-- the token IS the authorisation, and only someone holding it can get here.
create or replace function public.redeem_cookbook_share(_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _cookbook uuid;
begin
  if auth.uid() is null or _token is null or _token = '' then
    return null;
  end if;

  -- First one through the link claims it. This preserves the behaviour the app
  -- already had; a link is single-use, not a standing invitation.
  update public.cookbook_shares
     set shared_with_user_id = auth.uid()
   where share_link_token = _token
     and shared_with_user_id is null
     and (expires_at is null or expires_at > now())
  returning cookbook_id into _cookbook;

  if _cookbook is not null then
    return _cookbook;
  end if;

  -- Already claimed. Only the person who claimed it gets the cookbook back;
  -- anyone else holding the same URL gets null, exactly as if it were wrong.
  select cookbook_id into _cookbook
    from public.cookbook_shares
   where share_link_token = _token
     and shared_with_user_id = auth.uid()
     and (expires_at is null or expires_at > now());

  return _cookbook;
end;
$$;

revoke all on function public.redeem_cookbook_share(text) from public, anon;
grant execute on function public.redeem_cookbook_share(text) to authenticated;

-- The share COUNT shown on a cookbook card was computed by selecting every
-- share row, which the fixed policy above no longer allows. The count itself
-- is harmless — it is the rows that were not — so it comes from a function
-- that returns totals and no personal data.
create or replace function public.cookbook_share_counts()
returns table (cookbook_id uuid, share_count bigint)
language sql
security definer
set search_path = public
stable
as $$
  select s.cookbook_id, count(*)::bigint
  from public.cookbook_shares s
  group by s.cookbook_id;
$$;

revoke all on function public.cookbook_share_counts() from public, anon;
grant execute on function public.cookbook_share_counts() to authenticated;


-- ####################################################################
-- MIGRATION: 20260912000000_dashboard_inbox_bucket.sql
-- ####################################################################

-- Dashboard iPhone photo inbox.
--
-- An iOS Shortcut POSTs photos to /api/dashboard/inbox/push, and the route
-- stores each one here through src/lib/server/blobStore.ts until a browser
-- claims it — at which point it is deleted. The inbox is a transit buffer, not
-- a library; unclaimed photos are swept after 7 days.
--
-- Without this bucket every push on a deployed host fails with "storage
-- unavailable". blobStore uses Supabase Storage whenever SUPABASE_SERVICE_ROLE_KEY
-- is set, and nothing else creates the bucket. Local development never noticed,
-- because the preview server blanks the Supabase URL and falls back to the
-- filesystem.
--
-- Private, and deliberately given NO storage policy — the same arrangement as
-- std-safe-reports. Only the server, holding the service-role key, reads or
-- writes it; the anon and authenticated roles are denied outright. Whose photos
-- are whose is enforced in the route layer, by the per-user device token.
--
-- The inbox's manifest (hashed tokens, pending entries, seen identifiers) lives
-- in public.server_docs, which already exists.
--
-- Safe to run twice.

insert into storage.buckets (id, name, public)
values ('dashboard-inbox', 'dashboard-inbox', false)
on conflict (id) do nothing;

-- No policy is created for this bucket, and any that exists is removed:
-- deny-all to anon and authenticated is the intended posture, and this
-- migration is the place that asserts it — as std-safe-reports does.
drop policy if exists dashboard_inbox_rw on storage.objects;
drop policy if exists dashboard_inbox_select on storage.objects;
drop policy if exists dashboard_inbox_insert on storage.objects;
drop policy if exists dashboard_inbox_update on storage.objects;
drop policy if exists dashboard_inbox_delete on storage.objects;


-- ####################################################################
-- MIGRATION: 20260913000000_cookbooks_select_sees_new_row.sql
-- ####################################################################

-- ============================================================================
-- Creating a cookbook failed with "new row violates row-level security policy
-- for table cookbooks".
--
-- cookbooks_select called can_view_cookbook(id, ...), a STABLE function that
-- looks the cookbook up again by id. Inside INSERT ... RETURNING that lookup
-- runs on the statement's snapshot, which does not contain the row being
-- inserted, so the returned row failed the SELECT check and the whole insert
-- was reported as an RLS violation.
--
-- The owner and public checks now read the row's own columns, which are always
-- visible. Share-based access still goes through can_view_cookbook(). Who can
-- see what is unchanged. Safe to run twice.
-- ============================================================================

drop policy if exists cookbooks_select on public.cookbooks;
create policy cookbooks_select on public.cookbooks for select
  using (
    owner_id = auth.uid()
    or privacy = 'public'
    or public.can_view_cookbook(id, auth.uid())
  );


-- ####################################################################
-- MIGRATION: 20260913120000_dance_studio_bucket.sql
-- ####################################################################

-- Dance Studio media: reference dance clips, character images, posters and
-- generated videos, under per-user folders (<user id>/clips/…).
--
-- The server also creates this bucket on first use (blobStore.ensureBucket),
-- so nothing breaks before this runs; the migration is the record of intent.
--
-- Private with NO storage policy — the same posture as std-safe-reports and
-- dashboard-inbox. Only the server, holding the service-role key, reads or
-- writes it. The browser uploads through one-time signed upload links and
-- views through short signed read links; the video model downloads through
-- signed links too. Whose files are whose is enforced in the route layer by
-- the user-id key prefix.
--
-- Safe to run twice.

insert into storage.buckets (id, name, public)
values ('dance-studio', 'dance-studio', false)
on conflict (id) do nothing;


-- ####################################################################
-- MIGRATION: 20260919000000_fno_social.sql
-- ####################################################################

-- ============================================================================
-- Friends Night Out v2 — shared city catalogues + social layer.
--
-- Public sign-up: every table here is RLS-on. Catalogue tables (areas, places,
-- events) are world-readable and written ONLY by the server with the service
-- role. User tables are written only by their owner, through their own session.
-- Leaderboard and rating aggregates are exposed through a security-definer
-- view/function so individual ratings stay private.
-- Additive and idempotent: safe to run twice.
-- ============================================================================

create table if not exists public.fno_areas (
  id              uuid primary key default gen_random_uuid(),
  label           text not null,
  lat             double precision not null,
  lon             double precision not null,
  built_radius_mi numeric not null check (built_radius_mi between 1 and 50),
  status          text not null default 'building' check (status in ('building','ready','failed')),
  last_built_at   timestamptz,
  last_active_at  timestamptz not null default now(),
  created_at      timestamptz not null default now()
);

create table if not exists public.fno_profiles (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid unique references auth.users (id) on delete cascade,
  handle        text not null unique check (handle ~ '^[a-z0-9_]{3,24}$'),
  display_name  text not null check (char_length(display_name) between 1 and 60),
  home_area_id  uuid references public.fno_areas (id) on delete set null,
  radius_mi     numeric not null default 15 check (radius_mi between 5 and 50),
  is_public     boolean not null default true,
  is_ai_guide   boolean not null default false,
  created_at    timestamptz not null default now(),
  constraint fno_profiles_kind check (
    (is_ai_guide and user_id is null) or (not is_ai_guide and user_id is not null)
  )
);

create table if not exists public.fno_places (
  id                 uuid primary key default gen_random_uuid(),
  area_id            uuid not null references public.fno_areas (id) on delete cascade,
  name               text not null,
  address            text,
  lat                double precision not null,
  lon                double precision not null,
  section            text not null check (section in ('parks','fun','gems','kids','food')),
  ai_stars           smallint check (ai_stars between 1 and 5),
  ai_reason          text,
  stars_estimated    boolean not null default false,
  hook               text,
  price_tier         text check (price_tier in ('free','$','$$','$$$')),
  photo_url          text,
  sources            jsonb not null default '[]'::jsonb,
  osm_id             text,
  original_finder_id uuid references public.fno_profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  unique (area_id, osm_id)
);
create index if not exists fno_places_area_idx on public.fno_places (area_id);

create table if not exists public.fno_events (
  id          uuid primary key default gen_random_uuid(),
  area_id     uuid not null references public.fno_areas (id) on delete cascade,
  title       text not null,
  description text,
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  frequency   text not null default 'once' check (frequency in ('once','weekly','monthly','yearly','other')),
  event_type  text,
  venue_name  text,
  address     text,
  lat         double precision,
  lon         double precision,
  url         text,
  price_tier  text check (price_tier in ('free','$','$$','$$$')),
  sources     jsonb not null default '[]'::jsonb,
  dedupe_key  text not null,
  created_at  timestamptz not null default now(),
  unique (area_id, dedupe_key)
);
create index if not exists fno_events_area_starts_idx on public.fno_events (area_id, starts_at);

create table if not exists public.fno_list_items (
  profile_id     uuid not null references public.fno_profiles (id) on delete cascade,
  place_id       uuid not null references public.fno_places (id) on delete cascade,
  copied_from_id uuid references public.fno_profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  primary key (profile_id, place_id),
  constraint fno_list_items_no_self_copy check (copied_from_id is distinct from profile_id)
);
create index if not exists fno_list_items_from_idx on public.fno_list_items (copied_from_id);
create index if not exists fno_list_items_place_idx on public.fno_list_items (place_id);

create table if not exists public.fno_notes (
  profile_id uuid not null references public.fno_profiles (id) on delete cascade,
  place_id   uuid not null references public.fno_places (id) on delete cascade,
  body       text not null check (char_length(body) <= 2000),
  is_public  boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (profile_id, place_id)
);

create table if not exists public.fno_ratings (
  profile_id uuid not null references public.fno_profiles (id) on delete cascade,
  place_id   uuid not null references public.fno_places (id) on delete cascade,
  stars      smallint not null check (stars between 1 and 5),
  updated_at timestamptz not null default now(),
  primary key (profile_id, place_id)
);

create table if not exists public.fno_follows (
  follower_id uuid not null references public.fno_profiles (id) on delete cascade,
  followee_id uuid not null references public.fno_profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower_id, followee_id),
  constraint fno_follows_not_self check (follower_id <> followee_id)
);
create index if not exists fno_follows_followee_idx on public.fno_follows (followee_id);

create table if not exists public.fno_saved_events (
  profile_id uuid not null references public.fno_profiles (id) on delete cascade,
  event_id   uuid not null references public.fno_events (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, event_id)
);

-- ----- helper: the caller's profile id ------------------------------------
create or replace function public.fno_my_profile_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.fno_profiles where user_id = auth.uid()
$$;
revoke all on function public.fno_my_profile_id() from public;
grant execute on function public.fno_my_profile_id() to anon, authenticated;

-- ----- a copy must come from a list that actually has the place -----------
create or replace function public.fno_list_items_check_source()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.copied_from_id is not null and not exists (
    select 1 from public.fno_list_items
    where profile_id = new.copied_from_id and place_id = new.place_id
  ) then
    raise exception 'copied_from profile does not have this place' using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists fno_list_items_check_source on public.fno_list_items;
create trigger fno_list_items_check_source
  before insert on public.fno_list_items
  for each row execute function public.fno_list_items_check_source();

-- ----- RLS -----------------------------------------------------------------
alter table public.fno_areas        enable row level security;
alter table public.fno_profiles     enable row level security;
alter table public.fno_places       enable row level security;
alter table public.fno_events       enable row level security;
alter table public.fno_list_items   enable row level security;
alter table public.fno_notes        enable row level security;
alter table public.fno_ratings      enable row level security;
alter table public.fno_follows      enable row level security;
alter table public.fno_saved_events enable row level security;

-- Catalogue: world-readable; no write policy = service role only.
drop policy if exists fno_areas_read on public.fno_areas;
create policy fno_areas_read on public.fno_areas for select using (true);
drop policy if exists fno_places_read on public.fno_places;
create policy fno_places_read on public.fno_places for select using (true);
drop policy if exists fno_events_read on public.fno_events;
create policy fno_events_read on public.fno_events for select using (true);

-- Profiles: public ones readable by all; your own always. Users can never
-- create or become an AI guide.
drop policy if exists fno_profiles_read on public.fno_profiles;
create policy fno_profiles_read on public.fno_profiles for select
  using (is_public or user_id = auth.uid());
drop policy if exists fno_profiles_insert on public.fno_profiles;
create policy fno_profiles_insert on public.fno_profiles for insert
  with check (user_id = auth.uid() and not is_ai_guide);
drop policy if exists fno_profiles_update on public.fno_profiles;
create policy fno_profiles_update on public.fno_profiles for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and not is_ai_guide);
drop policy if exists fno_profiles_delete on public.fno_profiles;
create policy fno_profiles_delete on public.fno_profiles for delete
  using (user_id = auth.uid());

-- List items: readable if yours or the owner's profile is public.
drop policy if exists fno_list_items_read on public.fno_list_items;
create policy fno_list_items_read on public.fno_list_items for select using (
  profile_id = public.fno_my_profile_id()
  or exists (select 1 from public.fno_profiles p where p.id = profile_id and p.is_public)
);
drop policy if exists fno_list_items_insert on public.fno_list_items;
create policy fno_list_items_insert on public.fno_list_items for insert
  with check (profile_id = public.fno_my_profile_id());
drop policy if exists fno_list_items_delete on public.fno_list_items;
create policy fno_list_items_delete on public.fno_list_items for delete
  using (profile_id = public.fno_my_profile_id());

-- Notes: public notes readable by all (only on public profiles); private only yours.
drop policy if exists fno_notes_read on public.fno_notes;
create policy fno_notes_read on public.fno_notes for select using (
  profile_id = public.fno_my_profile_id()
  or (is_public and exists (select 1 from public.fno_profiles p where p.id = profile_id and p.is_public))
);
drop policy if exists fno_notes_write on public.fno_notes;
create policy fno_notes_write on public.fno_notes for all
  using (profile_id = public.fno_my_profile_id())
  with check (profile_id = public.fno_my_profile_id());

-- Ratings: only your own rows; aggregates via fno_place_stats.
drop policy if exists fno_ratings_own on public.fno_ratings;
create policy fno_ratings_own on public.fno_ratings for all
  using (profile_id = public.fno_my_profile_id())
  with check (profile_id = public.fno_my_profile_id());

-- Follows: the graph is public; you can only follow/unfollow as yourself.
drop policy if exists fno_follows_read on public.fno_follows;
create policy fno_follows_read on public.fno_follows for select using (true);
drop policy if exists fno_follows_insert on public.fno_follows;
create policy fno_follows_insert on public.fno_follows for insert
  with check (follower_id = public.fno_my_profile_id());
drop policy if exists fno_follows_delete on public.fno_follows;
create policy fno_follows_delete on public.fno_follows for delete
  using (follower_id = public.fno_my_profile_id());

-- Saved events: yours only.
drop policy if exists fno_saved_events_own on public.fno_saved_events;
create policy fno_saved_events_own on public.fno_saved_events for all
  using (profile_id = public.fno_my_profile_id())
  with check (profile_id = public.fno_my_profile_id());

-- ----- aggregates ----------------------------------------------------------
-- Runs as the view owner, so it can count private rows; it exposes only counts.
create or replace view public.fno_place_stats as
select
  p.id                       as place_id,
  coalesce(r.n, 0)::int      as rating_count,
  coalesce(r.s, 0)::int      as rating_sum,
  coalesce(l.n, 0)::int      as list_count
from public.fno_places p
left join (select place_id, count(*) n, sum(stars) s from public.fno_ratings group by place_id) r
  on r.place_id = p.id
left join (select place_id, count(*) n from public.fno_list_items group by place_id) l
  on l.place_id = p.id;
grant select on public.fno_place_stats to anon, authenticated;

-- Leaderboard (spec §3): +1 per copy from your list, +0.5 per add of a place
-- you originally found (by anyone but you), +3 per follower. Only actions by
-- verified-email accounts count. p_since = null → all time.
create or replace function public.fno_leaderboard(
  p_area uuid, p_since timestamptz default null, p_limit int default 50
)
returns table (
  profile_id uuid, handle text, display_name text, is_ai_guide boolean,
  copies bigint, finder_adds bigint, followers bigint, score numeric
)
language sql stable security definer set search_path = public as $$
  with verified as (
    select pr.id from public.fno_profiles pr
    join auth.users u on u.id = pr.user_id
    where u.email_confirmed_at is not null
  ),
  c as (
    select li.copied_from_id as pid, count(*) as n
    from public.fno_list_items li join verified v on v.id = li.profile_id
    where li.copied_from_id is not null and (p_since is null or li.created_at >= p_since)
    group by 1
  ),
  f as (
    select pl.original_finder_id as pid, count(*) as n
    from public.fno_list_items li
    join verified v on v.id = li.profile_id
    join public.fno_places pl on pl.id = li.place_id
    where pl.original_finder_id is not null
      and li.profile_id <> pl.original_finder_id
      and (p_since is null or li.created_at >= p_since)
    group by 1
  ),
  fo as (
    select fw.followee_id as pid, count(*) as n
    from public.fno_follows fw join verified v on v.id = fw.follower_id
    where (p_since is null or fw.created_at >= p_since)
    group by 1
  )
  select pr.id, pr.handle, pr.display_name, pr.is_ai_guide,
         coalesce(c.n, 0), coalesce(f.n, 0), coalesce(fo.n, 0),
         coalesce(c.n, 0) + 0.5 * coalesce(f.n, 0) + 3 * coalesce(fo.n, 0)
  from public.fno_profiles pr
  left join c  on c.pid  = pr.id
  left join f  on f.pid  = pr.id
  left join fo on fo.pid = pr.id
  where pr.home_area_id = p_area and pr.is_public
  order by 8 desc, pr.created_at asc
  limit least(greatest(p_limit, 1), 100)
$$;
revoke all on function public.fno_leaderboard(uuid, timestamptz, int) from public;
grant execute on function public.fno_leaderboard(uuid, timestamptz, int) to anon, authenticated;


-- ####################################################################
-- MIGRATION: 20260919120000_jarvis_memory.sql
-- ####################################################################

-- ============================================================================
-- Jarvis — semantic memory.
--
-- One row per remembered thing, carrying BOTH a meaning vector (pgvector) and
-- a text-search vector, so a question can be answered by meaning and by exact
-- words. jarvis_search returns the two ranks separately; the app fuses them
-- (reciprocal rank fusion, src/lib/jarvis/rank.ts) so the same ranking rule
-- also runs in the on-device fallback and is unit tested without a database.
--
-- Rows belong to one person and RLS is owner-only: Jarvis's memory holds the
-- owner's private life, so there is no world-readable path, not even for
-- aggregates.
--
-- This file is the exact SQL that ran successfully on 2026-09-19 against
-- project kiiwaiwrfslqankcsnkf, in three parts. Two things that are NOT here,
-- because an earlier draft carrying them was rejected by the SQL editor:
--   * a schema-qualified `extensions.vector(1536)` type — the unqualified name
--     resolves, the qualified one depends on where the extension landed;
--   * an ivfflat index. It is an optimisation for tens of thousands of rows,
--     and an exact scan is both correct and fast below that. Add it later:
--       create index jarvis_memories_embedding_idx on public.jarvis_memories
--         using ivfflat (embedding vector_cosine_ops) with (lists = 100);
--
-- Additive and idempotent: safe to run twice.
-- ============================================================================

-- 1 of 3 ---------------------------------------------------------------------
create extension if not exists vector;

-- 2 of 3 ---------------------------------------------------------------------
create table if not exists public.jarvis_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Which Four-Cs profile this belongs to, so onboarding someone else does not
  -- pour their memories into the owner's ball.
  profile_id text not null default 'owner',
  source text not null,
  title text not null,
  content text not null,
  origin text not null default 'you',
  tags text[] not null default '{}',
  meta jsonb not null default '{}'::jsonb,
  -- A stable key for re-syncable sources (a file path, a message id), so the
  -- master-folder sync upserts instead of duplicating every note.
  external_id text,
  embedding vector(1536),
  captured_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  tsv tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(content, '')), 'B')
  ) stored
);

create unique index if not exists jarvis_memories_external_idx
  on public.jarvis_memories (user_id, source, external_id) where external_id is not null;
create index if not exists jarvis_memories_user_idx
  on public.jarvis_memories (user_id, captured_at desc);
create index if not exists jarvis_memories_tsv_idx
  on public.jarvis_memories using gin (tsv);

alter table public.jarvis_memories enable row level security;
drop policy if exists "jarvis owner all" on public.jarvis_memories;
create policy "jarvis owner all" on public.jarvis_memories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 3 of 3 ---------------------------------------------------------------------
create or replace function public.jarvis_search(
  p_user uuid, p_profile text, p_embedding vector(1536),
  p_query text, p_k int default 10, p_sources text[] default null
)
returns table (
  id uuid, source text, title text, content text, origin text,
  captured_at timestamptz, vector_rank int, word_rank int
)
language sql stable security invoker as $$
  with scope as (
    select m.* from public.jarvis_memories m
    where m.user_id = p_user and m.profile_id = p_profile
      and (p_sources is null or m.source = any (p_sources))
  ),
  by_vector as (
    select s.id, row_number() over (order by s.embedding <=> p_embedding) as rk
    from scope s where p_embedding is not null and s.embedding is not null limit p_k
  ),
  by_words as (
    select s.id, row_number() over (
      order by ts_rank_cd(s.tsv, websearch_to_tsquery('english', p_query)) desc) as rk
    from scope s
    where p_query <> '' and s.tsv @@ websearch_to_tsquery('english', p_query) limit p_k
  )
  select s.id, s.source, s.title, s.content, s.origin, s.captured_at,
         coalesce(v.rk, 0)::int, coalesce(w.rk, 0)::int
  from scope s
  left join by_vector v on v.id = s.id
  left join by_words w on w.id = s.id
  where v.id is not null or w.id is not null;
$$;


-- ####################################################################
-- MIGRATION: 20260922000000_cook_connect.sql
-- ####################################################################

-- Cook Connect — the merged cooking + games social app.
--
-- Everything lives in its own `cook` schema. The hub already owns `public`
-- (Cookbook Genie's tables are there) and Pod Play Connect owns `pod`, so this
-- app can be installed, used and removed without either of those noticing.
--
-- After running this, add "cook" to Settings → Data API → Exposed schemas,
-- or PostgREST answers every request with PGRST106.

create schema if not exists cook;
grant usage on schema cook to anon, authenticated;

-- ── People ────────────────────────────────────────────────────────

create table if not exists cook.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  handle       text not null unique check (handle ~ '^[a-z0-9_]{2,24}$'),
  display_name text not null default 'Member',
  avatar_url   text,
  bio          text,
  city         text,
  created_at   timestamptz not null default now()
);

create table if not exists cook.follows (
  id           uuid primary key default gen_random_uuid(),
  follower_id  uuid not null references cook.profiles(id) on delete cascade,
  following_id uuid not null references cook.profiles(id) on delete cascade,
  created_at   timestamptz not null default now(),
  unique (follower_id, following_id),
  check (follower_id <> following_id)
);

create index if not exists follows_following_idx on cook.follows(following_id);

-- ── Cookbooks ─────────────────────────────────────────────────────

create table if not exists cook.cookbooks (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references cook.profiles(id) on delete cascade,
  title       text not null,
  description text,
  cover_url   text,
  privacy     text not null default 'public' check (privacy in ('public','private')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists cookbooks_owner_idx on cook.cookbooks(owner_id);

create table if not exists cook.recipes (
  id           uuid primary key default gen_random_uuid(),
  cookbook_id  uuid not null references cook.cookbooks(id) on delete cascade,
  author_id    uuid not null references cook.profiles(id) on delete cascade,
  title        text not null,
  description  text,
  ingredients  jsonb not null default '[]'::jsonb,
  instructions jsonb not null default '[]'::jsonb,
  tags         text[] not null default '{}',
  image_url    text,
  prep_time    integer,
  cook_time    integer,
  servings     integer not null default 4,
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists recipes_cookbook_idx on cook.recipes(cookbook_id, position);

-- Saving a cookbook is the currency of the cookbook leaderboard.
create table if not exists cook.cookbook_saves (
  id          uuid primary key default gen_random_uuid(),
  cookbook_id uuid not null references cook.cookbooks(id) on delete cascade,
  user_id     uuid not null references cook.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (cookbook_id, user_id)
);

create index if not exists saves_cookbook_idx on cook.cookbook_saves(cookbook_id);

-- ── Games ─────────────────────────────────────────────────────────

create table if not exists cook.matches (
  id           uuid primary key default gen_random_uuid(),
  game         text not null check (game in ('spades','chess')),
  status       text not null default 'pending'
               check (status in ('pending','live','done','abandoned')),
  created_by   uuid not null references cook.profiles(id) on delete cascade,
  winner_id    uuid references cook.profiles(id) on delete set null,
  winning_team integer,
  is_public    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  finished_at  timestamptz
);

create index if not exists matches_status_idx on cook.matches(status, created_at desc);

-- A seat. `user_id` is text rather than a uuid reference because a computer
-- seat is stored as 'bot:<seat>' and has no profile behind it.
create table if not exists cook.match_players (
  id       uuid primary key default gen_random_uuid(),
  match_id uuid not null references cook.matches(id) on delete cascade,
  user_id  text not null,
  seat     integer not null,
  team     integer,
  is_bot   boolean not null default false,
  result   text check (result in ('win','loss','draw')),
  unique (match_id, seat),
  unique (match_id, user_id)
);

create index if not exists match_players_user_idx on cook.match_players(user_id);

create table if not exists cook.spades_games (
  id           uuid primary key default gen_random_uuid(),
  match_id     uuid not null unique references cook.matches(id) on delete cascade,
  state        jsonb not null default '{}'::jsonb,
  team1_score  integer not null default 0,
  team2_score  integer not null default 0,
  team1_bags   integer not null default 0,
  team2_bags   integer not null default 0,
  current_round integer not null default 1,
  updated_at   timestamptz not null default now()
);

create table if not exists cook.chess_games (
  id         uuid primary key default gen_random_uuid(),
  match_id   uuid not null unique references cook.matches(id) on delete cascade,
  white_id   text,
  black_id   text,
  fen        text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  pgn        text not null default '',
  last_move  jsonb,
  draw_offer text,
  bot_level  text check (bot_level in ('easy','medium','hard')),
  result     text,
  end_reason text,
  updated_at timestamptz not null default now()
);

-- ── Chat and the feed ─────────────────────────────────────────────

-- Room keys: 'lounge', 'match:<id>', 'dm:<id>:<id>' (the two ids sorted).
create table if not exists cook.messages (
  id         uuid primary key default gen_random_uuid(),
  room       text not null,
  user_id    uuid not null references cook.profiles(id) on delete cascade,
  content    text not null check (length(content) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists messages_room_idx on cook.messages(room, created_at desc);

create table if not exists cook.activity (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in
             ('cookbook_published','cookbook_saved','recipe_added','match_won','followed')),
  actor_id   uuid not null references cook.profiles(id) on delete cascade,
  subject_id uuid,
  summary    text not null,
  created_at timestamptz not null default now()
);

create index if not exists activity_created_idx on cook.activity(created_at desc);

-- ── The players leaderboard ───────────────────────────────────────
--
-- A view, not a table, so a standing can never drift from the match record it
-- is supposed to summarise. The app ranks these rows itself (see stats.ts);
-- this is the raw tally.

create or replace view cook.player_stats as
select
  mp.user_id::uuid                                            as user_id,
  count(*)                                                    as played,
  count(*) filter (where mp.result = 'win')                   as wins,
  count(*) filter (where mp.result = 'loss')                  as losses,
  count(*) filter (where mp.result = 'draw')                  as draws,
  (count(*) filter (where mp.result = 'win')
    + 0.5 * count(*) filter (where mp.result = 'draw'))
    / nullif(count(*), 0)                                     as win_rate
from cook.match_players mp
join cook.matches m on m.id = mp.match_id
where m.status = 'done' and mp.is_bot = false and mp.result is not null
group by mp.user_id;

-- ── Row level security ────────────────────────────────────────────
--
-- This is a public social app: profiles, public cookbooks, the leaderboards
-- and the match record are world-readable, and writes are restricted to the
-- person or the people sitting at the table.

alter table cook.profiles       enable row level security;
alter table cook.follows        enable row level security;
alter table cook.cookbooks      enable row level security;
alter table cook.recipes        enable row level security;
alter table cook.cookbook_saves enable row level security;
alter table cook.matches        enable row level security;
alter table cook.match_players  enable row level security;
alter table cook.spades_games   enable row level security;
alter table cook.chess_games    enable row level security;
alter table cook.messages       enable row level security;
alter table cook.activity       enable row level security;

-- Is this user sitting at this table? Used by the game-write policies.
create or replace function cook.is_seated(match uuid)
returns boolean
language sql
stable
security definer
set search_path = cook, public
as $$
  select exists (
    select 1 from cook.match_players mp
    where mp.match_id = match and mp.user_id = auth.uid()::text
  );
$$;

drop policy if exists profiles_read on cook.profiles;
create policy profiles_read on cook.profiles for select using (true);
drop policy if exists profiles_write_own on cook.profiles;
create policy profiles_write_own on cook.profiles for insert with check (id = auth.uid());
drop policy if exists profiles_update_own on cook.profiles;
create policy profiles_update_own on cook.profiles for update using (id = auth.uid());

drop policy if exists follows_read on cook.follows;
create policy follows_read on cook.follows for select using (true);
drop policy if exists follows_write on cook.follows;
create policy follows_write on cook.follows for insert with check (follower_id = auth.uid());
drop policy if exists follows_delete on cook.follows;
create policy follows_delete on cook.follows for delete using (follower_id = auth.uid());

drop policy if exists cookbooks_read on cook.cookbooks;
create policy cookbooks_read on cook.cookbooks for select
  using (privacy = 'public' or owner_id = auth.uid());
drop policy if exists cookbooks_write on cook.cookbooks;
create policy cookbooks_write on cook.cookbooks for insert with check (owner_id = auth.uid());
drop policy if exists cookbooks_update on cook.cookbooks;
create policy cookbooks_update on cook.cookbooks for update using (owner_id = auth.uid());
drop policy if exists cookbooks_delete on cook.cookbooks;
create policy cookbooks_delete on cook.cookbooks for delete using (owner_id = auth.uid());

-- Recipes are visible exactly when their cookbook is. The subquery reads the
-- cookbook's own columns rather than calling a policy-checked helper, so an
-- INSERT ... RETURNING can see the row it just wrote.
drop policy if exists recipes_read on cook.recipes;
create policy recipes_read on cook.recipes for select using (
  exists (
    select 1 from cook.cookbooks c
    where c.id = recipes.cookbook_id
      and (c.privacy = 'public' or c.owner_id = auth.uid())
  )
);
drop policy if exists recipes_write on cook.recipes;
create policy recipes_write on cook.recipes for insert with check (
  author_id = auth.uid()
  and exists (select 1 from cook.cookbooks c where c.id = cookbook_id and c.owner_id = auth.uid())
);
drop policy if exists recipes_update on cook.recipes;
create policy recipes_update on cook.recipes for update using (
  exists (select 1 from cook.cookbooks c where c.id = recipes.cookbook_id and c.owner_id = auth.uid())
);
drop policy if exists recipes_delete on cook.recipes;
create policy recipes_delete on cook.recipes for delete using (
  exists (select 1 from cook.cookbooks c where c.id = recipes.cookbook_id and c.owner_id = auth.uid())
);

drop policy if exists saves_read on cook.cookbook_saves;
create policy saves_read on cook.cookbook_saves for select using (true);
drop policy if exists saves_write on cook.cookbook_saves;
create policy saves_write on cook.cookbook_saves for insert with check (user_id = auth.uid());
drop policy if exists saves_delete on cook.cookbook_saves;
create policy saves_delete on cook.cookbook_saves for delete using (user_id = auth.uid());

drop policy if exists matches_read on cook.matches;
create policy matches_read on cook.matches for select using (true);
drop policy if exists matches_write on cook.matches;
create policy matches_write on cook.matches for insert with check (created_by = auth.uid());
-- Anyone at the table may move the match on, because the last move can come
-- from any seat; the creator can always close their own table.
drop policy if exists matches_update on cook.matches;
create policy matches_update on cook.matches for update
  using (created_by = auth.uid() or cook.is_seated(id));

drop policy if exists match_players_read on cook.match_players;
create policy match_players_read on cook.match_players for select using (true);
drop policy if exists match_players_write on cook.match_players;
create policy match_players_write on cook.match_players for insert with check (
  user_id = auth.uid()::text
  or (is_bot and cook.is_seated(match_id))
);
drop policy if exists match_players_update on cook.match_players;
create policy match_players_update on cook.match_players for update using (cook.is_seated(match_id));
drop policy if exists match_players_delete on cook.match_players;
create policy match_players_delete on cook.match_players for delete using (user_id = auth.uid()::text);

drop policy if exists spades_read on cook.spades_games;
create policy spades_read on cook.spades_games for select using (true);
drop policy if exists spades_write on cook.spades_games;
create policy spades_write on cook.spades_games for insert with check (
  exists (select 1 from cook.matches m where m.id = match_id and m.created_by = auth.uid())
);
drop policy if exists spades_update on cook.spades_games;
create policy spades_update on cook.spades_games for update using (cook.is_seated(match_id));

drop policy if exists chess_read on cook.chess_games;
create policy chess_read on cook.chess_games for select using (true);
drop policy if exists chess_write on cook.chess_games;
create policy chess_write on cook.chess_games for insert with check (
  exists (select 1 from cook.matches m where m.id = match_id and m.created_by = auth.uid())
);
-- A joining player writes their own id into the empty colour, so the update
-- policy has to admit someone who is not seated yet but is taking a free seat.
drop policy if exists chess_update on cook.chess_games;
create policy chess_update on cook.chess_games for update using (
  cook.is_seated(match_id) or white_id is null or black_id is null
);

-- Direct messages are readable only by the two people in the room key.
drop policy if exists messages_read on cook.messages;
create policy messages_read on cook.messages for select using (
  room not like 'dm:%' or room like '%' || auth.uid()::text || '%'
);
drop policy if exists messages_write on cook.messages;
create policy messages_write on cook.messages for insert with check (
  user_id = auth.uid()
  and (room not like 'dm:%' or room like '%' || auth.uid()::text || '%')
);
drop policy if exists messages_delete on cook.messages;
create policy messages_delete on cook.messages for delete using (user_id = auth.uid());

drop policy if exists activity_read on cook.activity;
create policy activity_read on cook.activity for select using (true);
drop policy if exists activity_write on cook.activity;
create policy activity_write on cook.activity for insert with check (actor_id = auth.uid());

grant select on cook.player_stats to anon, authenticated;
grant select, insert, update, delete on all tables in schema cook to authenticated;
grant select on all tables in schema cook to anon;
alter default privileges in schema cook
  grant select, insert, update, delete on tables to authenticated;

-- ── Realtime ──────────────────────────────────────────────────────
-- The tables a second browser has to hear about the moment they change.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table cook.spades_games;
    alter publication supabase_realtime add table cook.chess_games;
    alter publication supabase_realtime add table cook.matches;
    alter publication supabase_realtime add table cook.match_players;
    alter publication supabase_realtime add table cook.messages;
  end if;
exception
  when duplicate_object then null; -- already published, nothing to do
end $$;


-- ####################################################################
-- MIGRATION: 20260922120000_cook_connect_journal_and_shares.sql
-- ####################################################################

-- Cook Connect, second pass: the food journal and cookbook sharing.
--
-- These are the halves of Cookbook Genie the merge did not carry over the
-- first time. The journal feeds a per-city restaurant leaderboard built from
-- everybody's favourites, so cities and restaurants are world-readable while
-- the dishes someone logs stay private to them.
--
-- Run after 20260922000000_cook_connect.sql.

-- ── The food journal ──────────────────────────────────────────────

create table if not exists cook.favorite_cities (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references cook.profiles(id) on delete cascade,
  name       text not null,
  country    text,
  notes      text,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table if not exists cook.favorite_restaurants (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references cook.profiles(id) on delete cascade,
  city_id      uuid not null references cook.favorite_cities(id) on delete cascade,
  name         text not null,
  cuisine_type text,
  rating       integer check (rating between 1 and 5),
  notes        text,
  created_at   timestamptz not null default now()
);

create index if not exists restaurants_city_idx on cook.favorite_restaurants(city_id);

-- A dish is a private note about one plate. It is never aggregated.
create table if not exists cook.favorite_dishes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references cook.profiles(id) on delete cascade,
  restaurant_id uuid references cook.favorite_restaurants(id) on delete cascade,
  name          text not null,
  rating        integer check (rating between 1 and 5),
  notes         text,
  created_at    timestamptz not null default now()
);

-- ── Sharing a cookbook ────────────────────────────────────────────
--
-- Saving a cookbook is public and drives the leaderboard. Sharing is the
-- other thing: handing one person a link to a cookbook that is not public.

create table if not exists cook.cookbook_shares (
  id                  uuid primary key default gen_random_uuid(),
  cookbook_id         uuid not null references cook.cookbooks(id) on delete cascade,
  shared_by           uuid not null references cook.profiles(id) on delete cascade,
  /** Null until somebody redeems the link; then it belongs to them. */
  shared_with_user_id uuid references cook.profiles(id) on delete cascade,
  shared_with_email   text,
  share_link_token    text not null unique,
  access_level        text not null default 'view' check (access_level in ('view','copy')),
  expires_at          timestamptz,
  created_at          timestamptz not null default now()
);

create index if not exists shares_cookbook_idx on cook.cookbook_shares(cookbook_id);
create index if not exists shares_recipient_idx on cook.cookbook_shares(shared_with_user_id);

-- ── Row level security ────────────────────────────────────────────

alter table cook.favorite_cities      enable row level security;
alter table cook.favorite_restaurants enable row level security;
alter table cook.favorite_dishes      enable row level security;
alter table cook.cookbook_shares      enable row level security;

-- Cities and restaurants are readable by everyone because the city board is
-- an aggregate of them. They carry a place name and a rating, nothing private.
drop policy if exists cities_read on cook.favorite_cities;
create policy cities_read on cook.favorite_cities for select using (true);
drop policy if exists cities_write on cook.favorite_cities;
create policy cities_write on cook.favorite_cities for insert with check (user_id = auth.uid());
drop policy if exists cities_update on cook.favorite_cities;
create policy cities_update on cook.favorite_cities for update using (user_id = auth.uid());
drop policy if exists cities_delete on cook.favorite_cities;
create policy cities_delete on cook.favorite_cities for delete using (user_id = auth.uid());

drop policy if exists restaurants_read on cook.favorite_restaurants;
create policy restaurants_read on cook.favorite_restaurants for select using (true);
drop policy if exists restaurants_write on cook.favorite_restaurants;
create policy restaurants_write on cook.favorite_restaurants for insert with check (user_id = auth.uid());
drop policy if exists restaurants_update on cook.favorite_restaurants;
create policy restaurants_update on cook.favorite_restaurants for update using (user_id = auth.uid());
drop policy if exists restaurants_delete on cook.favorite_restaurants;
create policy restaurants_delete on cook.favorite_restaurants for delete using (user_id = auth.uid());

-- Dishes are the one part of the journal nobody else sees.
drop policy if exists dishes_own on cook.favorite_dishes;
create policy dishes_own on cook.favorite_dishes for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- A share is visible to the person who made it and the person it went to.
-- The link itself is redeemed through a function, not by reading the table,
-- so holding a token does not let anyone enumerate everybody else's shares.
drop policy if exists shares_read on cook.cookbook_shares;
create policy shares_read on cook.cookbook_shares for select
  using (shared_by = auth.uid() or shared_with_user_id = auth.uid());
drop policy if exists shares_write on cook.cookbook_shares;
create policy shares_write on cook.cookbook_shares for insert with check (
  shared_by = auth.uid()
  and exists (select 1 from cook.cookbooks c where c.id = cookbook_id and c.owner_id = auth.uid())
);
drop policy if exists shares_delete on cook.cookbook_shares;
create policy shares_delete on cook.cookbook_shares for delete using (shared_by = auth.uid());

-- A shared cookbook has to be readable by its recipient even though it is
-- private, so the cookbook and recipe read policies gain a share clause.
drop policy if exists cookbooks_read on cook.cookbooks;
create policy cookbooks_read on cook.cookbooks for select using (
  privacy = 'public'
  or owner_id = auth.uid()
  or exists (
    select 1 from cook.cookbook_shares s
    where s.cookbook_id = cookbooks.id
      and s.shared_with_user_id = auth.uid()
      and (s.expires_at is null or s.expires_at > now())
  )
);

drop policy if exists recipes_read on cook.recipes;
create policy recipes_read on cook.recipes for select using (
  exists (
    select 1 from cook.cookbooks c
    where c.id = recipes.cookbook_id
      and (
        c.privacy = 'public'
        or c.owner_id = auth.uid()
        or exists (
          select 1 from cook.cookbook_shares s
          where s.cookbook_id = c.id
            and s.shared_with_user_id = auth.uid()
            and (s.expires_at is null or s.expires_at > now())
        )
      )
  )
);

-- ── Claiming a share link ─────────────────────────────────────────
--
-- Security definer so redeeming does not need an unrestricted update policy.
-- A link belongs to whoever claims it first, and returns nothing to anyone
-- else — the same contract Cookbook Genie settled on.

create or replace function cook.redeem_cookbook_share(_token text)
returns uuid
language plpgsql
security definer
set search_path = cook, public
as $$
declare
  share cook.cookbook_shares%rowtype;
begin
  if auth.uid() is null or _token is null then return null; end if;

  select * into share from cook.cookbook_shares where share_link_token = _token;
  if not found then return null; end if;
  if share.expires_at is not null and share.expires_at <= now() then return null; end if;

  if share.shared_with_user_id is null then
    update cook.cookbook_shares
       set shared_with_user_id = auth.uid()
     where id = share.id;
    return share.cookbook_id;
  end if;

  -- Already claimed: only the claimant gets it back.
  if share.shared_with_user_id = auth.uid() then return share.cookbook_id; end if;
  return null;
end;
$$;

grant execute on function cook.redeem_cookbook_share(text) to authenticated;

-- Counting shares must not mean reading everyone's share rows.
create or replace function cook.cookbook_share_counts()
returns table (cookbook_id uuid, share_count bigint)
language sql
stable
security definer
set search_path = cook, public
as $$
  select s.cookbook_id, count(*) from cook.cookbook_shares s group by s.cookbook_id;
$$;

grant execute on function cook.cookbook_share_counts() to anon, authenticated;

grant select, insert, update, delete on all tables in schema cook to authenticated;
grant select on all tables in schema cook to anon;


-- ####################################################################
-- MIGRATION: 20260922180000_cook_connect_groups.sql
-- ####################################################################

-- Cook Connect, third pass: groups and group chat.
--
-- Pod Play Connect had interest groups — curated communities you join, each
-- with its own conversation. They were left out of the first merge on purpose
-- and are wanted after all, so they come across here with the cooking slant
-- the rest of the app has.
--
-- Member counts are NOT stored on the group. Pod Play kept a member_count
-- column and incremented it from the client, which drifts the moment a join
-- fails halfway. Here the count is read from the membership table.
--
-- Run after 20260922120000_cook_connect_journal_and_shares.sql.

create table if not exists cook.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 2 and 60),
  description text,
  /** 0-359. Gives each group a consistent colour without storing a gradient. */
  hue         integer not null default 24 check (hue between 0 and 359),
  created_by  uuid not null references cook.profiles(id) on delete cascade,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists cook.group_members (
  id        uuid primary key default gen_random_uuid(),
  group_id  uuid not null references cook.groups(id) on delete cascade,
  user_id   uuid not null references cook.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique (group_id, user_id)
);

create index if not exists group_members_group_idx on cook.group_members(group_id);
create index if not exists group_members_user_idx on cook.group_members(user_id);

-- ── Row level security ────────────────────────────────────────────

alter table cook.groups        enable row level security;
alter table cook.group_members enable row level security;

drop policy if exists groups_read on cook.groups;
create policy groups_read on cook.groups for select using (is_active);
drop policy if exists groups_write on cook.groups;
create policy groups_write on cook.groups for insert with check (created_by = auth.uid());
drop policy if exists groups_update on cook.groups;
create policy groups_update on cook.groups for update using (created_by = auth.uid());
drop policy if exists groups_delete on cook.groups;
create policy groups_delete on cook.groups for delete using (created_by = auth.uid());

-- Memberships are public: a group shows who is in it.
drop policy if exists group_members_read on cook.group_members;
create policy group_members_read on cook.group_members for select using (true);
drop policy if exists group_members_join on cook.group_members;
create policy group_members_join on cook.group_members for insert with check (user_id = auth.uid());
drop policy if exists group_members_leave on cook.group_members;
create policy group_members_leave on cook.group_members for delete using (user_id = auth.uid());

-- ── Group chat ────────────────────────────────────────────────────
--
-- Group rooms are 'group:<id>'. Only members may read or post, so a group
-- conversation is not readable by walking the messages table.

create or replace function cook.is_group_member(room_key text)
returns boolean
language sql
stable
security definer
set search_path = cook, public
as $$
  select case
    when room_key not like 'group:%' then true
    else exists (
      select 1 from cook.group_members m
      where m.user_id = auth.uid()
        and m.group_id::text = substring(room_key from 7)
    )
  end;
$$;

grant execute on function cook.is_group_member(text) to authenticated;

drop policy if exists messages_read on cook.messages;
create policy messages_read on cook.messages for select using (
  (room not like 'dm:%' or room like '%' || auth.uid()::text || '%')
  and cook.is_group_member(room)
);

drop policy if exists messages_write on cook.messages;
create policy messages_write on cook.messages for insert with check (
  user_id = auth.uid()
  and (room not like 'dm:%' or room like '%' || auth.uid()::text || '%')
  and cook.is_group_member(room)
);

grant select, insert, update, delete on all tables in schema cook to authenticated;
grant select on all tables in schema cook to anon;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table cook.group_members;
  end if;
exception
  when duplicate_object then null;
end $$;


-- ####################################################################
-- MIGRATION: 20260925120000_jarvis_memory_upsert_index.sql
-- ####################################################################

-- ============================================================================
-- Jarvis memory — make the sync's unique index usable.
--
-- The index this replaces was PARTIAL:
--
--   create unique index jarvis_memories_external_idx
--     on public.jarvis_memories (user_id, source, external_id)
--     where external_id is not null;
--
-- Postgres will not infer a partial index for ON CONFLICT unless the statement
-- repeats the predicate, and PostgREST (so the Supabase client, so the app) has
-- no way to send one. Every master-folder sync therefore failed with
--
--   42P10: there is no unique or exclusion constraint matching the
--          ON CONFLICT specification
--
-- and the Memory tab stayed empty while ~100 skills and ~90 Claude Code memory
-- files sat on disk.
--
-- A total index is safe here: in a unique index NULLs are never equal to each
-- other, so the hand-written memories (external_id null) can still be as many
-- as the owner likes — exactly what the partial predicate was protecting.
--
-- Additive and idempotent: safe to run twice.
-- ============================================================================

drop index if exists public.jarvis_memories_external_idx;

create unique index if not exists jarvis_memories_external_idx
  on public.jarvis_memories (user_id, source, external_id);


-- ####################################################################
-- MIGRATION: 20260930000000_jarvis_finance.sql
-- ####################################################################

-- ============================================================================
-- Jarvis — Personal Finance.
--
-- Two ledgers and one reconciliation: `finance_bills` is what the owner says
-- should happen, `finance_txns` is what the bank reports did happen, and every
-- alert is a mismatch between them. See
-- docs/superpowers/specs/2026-09-30-personal-finance-design.md.
--
-- Four decisions worth knowing before changing anything here:
--
-- 1. RLS IS OWNER-ONLY on every table, with no world-readable path, not even
--    for aggregates — the same reasoning as jarvis_memories. This holds bank
--    transactions.
--
-- 2. ACCESS TOKENS ARE ENCRYPTED BY THE APP, never stored raw, and no API route
--    returns one. The column holds AES-256-GCM ciphertext.
--
-- 3. finance_alerts_fingerprint_idx IS NOT A PARTIAL INDEX. A PostgREST upsert
--    cannot use a partial unique index — error 42P10, which is exactly what
--    broke the Jarvis memory sync. Resist adding a WHERE clause to it.
--
-- 4. AMOUNTS ARE POSITIVE WHEN MONEY LEAVES, matching Plaid's sign convention,
--    so spend is a plain sum and no adapter has to flip signs.
--
-- Additive and idempotent: safe to run twice.
-- ============================================================================

-- 1 of 6 --------------------------------------------------------------------
create table if not exists public.finance_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('plaid', 'gocardless', 'manual')),
  institution_id text,
  institution_name text not null default '',
  -- AES-256-GCM ciphertext. Never a raw token, never returned to a client.
  access_token_enc text,
  item_id text,
  sync_cursor text,
  status text not null default 'active'
    check (status in ('active', 'needs_reauth', 'error', 'revoked')),
  status_detail text not null default '',
  -- The EU 90-day consent clock. Null for providers without a fixed expiry.
  consent_expires_at timestamptz,
  last_synced_at timestamptz,
  -- Enforces a provider's per-day call ceiling (GoCardless allows as few as 4).
  sync_count_today smallint not null default 0,
  sync_count_day date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists finance_connections_user_idx
  on public.finance_connections (user_id, provider);

-- 2 of 6 --------------------------------------------------------------------
create table if not exists public.finance_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  connection_id uuid references public.finance_connections (id) on delete cascade,
  provider_account_id text,
  name text not null default '',
  official_name text,
  mask text,
  type text not null default 'depository' check (type in ('depository', 'credit')),
  subtype text,
  currency text not null default 'GBP',
  balance_current numeric(14, 2),
  balance_available numeric(14, 2),
  balances_as_of timestamptz,
  -- Does this account's spending count toward the daily/weekly figures?
  -- Credit cards yes, current accounts no, until the owner says otherwise.
  count_in_spend boolean not null default true,
  -- ---- credit only --------------------------------------------------------
  credit_limit numeric(14, 2),
  apr_purchase numeric(6, 3),
  last_statement_balance numeric(14, 2),
  statement_last_closed date,
  statement_next_closing date,
  statement_next_closing_estimated boolean not null default false,
  next_due_date date,
  minimum_payment numeric(14, 2),
  is_overdue boolean not null default false,
  cycle_days smallint,
  -- Where the dates above came from. The UI shows this, so it cannot lie.
  dates_source text not null default 'typed'
    check (dates_source in ('bank', 'typed', 'inferred')),
  dates_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists finance_accounts_provider_idx
  on public.finance_accounts (connection_id, provider_account_id)
  where provider_account_id is not null;
create index if not exists finance_accounts_user_idx
  on public.finance_accounts (user_id, type);

-- 3 of 6 --------------------------------------------------------------------
create table if not exists public.finance_bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  payee text not null default '',
  merchant_matchers text[] not null default '{}',
  amount_expected numeric(14, 2) not null default 0,
  amount_tolerance numeric(14, 2) not null default 1.00,
  amount_tolerance_pct numeric(5, 2) not null default 5,
  currency text not null default 'GBP',
  account_id uuid references public.finance_accounts (id) on delete set null,
  autopay boolean not null default false,
  category text,
  cadence text not null default 'monthly'
    check (cadence in ('weekly', 'fortnightly', 'monthly', 'quarterly', 'annual', 'one_off')),
  -- 31 means "the last day of the month", so a short February behaves.
  day_of_month smallint check (day_of_month between 1 and 31),
  weekday smallint check (weekday between 0 and 6),
  month_of_year smallint check (month_of_year between 1 and 12),
  first_due date not null,
  end_date date,
  grace_days smallint not null default 3,
  -- Minutes before the due date, the same vocabulary as the Recall calendar.
  reminders int[] not null default '{1440}',
  paused boolean not null default false,
  origin text not null default 'typed' check (origin in ('typed', 'detected')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists finance_bills_user_idx
  on public.finance_bills (user_id, paused, first_due);

-- 4 of 6 --------------------------------------------------------------------
create table if not exists public.finance_txns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.finance_accounts (id) on delete cascade,
  provider_txn_id text not null,
  date date not null,
  authorized_date date,
  -- Positive when money leaves, matching Plaid, so spend is a plain sum.
  amount numeric(14, 2) not null,
  currency text not null default 'GBP',
  merchant_raw text not null default '',
  merchant_norm text not null default '',
  category text,
  pending boolean not null default false,
  -- On a POSTED row, the pending row it replaced. Folding this pair is what
  -- stops an ordinary purchase being read as a double charge.
  pending_txn_id text,
  -- Soft delete, set by a TRANSACTIONS_REMOVED webhook. Hard-deleting would
  -- lose the fact a charge was once seen, which matters when an alert cites it.
  removed_at timestamptz,
  raw jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index if not exists finance_txns_provider_idx
  on public.finance_txns (account_id, provider_txn_id);
create index if not exists finance_txns_user_date_idx
  on public.finance_txns (user_id, date desc);
create index if not exists finance_txns_merchant_idx
  on public.finance_txns (user_id, merchant_norm);

-- 5 of 6 --------------------------------------------------------------------
create table if not exists public.finance_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in (
    'duplicate-charge', 'missed-bill', 'amount-changed',
    'unplanned-recurring', 'card-due-soon', 'card-statement-closing'
  )),
  -- Stable identity across reconciliation runs, so a dismissal sticks.
  fingerprint text not null,
  state text not null default 'open'
    check (state in ('open', 'acknowledged', 'dismissed', 'resolved')),
  severity text not null default 'warn' check (severity in ('info', 'warn', 'urgent')),
  title text not null,
  -- The evidence sentence: amounts, payee, dates.
  why text not null default '',
  amount numeric(14, 2),
  currency text not null default 'GBP',
  bill_id uuid references public.finance_bills (id) on delete set null,
  account_id uuid references public.finance_accounts (id) on delete set null,
  txn_ids text[] not null default '{}',
  noticed_at timestamptz not null default now(),
  decided_at timestamptz,
  note text not null default '',
  updated_at timestamptz not null default now()
);

-- NOT partial. A PostgREST upsert cannot use a partial unique index (42P10).
create unique index if not exists finance_alerts_fingerprint_idx
  on public.finance_alerts (user_id, fingerprint);
create index if not exists finance_alerts_open_idx
  on public.finance_alerts (user_id, state, noticed_at desc);

-- 6 of 6 --------------------------------------------------------------------
create table if not exists public.finance_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  lead_days int[] not null default '{7,3,1}',
  duplicate_min_amount numeric(14, 2) not null default 1.00,
  duplicate_window_days smallint not null default 3,
  -- Payees where several same-amount charges in a day are normal. Grows from
  -- the owner dismissing a real alert, not from a guessed seed list.
  multi_charge_payees text[] not null default '{}',
  email_kinds text[] not null default '{duplicate-charge,missed-bill,card-due-soon}',
  quiet_hours_start smallint not null default 22,
  quiet_hours_end smallint not null default 7,
  -- 0 = Sunday, 1 = Monday.
  week_starts_on smallint not null default 1 check (week_starts_on between 0 and 6),
  alert_email text,
  -- Null means "show each account in its own currency". Nothing is converted.
  currency_display text,
  updated_at timestamptz not null default now()
);

-- RLS ------------------------------------------------------------------------
-- Owner-only on every table. Written out rather than looped: this file is
-- pasted into the SQL editor by hand, and a dynamic-SQL failure there is a
-- worse trade than six repeated statements.

alter table public.finance_connections enable row level security;
alter table public.finance_accounts    enable row level security;
alter table public.finance_bills       enable row level security;
alter table public.finance_txns        enable row level security;
alter table public.finance_alerts      enable row level security;
alter table public.finance_settings    enable row level security;

drop policy if exists finance_connections_owner on public.finance_connections;
create policy finance_connections_owner on public.finance_connections
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists finance_accounts_owner on public.finance_accounts;
create policy finance_accounts_owner on public.finance_accounts
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists finance_bills_owner on public.finance_bills;
create policy finance_bills_owner on public.finance_bills
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists finance_txns_owner on public.finance_txns;
create policy finance_txns_owner on public.finance_txns
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists finance_alerts_owner on public.finance_alerts;
create policy finance_alerts_owner on public.finance_alerts
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists finance_settings_owner on public.finance_settings;
create policy finance_settings_owner on public.finance_settings
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());


-- ####################################################################
-- MIGRATION: 20261001000000_jarvis_finance_recurring_min.sql
-- ####################################################################

-- ============================================================================
-- Jarvis — Personal Finance, follow-up.
--
-- One column, added after the first migration had already been applied.
--
-- It exists because running the engines over a REAL Plaid feed showed the
-- undeclared-subscription rule firing eleven times, including for McDonald's
-- and Starbucks. Part of the fix was a floor below which a repeating charge is
-- not worth calling a subscription, and the floor belongs with the owner's
-- other thresholds rather than hardcoded.
--
-- The app does not depend on this: `toSettings` falls back to 3 when the column
-- is absent, so running this is housekeeping, not a fix for anything broken.
--
-- Additive and idempotent: safe to run twice.
-- ============================================================================

alter table public.finance_settings
  add column if not exists recurring_min_amount numeric(14, 2) not null default 3.00;


-- ####################################################################
-- MIGRATION: 20261002000000_jarvis_vault_ops.sql
-- ####################################################################

-- ============================================================================
-- The vault outbox — notes captured where the vault cannot be reached.
--
-- The owner's Obsidian vault lives on their PC and is the source of truth. A
-- phone has no route to it, so a thought captured on a phone has to be queued
-- and written later, when New Jarvis is next open on that machine with the
-- local agent running.
--
-- ## Why this is a table and not a field on app_state
--
-- Every other app in this hub keeps its state as one blob in `app_state`, and
-- the obvious thing would be to put a pending-writes array there too. That is
-- a silent data-loss bug, and the reason is written on app_state itself:
-- last-write-wins, no merging. The failure runs:
--
--   1. a phone queues an op and pushes its whole blob
--   2. the PC flushes the op to disk, clears the queue, pushes the cleared blob
--   3. the owner edits that note in Obsidian
--   4. the phone — which never reloaded — ticks something unrelated, so its
--      stale blob is newer by its own stamp and is pushed WITH the queue in it
--   5. the next flush replays the op and overwrites the Obsidian edit
--
-- "Already applied" has to be a row fact that no blob overwrite can undo.
-- Hence `state`, here, per op.
--
-- ## Why only create and append
--
-- There is deliberately no `replace`. A device that cannot read the file cannot
-- know what it would be replacing, so a blind full-body write is the conflict
-- generator. Appends commute — the result does not depend on the order they
-- arrive in — which is precisely why append is the one operation allowed
-- against a file we cannot see. The check constraint enforces it at the
-- database rather than trusting every caller.
--
-- Nothing here is the durable copy of anything: an applied op's content lives
-- in the vault, and a pending op is also mirrored into `jarvis_memories` with
-- `meta.pending` so it is searchable before it reaches disk.
-- ============================================================================

create table if not exists public.jarvis_vault_ops (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null references auth.users (id) on delete cascade,
  profile_id  text        not null default 'owner',

  -- Vault-relative, assigned at CAPTURE time rather than at write time. That
  -- is what makes external_id stable before the file exists, lets the note be
  -- searchable immediately, and makes the eventual write an idempotent
  -- create-at-path rather than "find somewhere to put this".
  path        text        not null,

  op          text        not null check (op in ('create', 'append')),
  body        text        not null,

  -- What the capturing device believed the file hashed to; null for a create.
  -- Diagnostic rather than a lock: an append to a file that changed since is
  -- the SAFE case, so a mismatch is not a conflict. Idempotency is carried by
  -- an invisible marker containing this row's id, written into the file itself.
  base_hash   text,

  state       text        not null default 'pending'
                          check (state in ('pending', 'applied', 'conflict')),

  -- Set when a create found the path already taken. The sibling note that was
  -- written instead, so the owner can find both. Nothing is ever overwritten.
  conflict_path text,

  applied_at  timestamptz,
  created_at  timestamptz not null default now()
);

-- The flush reads pending ops oldest-first for one person.
create index if not exists jarvis_vault_ops_pending_idx
  on public.jarvis_vault_ops (user_id, profile_id, state, created_at);

-- ----- Row level security --------------------------------------------------
-- As everywhere else in this schema: a row belongs to one user, and `with
-- check` matters as much as `using`, or a signed-in user could write a row
-- carrying someone else's user_id.
alter table public.jarvis_vault_ops enable row level security;

drop policy if exists jarvis_vault_ops_all on public.jarvis_vault_ops;
create policy jarvis_vault_ops_all on public.jarvis_vault_ops for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());


-- ####################################################################
-- MIGRATION: 20261003000000_jarvis_record_files.sql
-- ####################################################################

-- Pictures of the documents behind the Life Record: insurance cards, pay
-- stubs, benefits letters. Per-user folders (<user id>/<file id>.jpg).
--
-- The server also creates this bucket on first use (blobStore.ensureBucket),
-- so nothing breaks before this runs; the migration is the record of intent.
--
-- Private with NO storage policy — same posture as std-safe-reports,
-- dashboard-inbox and dance-studio. Only the server, holding the service-role
-- key, reads or writes it, and whose file is whose is enforced in the route
-- layer by the user-id key prefix.
--
-- Unlike the others, these are NEVER handed out as signed URLs: a signed link
-- to a photograph of an insurance card is a bearer token for that card. The
-- bytes are streamed through /api/jarvis/record/file/<id>, which re-checks the
-- caller on every single view.
--
-- Safe to run twice.

insert into storage.buckets (id, name, public)
values ('jarvis-record-files', 'jarvis-record-files', false)
on conflict (id) do nothing;


-- ####################################################################
-- MIGRATION: 20261031000000_jarvis_memory_vector_index.sql
-- ####################################################################

-- ============================================================================
-- Jarvis memory — make the meaning search survive 30,000 chunks.
--
-- scripts/sync-folder-rag.mjs indexes the whole master folder as ~30,000
-- retrievable chunks, and at that size every memory search began failing with
-- `57014 canceling statement due to statement timeout`. Four traps, and the
-- missing index was the SMALLEST of them.
--
-- 1. jarvis_search could not use a vector index even if one existed.
--
--    `scope` was a CTE referenced three times, so Postgres materialised it:
--    all 30k rows, full `content` text and `tsv` carried along. Then
--    by_vector ranked with
--
--        row_number() over (order by s.embedding <=> p_embedding)
--
--    and a window function's ORDER BY sorts EVERY row before the `limit p_k`
--    can apply. pgvector only uses an index for a plain `order by <=> limit n`
--    on a table scan, so this was an external disk sort of ~186 MB of vectors
--    on every single question — including the ones that only ever wanted a
--    note the owner typed by hand.
--
--    Both halves are rewritten as plain `order by ... limit p_k` subqueries
--    against the base table, with row_number() applied OUTSIDE, over the p_k
--    rows that survive. That makes the vector index reachable, and it also
--    gives the word half back its gin index on `tsv`, which the materialised
--    CTE had been hiding too.
--
-- 2. The index is ivfflat, not hnsw.
--
--    20260919120000_jarvis_memory.sql said to add one "for tens of thousands
--    of rows", and named ivfflat. An earlier draft of this file reached for
--    hnsw instead — and the build timed out in the dashboard SQL Editor,
--    because hnsw wants the whole graph in maintenance_work_mem (~190 MB for
--    30k x 1536 floats) and falls back to a per-row on-disk build when it does
--    not fit. This instance gives 32 MB (see trap 4), and there is no local
--    DDL path here (no psql, no Supabase CLI, no DATABASE_URL) to raise it
--    from. ivfflat builds in seconds at this size: k-means over 30 centres on
--    a sample, then one assignment pass. `lists = 30` follows pgvector's own
--    guidance of rows/1000 below 1M rows.
--
--    Search becomes approximate: a question can now miss a chunk an exhaustive
--    scan would have ranked tenth. That is the normal trade at this size, and
--    jarvis_search fuses the vector rank with an exact word rank (ts_rank_cd
--    over the gin-indexed tsv), so an exact-word match still cannot be missed.
--
-- 3. probes is set INSIDE the function, not as a SET clause on it.
--
--    ivfflat reads a single list unless told otherwise — default probes is 1,
--    which would read ~1,000 of the 30,000 rows and quietly lose most of the
--    recall the index is for. The obvious home for that is a function-level
--    `set ivfflat.probes = 6` clause, and it is rejected here:
--
--        42501: permission denied to set parameter "ivfflat.probes"
--
--    Until pgvector's library is loaded in a backend, `ivfflat.probes` is only
--    a GUC *placeholder*, and Postgres requires superuser to persist a setting
--    for a placeholder (it cannot know whether the extension will later define
--    it as superuser-only). Supabase's `postgres` role is not superuser. The
--    same assignment at RUNTIME has no such check, so it moves into the body
--    as set_config(..., local => true) — scoped to the transaction, which is
--    one PostgREST request. That also means the function is plpgsql rather
--    than sql, hence `#variable_conflict use_column`: the RETURNS TABLE names
--    are plpgsql variables, and a bare `id` in the body would resolve to one.
--
-- 4. The build needs more maintenance_work_mem than this instance gives.
--
--        54000: memory required is 61 MB, maintenance_work_mem is 32 MB
--
--    That 61 MB is pgvector's k-means SAMPLE — a floor of 10,000 rows, so
--    10,000 x 1536 dims x 4 bytes — and it therefore does not shrink with
--    `lists`. Dropping to lists = 10 would have changed nothing. The raise
--    below is session-scoped and reverts when the script finishes, which is
--    why it is safe on a small instance: nothing holds 96 MB afterwards.
--
-- Build the index AFTER a full run of sync-folder-rag.mjs: ivfflat clusters
-- the vectors that exist at build time, and building against an empty table
-- just means rebuilding later.
--
-- Additive and idempotent: safe to run twice. Kept byte-identical to the
-- paste-ready copy handed to the owner, comments aside.
-- ============================================================================


-- The index build is the one statement here that does real work. This instance
-- gives it 32 MB and ivfflat wants 61 MB, which is pgvector's 10,000-row
-- k-means sample (10,000 x 1536 dims x 4 bytes) and so does NOT shrink with
-- `lists`. Session-scoped, and it reverts the moment this script finishes.
set maintenance_work_mem = '96MB';
set statement_timeout = '10min';

create or replace function public.jarvis_search(
  p_user uuid, p_profile text, p_embedding vector(1536),
  p_query text, p_k int default 10, p_sources text[] default null
)
returns table (
  id uuid, source text, title text, content text, origin text,
  captured_at timestamptz, vector_rank int, word_rank int
)
language plpgsql stable security invoker as $$
#variable_conflict use_column
begin
  -- ivfflat reads ONE list unless told otherwise, which would quietly cost
  -- recall. 6 is sqrt(lists) for the lists = 30 index below, which is
  -- pgvector's own guidance. Set here rather than as a SET clause on the
  -- function: that needs superuser, because the GUC is only a placeholder
  -- until pgvector's library loads in the backend. local = reverts with the
  -- transaction, which is one PostgREST request.
  perform set_config('ivfflat.probes', '6', true);

  return query
  with by_vector as (
    select t.id, row_number() over (order by t.dist) as rk
    from (
      select m.id, m.embedding <=> p_embedding as dist
      from public.jarvis_memories m
      where m.user_id = p_user
        and m.profile_id = p_profile
        and (p_sources is null or m.source = any (p_sources))
        and p_embedding is not null
        and m.embedding is not null
      order by m.embedding <=> p_embedding
      limit p_k
    ) t
  ),
  by_words as (
    select t.id, row_number() over (order by t.score desc) as rk
    from (
      select m.id,
             ts_rank_cd(m.tsv, websearch_to_tsquery('english', p_query)) as score
      from public.jarvis_memories m
      where m.user_id = p_user
        and m.profile_id = p_profile
        and (p_sources is null or m.source = any (p_sources))
        and p_query <> ''
        and m.tsv @@ websearch_to_tsquery('english', p_query)
      order by ts_rank_cd(m.tsv, websearch_to_tsquery('english', p_query)) desc
      limit p_k
    ) t
  ),
  hits as (
    select by_vector.id from by_vector
    union
    select by_words.id from by_words
  )
  select m.id, m.source, m.title, m.content, m.origin, m.captured_at,
         coalesce(v.rk, 0)::int as vector_rank,
         coalesce(w.rk, 0)::int as word_rank
  from hits h
  join public.jarvis_memories m on m.id = h.id
  left join by_vector v on v.id = h.id
  left join by_words w on w.id = h.id;
end
$$;

create index if not exists jarvis_memories_embedding_idx
  on public.jarvis_memories using ivfflat (embedding vector_cosine_ops)
  with (lists = 30);


-- ####################################################################
-- MIGRATION: 20261122090000_search_infrastructure.sql
-- ####################################################################

-- ---------------------------------------------------------------------------
-- Centralized search service: cache, service keys, rate counters, usage.
--
-- Every table is RLS-on with NO policy, which is the posture the rest of this
-- hub uses for server-owned data: the anon key in a browser reads nothing at
-- all, and only the server, holding the service-role key, touches these rows.
-- That matters most for search_api_keys, which holds credential hashes.
--
-- Safe to run twice.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Cache
-- ---------------------------------------------------------------------------
create table if not exists public.search_cache (
  cache_key   text primary key,
  query       text not null,
  kind        text not null,
  provider    text,
  payload     jsonb not null,
  created_at  timestamptz not null default now()
);

-- The TTL check is done in the application rather than here, because the TTL
-- is configurable per deployment and a row written under a one-hour TTL should
-- still be usable if the owner later raises it to a day.
create index if not exists search_cache_created_idx on public.search_cache (created_at desc);
create index if not exists search_cache_kind_idx on public.search_cache (kind);

alter table public.search_cache enable row level security;

-- ---------------------------------------------------------------------------
-- Service keys
--
-- `key_hash` is sha256(plaintext). The plaintext is shown once, at creation,
-- and is not recoverable — so a dump of this table is not a set of working
-- credentials. `prefix` is the first 12 characters, enough to tell two keys
-- apart in a list and useless on its own.
-- ---------------------------------------------------------------------------
create table if not exists public.search_api_keys (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  prefix       text not null,
  key_hash     text not null unique,
  scopes       text[] not null default array['search','extract']::text[],
  per_minute   integer,
  per_day      integer,
  calls_total  bigint not null default 0,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);

-- The lookup on every authenticated call: by hash, unrevoked.
create index if not exists search_api_keys_live_idx
  on public.search_api_keys (key_hash)
  where revoked_at is null;

alter table public.search_api_keys enable row level security;

-- ---------------------------------------------------------------------------
-- Rate counters
--
-- One row per caller per window. Two windows per caller at any time (this
-- minute, today), so the table stays small and old rows are swept below.
-- ---------------------------------------------------------------------------
create table if not exists public.search_rate_counters (
  caller_id    text not null,
  window_kind  text not null check (window_kind in ('minute', 'day')),
  window_start timestamptz not null,
  count        integer not null default 0,
  primary key (caller_id, window_kind, window_start)
);

create index if not exists search_rate_counters_window_idx
  on public.search_rate_counters (window_start);

alter table public.search_rate_counters enable row level security;

-- ---------------------------------------------------------------------------
-- Usage
-- ---------------------------------------------------------------------------
create table if not exists public.search_usage (
  id           bigserial primary key,
  caller_id    text not null,
  caller_kind  text not null,
  caller_label text,
  app          text,
  kind         text not null,
  query        text not null,
  provider     text,
  location     text,
  cached       boolean not null default false,
  degraded     boolean not null default false,
  ms           integer not null default 0,
  result_count integer not null default 0,
  extracted    integer not null default 0,
  ok           boolean not null default true,
  error        text,
  created_at   timestamptz not null default now()
);

create index if not exists search_usage_created_idx on public.search_usage (created_at desc);
create index if not exists search_usage_caller_idx on public.search_usage (caller_id, created_at desc);
create index if not exists search_usage_app_idx on public.search_usage (app, created_at desc);

alter table public.search_usage enable row level security;

-- ---------------------------------------------------------------------------
-- search_rate_bump — count one call against both windows, atomically.
--
-- Why a function and not a read-then-write from the app: ten parallel searches
-- from one agent would all read the same count and all pass a limit of one.
-- `insert … on conflict do update` increments and returns in a single
-- statement, so the tenth call sees ten.
--
-- It also sweeps counters older than two days on roughly one call in two
-- hundred, which keeps the table from growing without needing a cron. The
-- sweep is cheap (an indexed delete of a handful of rows) and random so it
-- never lands on every instance at once.
-- ---------------------------------------------------------------------------
create or replace function public.search_rate_bump(
  p_caller text,
  p_minute timestamptz,
  p_day    timestamptz
)
returns table (minute_count integer, day_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_minute integer;
  v_day    integer;
begin
  insert into public.search_rate_counters (caller_id, window_kind, window_start, count)
  values (p_caller, 'minute', p_minute, 1)
  on conflict (caller_id, window_kind, window_start)
    do update set count = public.search_rate_counters.count + 1
  returning count into v_minute;

  insert into public.search_rate_counters (caller_id, window_kind, window_start, count)
  values (p_caller, 'day', p_day, 1)
  on conflict (caller_id, window_kind, window_start)
    do update set count = public.search_rate_counters.count + 1
  returning count into v_day;

  if random() < 0.005 then
    delete from public.search_rate_counters where window_start < now() - interval '2 days';
  end if;

  return query select v_minute, v_day;
end;
$$;

-- ---------------------------------------------------------------------------
-- search_key_touch — stamp last-used and bump the lifetime counter.
--
-- A function so it is one round trip and one statement on the hot path of
-- every authenticated call.
-- ---------------------------------------------------------------------------
create or replace function public.search_key_touch(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.search_api_keys
     set last_used_at = now(),
         calls_total = calls_total + 1
   where id = p_id;
$$;

-- These run as the definer, and the service role is the only caller that can
-- reach them (RLS with no policy blocks anon and authenticated from the tables
-- themselves). Revoking the default public grant stops a signed-in browser
-- using the anon key from calling them directly.
revoke all on function public.search_rate_bump(text, timestamptz, timestamptz) from public;
revoke all on function public.search_key_touch(uuid) from public;
grant execute on function public.search_rate_bump(text, timestamptz, timestamptz) to service_role;
grant execute on function public.search_key_touch(uuid) to service_role;


-- ####################################################################
-- MIGRATION: 20261122140000_search_members.sql
-- ####################################################################

-- ---------------------------------------------------------------------------
-- Search keys belong to people.
--
-- The first cut had one kind of key: the owner's, for the owner's own agents
-- and repos. This adds the second: a key issued TO someone, with their own
-- ceiling, their own usage, and an expiry — so the search service can be
-- handed out without handing out the owner's quota or the owner's providers.
--
-- Deliberately keyed on EMAIL rather than on a Supabase user id. The owner
-- issues a key before the person has an account — that is the normal order —
-- and `user_id` is filled in the first time they sign in with that address.
-- An email is also what the owner actually knows about them.
--
-- Safe to run twice.
-- ---------------------------------------------------------------------------

-- Who the key is for. Null = the hub owner's own key (every key issued before
-- this migration), which is why there is no backfill and no NOT NULL.
alter table public.search_api_keys
  add column if not exists owner_email text,
  add column if not exists owner_user_id uuid,
  add column if not exists plan text not null default 'owner',
  add column if not exists expires_at timestamptz,
  add column if not exists note text;

-- The plans a key can be on. Kept as a check rather than a table: there are
-- three, they change about once a year, and a lookup table would be a join on
-- the hot path of every authenticated call.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'search_api_keys_plan_check'
  ) then
    alter table public.search_api_keys
      add constraint search_api_keys_plan_check
      check (plan in ('owner', 'member', 'trial'));
  end if;
end $$;

-- "Every live key for this person", which is what both the owner's admin list
-- and the member's own page ask for.
create index if not exists search_api_keys_owner_email_idx
  on public.search_api_keys (lower(owner_email))
  where revoked_at is null;

create index if not exists search_api_keys_owner_user_idx
  on public.search_api_keys (owner_user_id)
  where revoked_at is null;

-- Usage carries the person too, so "what has this member been searching for,
-- and how much of it is costing me" is one query rather than a join against a
-- key that may since have been revoked and replaced.
alter table public.search_usage
  add column if not exists owner_email text,
  add column if not exists plan text;

create index if not exists search_usage_owner_email_idx
  on public.search_usage (lower(owner_email), created_at desc);

-- ---------------------------------------------------------------------------
-- search_key_claim — attach a key to a Supabase user the first time they sign
-- in with the address it was issued to.
--
-- A function rather than an update from the app because it has to be
-- idempotent and case-insensitive, and because it must never move a key
-- between accounts: once owner_user_id is set it stays set, so a second
-- account claiming the same address cannot take over an existing key.
-- ---------------------------------------------------------------------------
create or replace function public.search_key_claim(p_email text, p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.search_api_keys
     set owner_user_id = p_user_id
   where lower(owner_email) = lower(p_email)
     and owner_user_id is null
     and revoked_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.search_key_claim(text, uuid) from public;
grant execute on function public.search_key_claim(text, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- An expired key is a revoked key, so the hot-path lookup does not have to
-- carry a second condition and nothing downstream has to learn about expiry.
-- Runs opportunistically from the app the same way the rate sweep does.
-- ---------------------------------------------------------------------------
create or replace function public.search_keys_expire()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.search_api_keys
     set revoked_at = now()
   where revoked_at is null
     and expires_at is not null
     and expires_at < now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.search_keys_expire() from public;
grant execute on function public.search_keys_expire() to service_role;


-- ####################################################################
-- MIGRATION: 20261123000000_dtf_studio.sql
-- ####################################################################

-- DTF Studio — projects, orders, assets, settings.
--
-- The app's server routes talk to these tables with the service role and
-- check ownership themselves (src/lib/dtf/server/access.ts). Row-level security
-- is ALSO on, so the public anon key can only ever see a customer's own rows:
-- a leaked anon key reads nothing that is not the signed-in person's.
--
-- Safe to run twice.

create table if not exists public.dtf_projects (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default '',
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists dtf_projects_user_idx on public.dtf_projects (user_id, updated_at desc);

create table if not exists public.dtf_assets (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('original','ai','processed','reference','mockup','production')),
  key text not null,
  mime text not null,
  bytes integer not null default 0,
  width integer not null default 0,
  height integer not null default 0,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists dtf_assets_user_idx on public.dtf_assets (user_id, created_at desc);

create table if not exists public.dtf_orders (
  id text primary key,
  number text not null unique,
  user_id uuid not null references auth.users(id) on delete restrict,
  status text not null,
  payment_state text not null,
  stripe_session_id text unique,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists dtf_orders_user_idx on public.dtf_orders (user_id, created_at desc);
create index if not exists dtf_orders_status_idx on public.dtf_orders (status, created_at desc);

-- Owner settings, the print station's token hash, AI usage counters.
create table if not exists public.dtf_settings (
  key text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create sequence if not exists public.dtf_order_seq start with 117;

create or replace function public.dtf_next_order_seq() returns bigint
language sql security definer set search_path = public as $$
  select nextval('public.dtf_order_seq');
$$;
revoke all on function public.dtf_next_order_seq() from public, anon, authenticated;

alter table public.dtf_projects enable row level security;
alter table public.dtf_assets enable row level security;
alter table public.dtf_orders enable row level security;
alter table public.dtf_settings enable row level security;

-- A customer may read and change their own designs.
drop policy if exists dtf_projects_own on public.dtf_projects;
create policy dtf_projects_own on public.dtf_projects
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- A customer may read their own uploads' metadata. Writes go through the server.
drop policy if exists dtf_assets_own_read on public.dtf_assets;
create policy dtf_assets_own_read on public.dtf_assets
  for select to authenticated
  using (user_id = auth.uid());

-- A customer may read their own orders. Every write (payment, status, print
-- files) goes through the server, so there is no insert/update policy at all.
drop policy if exists dtf_orders_own_read on public.dtf_orders;
create policy dtf_orders_own_read on public.dtf_orders
  for select to authenticated
  using (user_id = auth.uid());

-- dtf_settings: RLS on, no policy — service role only.

-- The private bucket for every DTF file class (originals, AI, processed,
-- references, mockups, production). No storage policy: files are served by
-- the app's own routes after an ownership check, or by short-lived signed URLs.
insert into storage.buckets (id, name, public)
values ('dtf-assets', 'dtf-assets', false)
on conflict (id) do nothing;


-- ####################################################################
-- MIGRATION: 20261124000000_image_studio_inspire.sql
-- ####################################################################

-- Image Studio › Inspire — shared images, personal libraries, collections and
-- the daily AI allowance.
--
-- The app's routes talk to these tables with the service role and check
-- ownership themselves (src/lib/image-studio/inspire/server/access.ts).
-- Row-level security is ALSO on, so the public anon key can read public images
-- and nothing else that is not the signed-in member's own.
--
-- Safe to run twice.

create table if not exists public.inspire_images (
  id text primary key,
  owner_id uuid references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','public')),
  category text not null default '',
  style text not null default '',
  subject text not null default '',
  source text not null default 'upload' check (source in ('seed','upload','generated','reverse','reference')),
  search text not null default '',
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists inspire_images_public_idx on public.inspire_images (visibility, created_at desc);
create index if not exists inspire_images_owner_idx on public.inspire_images (owner_id, created_at desc);

create table if not exists public.inspire_library (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('image','prompt','chip','reference')),
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists inspire_library_user_idx on public.inspire_library (user_id, updated_at desc);

create table if not exists public.inspire_collections (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);
create index if not exists inspire_collections_user_idx on public.inspire_collections (user_id, created_at);

create table if not exists public.inspire_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  used integer not null default 0,
  primary key (user_id, day)
);

-- One atomic add, so two tabs spending at once cannot both read the old count.
create or replace function public.inspire_add_usage(p_user uuid, p_day date, p_cost integer) returns void
language sql security definer set search_path = public as $$
  insert into public.inspire_usage (user_id, day, used) values (p_user, p_day, p_cost)
  on conflict (user_id, day) do update set used = public.inspire_usage.used + excluded.used;
$$;
revoke all on function public.inspire_add_usage(uuid, date, integer) from public, anon, authenticated;

alter table public.inspire_images enable row level security;
alter table public.inspire_library enable row level security;
alter table public.inspire_collections enable row level security;
alter table public.inspire_usage enable row level security;

-- Anyone may read a public image; a member may also read their own private ones.
drop policy if exists inspire_images_read on public.inspire_images;
create policy inspire_images_read on public.inspire_images
  for select to anon, authenticated
  using (visibility = 'public' or owner_id = auth.uid());

-- A member may change and remove only their own images.
drop policy if exists inspire_images_own_write on public.inspire_images;
create policy inspire_images_own_write on public.inspire_images
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists inspire_library_own on public.inspire_library;
create policy inspire_library_own on public.inspire_library
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists inspire_collections_own on public.inspire_collections;
create policy inspire_collections_own on public.inspire_collections
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- A member may see their own allowance. Writes go through inspire_add_usage.
drop policy if exists inspire_usage_own_read on public.inspire_usage;
create policy inspire_usage_own_read on public.inspire_usage
  for select to authenticated
  using (user_id = auth.uid());

-- Image bytes. Private: public images are streamed by the app's file route,
-- which checks visibility first.
insert into storage.buckets (id, name, public)
values ('inspire-images', 'inspire-images', false)
on conflict (id) do nothing;


-- ####################################################################
-- MIGRATION: 20261125000000_queue_247.sql
-- ####################################################################

-- ---------------------------------------------------------------------------
-- 24/7 Queue — the persistent task engine behind Jarvis's queue.
--
-- Why Postgres and not Redis + BullMQ: Supabase is already this hub's one
-- database, the Vercel site and the VPS worker can both reach it, and a
-- `FOR UPDATE SKIP LOCKED` claim gives the same exactly-one-worker guarantee a
-- Redis queue does — without a second store to keep alive, back up and expose
-- to the internet. Every task, run, log line and finding is a row, so nothing
-- depends on a browser, a worker's memory or a single machine staying up.
--
-- Posture: RLS on, NO policies — the hub's convention for server-owned data.
-- Only the service role (the API routes after their own sign-in checks, and
-- the VPS worker) touches these rows. The claim/renew functions are
-- security definer and revoked from anon/authenticated.
--
-- Safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.queue_tasks (
  id               uuid primary key default gen_random_uuid(),
  user_id          text not null,
  title            text not null,
  description      text not null default '',
  instruction      text not null default '',
  app              text not null default '',
  executor         text not null,
  agent            text not null default '',
  kind             text not null default 'once'
                     check (kind in ('once','scheduled','recurring','continuous')),
  status           text not null default 'queued'
                     check (status in ('queued','scheduled','running','waiting_approval','needs_input','paused','completed','failed','cancelled')),
  priority         smallint not null default 3 check (priority between 1 and 5),
  progress         smallint not null default 0 check (progress between 0 and 100),
  current_step     text not null default '',
  steps            jsonb not null default '[]'::jsonb,
  config           jsonb not null default '{}'::jsonb,
  state            jsonb not null default '{}'::jsonb,
  schedule         jsonb not null default '{}'::jsonb,
  next_run_at      timestamptz,
  last_run_at      timestamptz,
  last_activity_at timestamptz,
  attempts         integer not null default 0,
  max_attempts     integer not null default 5,
  parent_id        uuid references public.queue_tasks(id) on delete set null,
  depends_on       uuid[] not null default '{}',
  needs            text[] not null default '{}',
  locked_by        text,
  lock_until       timestamptz,
  success_count    integer not null default 0,
  failure_count    integer not null default 0,
  last_error       text,
  result_summary   text,
  question         text,
  created_by       text not null default 'you',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- The claim's scan: due, claimable work, best first.
create index if not exists queue_tasks_due_idx
  on public.queue_tasks (priority desc, next_run_at)
  where status in ('queued','scheduled','running');
create index if not exists queue_tasks_user_idx on public.queue_tasks (user_id, updated_at desc);
create index if not exists queue_tasks_parent_idx on public.queue_tasks (parent_id);

alter table public.queue_tasks enable row level security;

-- One row per executed step: who ran it, how long, what came of it.
create table if not exists public.queue_runs (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.queue_tasks(id) on delete cascade,
  worker      text not null,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  outcome     text,
  summary     text,
  error       text,
  metrics     jsonb not null default '{}'::jsonb
);
create index if not exists queue_runs_task_idx on public.queue_runs (task_id, started_at desc);
alter table public.queue_runs enable row level security;

-- The execution log. Append-only.
create table if not exists public.queue_events (
  id       bigserial primary key,
  task_id  uuid not null references public.queue_tasks(id) on delete cascade,
  run_id   uuid references public.queue_runs(id) on delete set null,
  at       timestamptz not null default now(),
  level    text not null default 'info' check (level in ('info','step','warn','error','result')),
  message  text not null,
  data     jsonb
);
create index if not exists queue_events_task_idx on public.queue_events (task_id, id desc);
alter table public.queue_events enable row level security;

-- Durable results: ranked bots, storyboards, research notes, alerts.
-- (user_id, kind, key) is the memory that stops the same thing being
-- researched, downloaded or reported twice.
create table if not exists public.queue_findings (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid references public.queue_tasks(id) on delete set null,
  user_id    text not null,
  app        text not null default '',
  kind       text not null,
  key        text not null,
  title      text not null,
  summary    text not null default '',
  url        text,
  score      real,
  data       jsonb not null default '{}'::jsonb,
  notable    boolean not null default false,
  seen       boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, kind, key)
);
create index if not exists queue_findings_user_idx on public.queue_findings (user_id, created_at desc);
create index if not exists queue_findings_task_idx on public.queue_findings (task_id, score desc nulls last);
alter table public.queue_findings enable row level security;

-- The conversation with Jarvis, per task or general.
create table if not exists public.queue_messages (
  id       uuid primary key default gen_random_uuid(),
  task_id  uuid references public.queue_tasks(id) on delete cascade,
  user_id  text not null,
  role     text not null check (role in ('you','jarvis')),
  text     text not null,
  task_ids uuid[] not null default '{}',
  at       timestamptz not null default now()
);
create index if not exists queue_messages_user_idx on public.queue_messages (user_id, at desc);
create index if not exists queue_messages_task_idx on public.queue_messages (task_id, at);
alter table public.queue_messages enable row level security;

-- Apps connected to the queue from outside the hub. Hub apps come from the
-- catalog and are not stored here.
create table if not exists public.queue_apps (
  id           text not null,
  user_id      text not null,
  name         text not null,
  url          text,
  description  text not null default '',
  capabilities text[] not null default '{}',
  callback_url text,
  last_seen_at timestamptz,
  created_at   timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.queue_apps enable row level security;

-- Keys an outside app uses to talk to the queue. sha256 of the secret only;
-- the plaintext is shown once at creation.
create table if not exists public.queue_app_keys (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  app_id      text not null,
  prefix      text not null,
  key_hash    text not null unique,
  created_at  timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at  timestamptz
);
create index if not exists queue_app_keys_live_idx on public.queue_app_keys (key_hash) where revoked_at is null;
alter table public.queue_app_keys enable row level security;

-- Every worker's heartbeat: what it can do, what it is running, its load.
create table if not exists public.queue_workers (
  id           text primary key,
  host         text not null default '',
  capabilities text[] not null default '{}',
  concurrency  integer not null default 1,
  running      integer not null default 0,
  version      text not null default '',
  metrics      jsonb not null default '{}'::jsonb,
  started_at   timestamptz not null default now(),
  seen_at      timestamptz not null default now()
);
alter table public.queue_workers enable row level security;

-- In-app notifications: a notable discovery, a task that needs the owner, a failure.
create table if not exists public.queue_notifications (
  id       uuid primary key default gen_random_uuid(),
  user_id  text not null,
  task_id  uuid references public.queue_tasks(id) on delete cascade,
  title    text not null,
  body     text not null default '',
  link     text,
  read     boolean not null default false,
  at       timestamptz not null default now()
);
create index if not exists queue_notifications_user_idx on public.queue_notifications (user_id, at desc);
alter table public.queue_notifications enable row level security;

-- ---------------------------------------------------------------------------
-- The claim. Exactly one worker gets a given task, even with many workers
-- polling at once: SKIP LOCKED makes a row another transaction is claiming
-- invisible instead of making us wait for it.
--
-- Claimable = due (next_run_at <= now) AND (unlocked OR its lease expired —
-- a crashed worker's task comes back by itself) AND every dependency
-- completed AND the worker has every capability it needs AND its executor is
-- not one the worker is already running at its limit.
-- ---------------------------------------------------------------------------
create or replace function public.queue_claim(
  p_worker text,
  p_caps text[],
  p_lease_seconds integer,
  p_skip_executors text[] default '{}'
) returns setof public.queue_tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  picked public.queue_tasks;
begin
  select t.* into picked
    from public.queue_tasks t
   where t.status in ('queued','scheduled','running')
     and (t.next_run_at is null or t.next_run_at <= now())
     and (t.lock_until is null or t.lock_until < now())
     and t.needs <@ p_caps
     and not (t.executor = any(p_skip_executors))
     and not exists (
       select 1 from public.queue_tasks d
        where d.id = any(t.depends_on) and d.status <> 'completed'
     )
   order by t.priority desc, t.next_run_at nulls first, t.created_at
   for update skip locked
   limit 1;

  if not found then
    return;
  end if;

  update public.queue_tasks
     set status = 'running',
         locked_by = p_worker,
         lock_until = now() + make_interval(secs => p_lease_seconds),
         attempts = attempts + 1,
         last_activity_at = now(),
         updated_at = now()
   where id = picked.id
  returning * into picked;

  return next picked;
end;
$$;

-- A worker still busy on a long step extends its lease. Returns false when the
-- lease was lost (expired and taken) or the owner paused/cancelled the task —
-- the worker then aborts the step.
create or replace function public.queue_renew(
  p_task uuid,
  p_worker text,
  p_lease_seconds integer
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update public.queue_tasks
     set lock_until = now() + make_interval(secs => p_lease_seconds),
         last_activity_at = now()
   where id = p_task
     and locked_by = p_worker
     and status = 'running';
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

revoke all on function public.queue_claim(text, text[], integer, text[]) from public, anon, authenticated;
revoke all on function public.queue_renew(uuid, text, integer) from public, anon, authenticated;

-- updated_at on findings
create or replace function public.queue_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists queue_findings_touch on public.queue_findings;
create trigger queue_findings_touch before update on public.queue_findings
  for each row execute function public.queue_touch();


-- ####################################################################
-- MIGRATION: 20261125100000_queue_247_chat.sql
-- ####################################################################

-- 24/7 Queue chat: reference pictures and the model that answered.
--
-- attachments  [{ key, name }] — pictures the owner attached to a message,
--              stored in the private `queue-247` bucket under refs/<uid>/…
-- model        the model id that wrote a Jarvis reply ("" / null = offline)
alter table public.queue_messages add column if not exists attachments jsonb not null default '[]'::jsonb;
alter table public.queue_messages add column if not exists model text;


-- ####################################################################
-- MIGRATION: 20261130100000_folders_in_memory.sql
-- ####################################################################

-- ============================================================================
-- Jarvis memory: plain-question word search, and Folders mirrored into memory.
--
-- 1. jarvis_search's word half used websearch_to_tsquery, which ANDs every
--    word, so "open source photoshop alternative I saved" matched nothing.
--    It now scores each word by how rare it is (idf) and keeps the strong
--    matches only, so the meaning half is not drowned in weak word hits.
-- 2. Folders live in app_state ('recall:v1'), which search_memory never read.
--    A trigger mirrors each item into jarvis_memories as source 'note' with
--    external_id 'recall:<item id>', on every save from any device. Folders is
--    the source of truth; these rows are a disposable mirror.
--    Never mirrored: logins, password, secret, every field but the web
--    address, attachments and profile notes. Key-shaped text is masked.
-- 3. The ivfflat index stays gone: an exact scan is right for a few thousand
--    rows. Never refill this table with code chunks (it reached 366 MB and
--    23-second searches, so every search timed out).
--
-- Additive and idempotent: safe to run twice.
-- ============================================================================

drop index if exists public.jarvis_memories_embedding_idx;

create or replace function public.jarvis_search(
  p_user uuid, p_profile text, p_embedding vector(1536),
  p_query text, p_k int default 10, p_sources text[] default null
)
returns table (
  id uuid, source text, title text, content text, origin text,
  captured_at timestamptz, vector_rank int, word_rank int
)
language plpgsql stable security invoker as $$
#variable_conflict use_column
begin
  return query
  with by_vector as (
    select t.id, row_number() over (order by t.dist) as rk
    from (
      select m.id, m.embedding <=> p_embedding as dist
      from public.jarvis_memories m
      where m.user_id = p_user
        and m.profile_id = p_profile
        and (p_sources is null or m.source = any (p_sources))
        and p_embedding is not null
        and m.embedding is not null
      order by m.embedding <=> p_embedding
      limit p_k
    ) t
  ),
  lexemes as (
    -- Filler typed around a question says nothing about the answer.
    select l, quote_literal(l)::tsquery as q
    from unnest(tsvector_to_array(to_tsvector('english', coalesce(p_query, '')))) l
    where l not in ('save', 'find', 'found', 'show', 'tell', 'thing', 'someth', 'anyth', 'look',
                    'store', 'know', 'pleas', 'use', 'want', 'need', 'get', 'got', 'folder', 'jarvi')
    limit 24
  ),
  matches as (
    select m.id, lx.l,
           ts_rank('{0.1,0.2,0.5,1.0}'::real[], m.tsv, lx.q, 1) as r,
           count(*) over (partition by lx.l) as df
    from lexemes lx
    join public.jarvis_memories m on m.tsv @@ lx.q
    where m.user_id = p_user
      and m.profile_id = p_profile
      and (p_sources is null or m.source = any (p_sources))
  ),
  total as (
    select greatest(count(*), 1)::float8 as n
    from public.jarvis_memories m
    where m.user_id = p_user and m.profile_id = p_profile
  ),
  scored as (
    select x.id, sum(x.r * ln(1 + t.n / x.df)) as score
    from matches x cross join total t
    group by x.id
  ),
  strong as (
    select s.id, s.score, max(s.score) over () as best from scored s
  ),
  by_words as (
    select t.id, row_number() over (order by t.score desc) as rk
    from (
      select s.id, s.score from strong s
      where s.score >= s.best * 0.35
      order by s.score desc
      limit p_k
    ) t
  ),
  hits as (
    select by_vector.id from by_vector
    union
    select by_words.id from by_words
  )
  select m.id, m.source, m.title, m.content, m.origin, m.captured_at,
         coalesce(v.rk, 0)::int as vector_rank,
         coalesce(w.rk, 0)::int as word_rank
  from hits h
  join public.jarvis_memories m on m.id = h.id
  left join by_vector v on v.id = h.id
  left join by_words w on w.id = h.id;
end
$$;

-- ----- Folders -> memory ----------------------------------------------------

create or replace function public.mirror_folders_to_memory(p_user uuid, p_data jsonb)
returns int language plpgsql security invoker set search_path = public, extensions as $$
declare changed int;
begin
  if jsonb_typeof(p_data->'items') is distinct from 'array'
     or jsonb_typeof(p_data->'folders') is distinct from 'array' then
    return 0;
  end if;

  with recursive folders as (
    select f->>'id' as id, f->>'name' as name, nullif(f->>'parentId', '') as parent
    from jsonb_array_elements(p_data->'folders') f
  ),
  paths as (
    select f.id, f.name as path, 1 as depth
    from folders f
    where f.parent is null or not exists (select 1 from folders p where p.id = f.parent)
    union all
    select c.id, p.path || ' › ' || c.name, p.depth + 1
    from folders c join paths p on c.parent = p.id
    where p.depth < 32
  ),
  raw as (
    select distinct on (i->>'id')
      i->>'id' as id,
      i->>'title' as title,
      coalesce(i->>'kind', 'item') as kind,
      i->>'folderId' as fid,
      coalesce(i->>'body', '') as body,
      coalesce(i->>'summary', '') as summary,
      coalesce(i->>'extract', '') as extract,
      -- A login inside a web address (https://user:pass@host) is dropped.
      regexp_replace(coalesce(nullif(i->>'url', ''), i->'fields'->>'url', ''), '//[^/@]*@', '//') as url,
      case when jsonb_typeof(i->'tags') = 'array'
           then array(select jsonb_array_elements_text(i->'tags')) else '{}'::text[] end as tags,
      case when (i->>'createdAt') ~ '^\d{4}-\d{2}-\d{2}T'
           then (i->>'createdAt')::timestamptz else now() end as created
    from jsonb_array_elements(p_data->'items') i
    where coalesce(i->>'id', '') <> ''
      and coalesce(i->>'kind', '') <> 'credential'
      and coalesce(i->>'profileId', '') = ''
  ),
  src as (
    select r.id, r.kind, r.tags, r.created,
      coalesce(p.path, 'Unfiled') as path,
      left(coalesce(nullif(trim(r.title), ''), 'Untitled'), 300) as title,
      left(
        regexp_replace(
          concat_ws(E'\n',
            'Saved in Folders: ' || coalesce(p.path, 'Unfiled') || ' (' || r.kind || ')',
            nullif(r.url, ''),
            case when r.summary not in ('', 'Website', r.url)
                  and position(left(r.summary, 60) in r.body) = 0 then r.summary end,
            nullif(left(r.body, 6000), ''),
            nullif(left(r.extract, 6000), ''),
            case when cardinality(r.tags) > 0 then 'Tags: ' || array_to_string(r.tags, ', ') end),
          '(sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|sbp_[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{16}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_.-]+|(password|passwd|api[ _-]?key|secret)\s*[:=]\s*\S+)',
          '[hidden]', 'gi'),
        12000) as content
    from raw r left join paths p on p.id = r.fid
  ),
  gone as (
    delete from public.jarvis_memories m
    where m.user_id = p_user and m.source = 'note' and m.external_id like 'recall:%'
      and not exists (select 1 from src where 'recall:' || src.id = m.external_id)
    returning 1
  ),
  written as (
    insert into public.jarvis_memories
      (user_id, profile_id, source, title, content, origin, tags, meta, external_id, embedding, captured_at, updated_at)
    select p_user, 'owner', 'note', s.title, s.content, 'Folders › ' || s.path, s.tags,
           jsonb_build_object('folderItem', s.id, 'path', s.path, 'kind', s.kind),
           'recall:' || s.id, null, s.created, now()
    from src s
    left join public.jarvis_memories e
      on e.user_id = p_user and e.source = 'note' and e.external_id = 'recall:' || s.id
    where e.id is null or e.title is distinct from s.title or e.content is distinct from s.content
    on conflict (user_id, source, external_id)
    do update set title = excluded.title, content = excluded.content, origin = excluded.origin,
                  tags = excluded.tags, meta = excluded.meta, embedding = null, updated_at = now()
    returning 1
  )
  select (select count(*) from written) + (select count(*) from gone) into changed;
  return changed;
end $$;

revoke all on function public.mirror_folders_to_memory(uuid, jsonb) from public, anon;
grant execute on function public.mirror_folders_to_memory(uuid, jsonb) to authenticated, service_role;

create or replace function public.app_state_folders_to_memory()
returns trigger language plpgsql security invoker set search_path = public, extensions as $$
begin
  begin
    perform public.mirror_folders_to_memory(new.user_id, new.data);
  exception when others then
    -- Saving a folder must never fail because the mirror did.
    raise warning 'folders mirror skipped: %', sqlerrm;
  end;
  return new;
end $$;

drop trigger if exists app_state_folders_mirror on public.app_state;
create trigger app_state_folders_mirror
  after insert or update of data on public.app_state
  for each row when (new.key = 'recall:v1')
  execute function public.app_state_folders_to_memory();

-- Backfill what is already saved.
select public.mirror_folders_to_memory(user_id, data) from public.app_state where key = 'recall:v1';


-- ####################################################################
-- MIGRATION: 20261202000000_cook_connect_platform.sql
-- ####################################################################

-- Cook Connect — the platform upgrade (plan: docs/superpowers/plans/cook-connect-platform-upgrade.md).
--
-- Additive only. New columns (nullable or defaulted) on existing tables, new
-- tables, new indexes and new policies. Existing rows keep every value; the one
-- row update fills the new `search` column. The only things dropped are the
-- recipes read policy and the activity kind check, each recreated right after
-- with a wider rule. Safe to run twice.
--
-- What it adds:
--   recipes        cuisine, course, difficulty, methods, diets, collections,
--                  nutrition, equipment, substitutions, notes, video, status,
--                  house flag, rating/made/save counters and a search vector
--   profiles       favourite cuisines
--   staff          who may run the admin panel (service role writes it)
--   settings       homepage + AI + grocery switches the admin panel edits
--   featured_slots Meal of the Day, the daily breakfast/lunch/dinner/dessert,
--                  featured recipes and featured cooks
--   occasions      holidays and celebrations, with their recipes
--   cookbook_items a cookbook can hold anyone's recipe, in order
--   recipe_reviews ratings, comments, tips and modifications
--   made_this      "I made this" photos linked to the original recipe
--   challenges     community cooking challenges
--   shopping_lists + shopping_list_items, staples, preferences,
--   grocery_handoffs (links out to Instacart or the next provider)
--   api_failures   failed outside calls, for the admin panel

-- ── Staff and the helper every policy below uses ──────────────────

create table if not exists cook.staff (
  user_id    uuid primary key references cook.profiles(id) on delete cascade,
  role       text not null default 'editor' check (role in ('admin','editor')),
  created_at timestamptz not null default now()
);
alter table cook.staff enable row level security;
drop policy if exists staff_read on cook.staff;
create policy staff_read on cook.staff for select using (true);
-- No insert/update/delete policy: only the service role (the admin API route,
-- after checking the hub owner) can change who is staff. A profile row is
-- self-editable, which is why the role does not live there.

create or replace function cook.is_staff()
returns boolean
language sql stable security definer set search_path = cook, public
as $$ select exists (select 1 from cook.staff where user_id = auth.uid()) $$;
grant execute on function cook.is_staff() to anon, authenticated;

-- ── Recipes: the structured fields discovery and shopping need ────

alter table cook.recipes add column if not exists cuisine       text;
alter table cook.recipes add column if not exists course        text;
alter table cook.recipes add column if not exists difficulty    text;
alter table cook.recipes add column if not exists methods       text[] not null default '{}';
alter table cook.recipes add column if not exists diets         text[] not null default '{}';
alter table cook.recipes add column if not exists collections   text[] not null default '{}';
alter table cook.recipes add column if not exists nutrition     jsonb;
alter table cook.recipes add column if not exists equipment     text[] not null default '{}';
alter table cook.recipes add column if not exists substitutions jsonb not null default '[]'::jsonb;
alter table cook.recipes add column if not exists notes         text;
alter table cook.recipes add column if not exists video_url     text;
alter table cook.recipes add column if not exists source_url    text;
alter table cook.recipes add column if not exists status        text not null default 'published';
alter table cook.recipes add column if not exists is_house      boolean not null default false;
alter table cook.recipes add column if not exists rating_avg    numeric(3,2) not null default 0;
alter table cook.recipes add column if not exists rating_count  integer not null default 0;
alter table cook.recipes add column if not exists made_count    integer not null default 0;
alter table cook.recipes add column if not exists save_count    integer not null default 0;
alter table cook.recipes add column if not exists search        tsvector;

do $$ begin
  alter table cook.recipes add constraint recipes_difficulty_check
    check (difficulty is null or difficulty in ('easy','medium','hard'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table cook.recipes add constraint recipes_status_check
    check (status in ('published','hidden','removed'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table cook.recipes add constraint recipes_course_check
    check (course is null or course in
      ('breakfast','lunch','dinner','appetizer','side','dessert','snack','drink','main'));
exception when duplicate_object then null; end $$;

-- The search vector is kept by a trigger rather than a generated column,
-- because array_to_string is not immutable and generated columns need that.
create or replace function cook.recipes_search_refresh()
returns trigger language plpgsql as $$
begin
  new.search :=
       setweight(to_tsvector('english', coalesce(new.title, '')), 'A')
    || setweight(to_tsvector('english', coalesce(new.cuisine, '') || ' ' || coalesce(new.course, '')
         || ' ' || array_to_string(new.tags, ' ') || ' ' || array_to_string(new.diets, ' ')
         || ' ' || array_to_string(new.methods, ' ') || ' ' || array_to_string(new.collections, ' ')), 'B')
    || setweight(to_tsvector('english', coalesce(
         (select string_agg(i->>'name', ' ') from jsonb_array_elements(
            case when jsonb_typeof(new.ingredients) = 'array' then new.ingredients else '[]'::jsonb end) i), '')), 'B')
    || setweight(to_tsvector('english', coalesce(new.description, '')), 'C');
  return new;
end $$;

drop trigger if exists recipes_search_refresh on cook.recipes;
create trigger recipes_search_refresh
  before insert or update of title, description, cuisine, course, tags, diets, methods, collections, ingredients
  on cook.recipes for each row execute function cook.recipes_search_refresh();

-- Fill the vector for every recipe that already exists (touches only `search`
-- through the trigger; the listed columns are rewritten with their own value).
update cook.recipes set title = title where search is null;

create index if not exists recipes_search_idx      on cook.recipes using gin (search);
create index if not exists recipes_collections_idx on cook.recipes using gin (collections);
create index if not exists recipes_diets_idx       on cook.recipes using gin (diets);
create index if not exists recipes_course_idx      on cook.recipes (course);
create index if not exists recipes_cuisine_idx     on cook.recipes (cuisine);
create index if not exists recipes_created_idx     on cook.recipes (created_at desc);
create index if not exists recipes_author_idx      on cook.recipes (author_id);

-- Hidden or removed recipes disappear for everyone but their owner and staff.
drop policy if exists recipes_read on cook.recipes;
create policy recipes_read on cook.recipes for select using (
  exists (
    select 1 from cook.cookbooks c
    where c.id = recipes.cookbook_id
      and (
        c.owner_id = auth.uid()
        or cook.is_staff()
        or (
          recipes.status = 'published'
          and (
            c.privacy = 'public'
            or exists (
              select 1 from cook.cookbook_shares s
              where s.cookbook_id = c.id and s.shared_with_user_id = auth.uid()
                and (s.expires_at is null or s.expires_at > now())
            )
          )
        )
      )
  )
);

-- Staff can moderate (hide, feature, tag) any recipe; owners keep their rights.
drop policy if exists recipes_staff_update on cook.recipes;
create policy recipes_staff_update on cook.recipes for update using (cook.is_staff());

alter table cook.profiles add column if not exists favorite_cuisines text[] not null default '{}';

-- ── Settings the admin panel edits ────────────────────────────────

create table if not exists cook.settings (
  key        text primary key,
  value      jsonb not null,
  updated_by uuid references cook.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table cook.settings enable row level security;
drop policy if exists settings_read on cook.settings;
create policy settings_read on cook.settings for select using (true);
drop policy if exists settings_write on cook.settings;
create policy settings_write on cook.settings for all using (cook.is_staff()) with check (cook.is_staff());

insert into cook.settings (key, value) values
  ('meal_of_day', '{"mode":"auto","weights":{"rating":0.45,"season":0.3,"activity":0.25}}'),
  ('ai',          '{"assistant":true,"photo_to_recipe":true,"importer":true,"menus":true}'),
  ('grocery',     '{"provider":"instacart","enabled":true}')
on conflict (key) do nothing;

-- ── Featured slots: Meal of the Day and friends ───────────────────

create table if not exists cook.featured_slots (
  id         uuid primary key default gen_random_uuid(),
  slot       text not null check (slot in
               ('meal_of_day','breakfast','lunch','dinner','dessert','featured','featured_cook')),
  recipe_id  uuid references cook.recipes(id) on delete cascade,
  profile_id uuid references cook.profiles(id) on delete cascade,
  for_date   date,
  position   integer not null default 0,
  note       text,
  created_by uuid references cook.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (recipe_id is not null or profile_id is not null)
);
create unique index if not exists featured_slots_daily_unique on cook.featured_slots (slot, for_date)
  where for_date is not null;
create index if not exists featured_slots_slot_idx on cook.featured_slots (slot, for_date desc, position);
alter table cook.featured_slots enable row level security;
drop policy if exists featured_slots_read on cook.featured_slots;
create policy featured_slots_read on cook.featured_slots for select using (true);
drop policy if exists featured_slots_write on cook.featured_slots;
create policy featured_slots_write on cook.featured_slots for all using (cook.is_staff()) with check (cook.is_staff());

-- ── Holidays and occasions ────────────────────────────────────────

create table if not exists cook.occasions (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9-]{2,48}$'),
  name       text not null,
  blurb      text,
  hero_url   text,
  -- How the next date is worked out: a fixed month/day, a named rule
  -- ('thanksgiving','easter','mothers-day','fathers-day','super-bowl'), or
  -- 'evergreen' for occasions with no date (birthdays, gatherings).
  date_rule  text not null default 'fixed',
  month      integer check (month between 1 and 12),
  day        integer check (day between 1 and 31),
  accent     text,
  position   integer not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);
alter table cook.occasions enable row level security;
drop policy if exists occasions_read on cook.occasions;
create policy occasions_read on cook.occasions for select using (is_active or cook.is_staff());
drop policy if exists occasions_write on cook.occasions;
create policy occasions_write on cook.occasions for all using (cook.is_staff()) with check (cook.is_staff());

create table if not exists cook.occasion_recipes (
  occasion_id uuid not null references cook.occasions(id) on delete cascade,
  recipe_id   uuid not null references cook.recipes(id) on delete cascade,
  course      text not null default 'main' check (course in
                ('main','side','appetizer','dessert','drink','party','breakfast')),
  tradition   text not null default 'traditional' check (tradition in ('traditional','modern')),
  position    integer not null default 0,
  added_by    uuid references cook.profiles(id) on delete set null,
  -- Staff picks go live at once; a community submission waits for review.
  approved    boolean not null default false,
  created_at  timestamptz not null default now(),
  primary key (occasion_id, recipe_id)
);
create index if not exists occasion_recipes_recipe_idx on cook.occasion_recipes (recipe_id);
alter table cook.occasion_recipes enable row level security;
drop policy if exists occasion_recipes_read on cook.occasion_recipes;
create policy occasion_recipes_read on cook.occasion_recipes for select
  using (approved or added_by = auth.uid() or cook.is_staff());
drop policy if exists occasion_recipes_submit on cook.occasion_recipes;
create policy occasion_recipes_submit on cook.occasion_recipes for insert
  with check (added_by = auth.uid() and (approved = false or cook.is_staff()));
drop policy if exists occasion_recipes_staff on cook.occasion_recipes;
create policy occasion_recipes_staff on cook.occasion_recipes for update using (cook.is_staff());
drop policy if exists occasion_recipes_delete on cook.occasion_recipes;
create policy occasion_recipes_delete on cook.occasion_recipes for delete
  using (cook.is_staff() or (added_by = auth.uid() and approved = false));

-- ── Cookbooks that hold anyone's recipes ──────────────────────────

alter table cook.cookbooks add column if not exists position integer not null default 0;

create table if not exists cook.cookbook_items (
  id          uuid primary key default gen_random_uuid(),
  cookbook_id uuid not null references cook.cookbooks(id) on delete cascade,
  recipe_id   uuid not null references cook.recipes(id) on delete cascade,
  position    integer not null default 0,
  added_at    timestamptz not null default now(),
  unique (cookbook_id, recipe_id)
);
create index if not exists cookbook_items_book_idx on cook.cookbook_items (cookbook_id, position);
create index if not exists cookbook_items_recipe_idx on cook.cookbook_items (recipe_id);
alter table cook.cookbook_items enable row level security;
-- Readable whenever the cookbook is (the subquery runs under the cookbook's own policy).
drop policy if exists cookbook_items_read on cook.cookbook_items;
create policy cookbook_items_read on cook.cookbook_items for select
  using (exists (select 1 from cook.cookbooks c where c.id = cookbook_id));
drop policy if exists cookbook_items_write on cook.cookbook_items;
create policy cookbook_items_write on cook.cookbook_items for all
  using (exists (select 1 from cook.cookbooks c where c.id = cookbook_id and c.owner_id = auth.uid()))
  with check (exists (select 1 from cook.cookbooks c where c.id = cookbook_id and c.owner_id = auth.uid()));

-- ── Reviews, comments, tips ───────────────────────────────────────

create table if not exists cook.recipe_reviews (
  id         uuid primary key default gen_random_uuid(),
  recipe_id  uuid not null references cook.recipes(id) on delete cascade,
  user_id    uuid not null references cook.profiles(id) on delete cascade,
  kind       text not null default 'review' check (kind in ('review','tip','modification','question')),
  rating     smallint check (rating is null or rating between 1 and 5),
  body       text check (body is null or length(body) <= 4000),
  status     text not null default 'published' check (status in ('published','hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (rating is not null or (body is not null and length(trim(body)) > 0))
);
-- One star rating per person per recipe; comments and tips are unlimited.
create unique index if not exists recipe_reviews_one_rating on cook.recipe_reviews (recipe_id, user_id)
  where rating is not null;
create index if not exists recipe_reviews_recipe_idx on cook.recipe_reviews (recipe_id, created_at desc);
alter table cook.recipe_reviews enable row level security;
drop policy if exists reviews_read on cook.recipe_reviews;
create policy reviews_read on cook.recipe_reviews for select
  using (status = 'published' or user_id = auth.uid() or cook.is_staff());
drop policy if exists reviews_write on cook.recipe_reviews;
create policy reviews_write on cook.recipe_reviews for insert with check (user_id = auth.uid() and status = 'published');
drop policy if exists reviews_update on cook.recipe_reviews;
create policy reviews_update on cook.recipe_reviews for update
  using (user_id = auth.uid() or cook.is_staff());
drop policy if exists reviews_delete on cook.recipe_reviews;
create policy reviews_delete on cook.recipe_reviews for delete
  using (user_id = auth.uid() or cook.is_staff());

-- ── Cooking challenges ────────────────────────────────────────────

create table if not exists cook.challenges (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(title) between 2 and 120),
  blurb      text,
  hero_url   text,
  recipe_id  uuid references cook.recipes(id) on delete set null,
  starts_at  timestamptz not null default now(),
  ends_at    timestamptz,
  created_by uuid not null references cook.profiles(id) on delete cascade,
  status     text not null default 'published' check (status in ('published','hidden')),
  created_at timestamptz not null default now()
);
alter table cook.challenges enable row level security;
drop policy if exists challenges_read on cook.challenges;
create policy challenges_read on cook.challenges for select
  using (status = 'published' or created_by = auth.uid() or cook.is_staff());
drop policy if exists challenges_write on cook.challenges;
create policy challenges_write on cook.challenges for insert with check (created_by = auth.uid());
drop policy if exists challenges_update on cook.challenges;
create policy challenges_update on cook.challenges for update using (created_by = auth.uid() or cook.is_staff());
drop policy if exists challenges_delete on cook.challenges;
create policy challenges_delete on cook.challenges for delete using (created_by = auth.uid() or cook.is_staff());

-- ── Made This ─────────────────────────────────────────────────────

create table if not exists cook.made_this (
  id           uuid primary key default gen_random_uuid(),
  recipe_id    uuid not null references cook.recipes(id) on delete cascade,
  user_id      uuid not null references cook.profiles(id) on delete cascade,
  photo_url    text not null,
  caption      text check (caption is null or length(caption) <= 1000),
  changes      text check (changes is null or length(changes) <= 2000),
  rating       smallint check (rating is null or rating between 1 and 5),
  challenge_id uuid references cook.challenges(id) on delete set null,
  status       text not null default 'published' check (status in ('published','hidden')),
  created_at   timestamptz not null default now()
);
create index if not exists made_this_recipe_idx on cook.made_this (recipe_id, created_at desc);
create index if not exists made_this_user_idx on cook.made_this (user_id, created_at desc);
create index if not exists made_this_challenge_idx on cook.made_this (challenge_id) where challenge_id is not null;
alter table cook.made_this enable row level security;
drop policy if exists made_this_read on cook.made_this;
create policy made_this_read on cook.made_this for select
  using (status = 'published' or user_id = auth.uid() or cook.is_staff());
drop policy if exists made_this_write on cook.made_this;
create policy made_this_write on cook.made_this for insert with check (user_id = auth.uid() and status = 'published');
drop policy if exists made_this_update on cook.made_this;
create policy made_this_update on cook.made_this for update using (user_id = auth.uid() or cook.is_staff());
drop policy if exists made_this_delete on cook.made_this;
create policy made_this_delete on cook.made_this for delete using (user_id = auth.uid() or cook.is_staff());

-- ── Counters on the recipe, kept by triggers ──────────────────────
-- A reviewer cannot update someone else's recipe row, so these run as definer.

create or replace function cook.recipe_counters_refresh(rid uuid)
returns void language sql security definer set search_path = cook, public as $$
  update cook.recipes r set
    rating_avg   = coalesce((select round(avg(rating)::numeric, 2) from cook.recipe_reviews
                             where recipe_id = rid and rating is not null and status = 'published'), 0),
    rating_count = (select count(*) from cook.recipe_reviews
                    where recipe_id = rid and rating is not null and status = 'published'),
    made_count   = (select count(*) from cook.made_this where recipe_id = rid and status = 'published'),
    save_count   = (select count(*) from cook.cookbook_items where recipe_id = rid)
  where r.id = rid;
$$;

create or replace function cook.recipe_counters_trigger()
returns trigger language plpgsql security definer set search_path = cook, public as $$
begin
  perform cook.recipe_counters_refresh(coalesce(new.recipe_id, old.recipe_id));
  return null;
end $$;

drop trigger if exists reviews_counters on cook.recipe_reviews;
create trigger reviews_counters after insert or update or delete on cook.recipe_reviews
  for each row execute function cook.recipe_counters_trigger();
drop trigger if exists made_this_counters on cook.made_this;
create trigger made_this_counters after insert or update or delete on cook.made_this
  for each row execute function cook.recipe_counters_trigger();
drop trigger if exists cookbook_items_counters on cook.cookbook_items;
create trigger cookbook_items_counters after insert or delete on cook.cookbook_items
  for each row execute function cook.recipe_counters_trigger();

-- ── Shopping ──────────────────────────────────────────────────────

create table if not exists cook.shopping_lists (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references cook.profiles(id) on delete cascade,
  title       text not null default 'Shopping list',
  status      text not null default 'active' check (status in ('active','saved','done')),
  -- The recipes this list was built from, with the servings chosen for each.
  recipes     jsonb not null default '[]'::jsonb,
  occasion_id uuid references cook.occasions(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists shopping_lists_owner_idx on cook.shopping_lists (owner_id, updated_at desc);
alter table cook.shopping_lists enable row level security;
drop policy if exists shopping_lists_own on cook.shopping_lists;
create policy shopping_lists_own on cook.shopping_lists for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create table if not exists cook.shopping_list_items (
  id            uuid primary key default gen_random_uuid(),
  list_id       uuid not null references cook.shopping_lists(id) on delete cascade,
  name          text not null check (length(name) between 1 and 200),
  key           text not null,
  quantity      numeric,
  unit          text,
  display       text not null default '',
  -- [{quantity, unit}] in the provider's own units, worked out when the list was built.
  measurements  jsonb not null default '[]'::jsonb,
  recipe_ids    uuid[] not null default '{}',
  recipe_titles text[] not null default '{}',
  manual        boolean not null default false,
  checked       boolean not null default false,
  position      integer not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists shopping_list_items_list_idx on cook.shopping_list_items (list_id, position);
alter table cook.shopping_list_items enable row level security;
drop policy if exists shopping_list_items_own on cook.shopping_list_items;
create policy shopping_list_items_own on cook.shopping_list_items for all
  using (exists (select 1 from cook.shopping_lists l where l.id = list_id and l.owner_id = auth.uid()))
  with check (exists (select 1 from cook.shopping_lists l where l.id = list_id and l.owner_id = auth.uid()));

-- Things this person usually has, so the "already have?" checklist comes pre-ticked.
-- Optional and never required: this is not a pantry inventory.
create table if not exists cook.staples (
  user_id    uuid not null references cook.profiles(id) on delete cascade,
  key        text not null,
  name       text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table cook.staples enable row level security;
drop policy if exists staples_own on cook.staples;
create policy staples_own on cook.staples for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists cook.preferences (
  user_id          uuid primary key references cook.profiles(id) on delete cascade,
  diets            text[] not null default '{}',
  postal_code      text check (postal_code is null or length(postal_code) <= 12),
  country_code     text not null default 'US' check (country_code in ('US','CA')),
  grocery_provider text,
  updated_at       timestamptz not null default now()
);
alter table cook.preferences enable row level security;
drop policy if exists preferences_own on cook.preferences;
create policy preferences_own on cook.preferences for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Each time a list is sent to a grocery provider: which one, and the link it gave back.
create table if not exists cook.grocery_handoffs (
  id         uuid primary key default gen_random_uuid(),
  list_id    uuid references cook.shopping_lists(id) on delete cascade,
  owner_id   uuid not null references cook.profiles(id) on delete cascade,
  provider   text not null,
  url        text not null,
  -- Fingerprint of the items sent, so an unchanged list reuses its link.
  items_hash text not null,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists grocery_handoffs_list_idx on cook.grocery_handoffs (list_id, created_at desc);
alter table cook.grocery_handoffs enable row level security;
drop policy if exists grocery_handoffs_own on cook.grocery_handoffs;
create policy grocery_handoffs_own on cook.grocery_handoffs for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ── Failed outside calls (written by the server, read by staff) ───

create table if not exists cook.api_failures (
  id         uuid primary key default gen_random_uuid(),
  provider   text not null,
  route      text not null,
  status     integer,
  message    text not null,
  user_id    uuid,
  created_at timestamptz not null default now()
);
create index if not exists api_failures_created_idx on cook.api_failures (created_at desc);
alter table cook.api_failures enable row level security;
drop policy if exists api_failures_read on cook.api_failures;
create policy api_failures_read on cook.api_failures for select using (cook.is_staff());

-- ── Activity can now say more ─────────────────────────────────────

alter table cook.activity drop constraint if exists activity_kind_check;
alter table cook.activity add constraint activity_kind_check check (kind in
  ('cookbook_published','cookbook_saved','recipe_added','match_won','followed',
   'made_this','reviewed','challenge_created','recipe_saved'));

-- ── Media: one folder per person ──────────────────────────────────
-- The older `recipe-images` bucket lets any signed-in user overwrite any file.
-- New uploads (covers, Made This photos, videos) go here instead, where the
-- first folder of the path must be the uploader's own id.

insert into storage.buckets (id, name, public, file_size_limit)
values ('cook-media', 'cook-media', true, 52428800)
on conflict (id) do nothing;

drop policy if exists cook_media_read on storage.objects;
create policy cook_media_read on storage.objects for select using (bucket_id = 'cook-media');
drop policy if exists cook_media_write on storage.objects;
create policy cook_media_write on storage.objects for insert to authenticated
  with check (bucket_id = 'cook-media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists cook_media_update on storage.objects;
create policy cook_media_update on storage.objects for update to authenticated
  using (bucket_id = 'cook-media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists cook_media_delete on storage.objects;
create policy cook_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'cook-media' and (storage.foldername(name))[1] = auth.uid()::text);

grant select, insert, update, delete on all tables in schema cook to authenticated;
grant select on all tables in schema cook to anon;


-- ####################################################################
-- MIGRATION: 20261207000000_bills_payments.sql
-- ####################################################################

-- ---------------------------------------------------------------------------
-- Bills, properly: a payment is a ROW, never a date that has passed.
--
-- The Bills tab kept "paid" as a map in one JSON blob in the browser. That is
-- fine for a tick the owner makes themselves, and useless for the thing they
-- asked for next: a bank transaction proving a bill was paid. A server cannot
-- safely write into a last-write-wins blob, and a blob cannot hold a foreign
-- key to the transaction that is the evidence.
--
-- So payments become their own table, and the rule the owner stated — NEVER
-- mark a bill paid because its date arrived — is enforced by the schema rather
-- than by remembering it:
--
--   · `source` is 'transaction' or 'user'. There is no third value, and in
--     particular no 'scheduled'. Nothing can write a payment for a reason
--     other than evidence or a person.
--   · a 'transaction' payment MUST carry txn_id (the check below). A matcher
--     that loses its evidence cannot record the conclusion.
--   · one payment per occurrence, not per bill: October's rent being paid says
--     nothing about November's.
--
-- Bills themselves are mirrored into finance_bills so that payment rows have
-- a real bill to point at. The mirror is keyed by `source_ref` — the id the
-- browser's bills module uses — because most of the owner's bills are DERIVED
-- from rows in the Profiles app and have no identity of their own anywhere
-- else. That is what makes a proper relationship possible for a bill nobody
-- ever typed.
-- ---------------------------------------------------------------------------

-- ----- finance_bills: enough to be the mirror -------------------------------

alter table public.finance_bills
  -- The browser's id for this bill: "bill_ab12" (typed) or "profiles:item_7"
  -- (read out of a profile). Stable, so a payment made last month still
  -- belongs to the same bill after the profile row is edited.
  add column if not exists source_ref text,
  -- 'typed' = entered on the Bills tab · 'profiles' = derived from a profile.
  -- Distinct from `origin`, which is about who NOTICED the bill (the owner or
  -- the detector), not where it is stored.
  add column if not exists bill_source text not null default 'typed'
    check (bill_source in ('typed', 'profiles')),
  add column if not exists profile_id text,
  add column if not exists profile_name text,
  add column if not exists owner_profile_id text,
  add column if not exists owner_profile_name text,
  -- "My Businesses › Northside Prints › DTF Printer".
  add column if not exists where_path text,
  -- Who the owner actually pays: "Duke Energy", "Spectrum", "my landlord".
  -- payee already exists on this table; this says what KIND it is, which is
  -- what lets the UI offer the right way to connect it.
  add column if not exists payee_kind text
    check (payee_kind is null or payee_kind in (
      'electric', 'gas', 'water', 'internet', 'phone', 'tv',
      'rent', 'mortgage', 'card', 'loan', 'insurance',
      'subscription', 'tax', 'childcare', 'other'
    )),
  -- The bank connection the owner expects this bill to be paid FROM. Lets the
  -- matcher look at one account instead of every charge they have ever made,
  -- and lets the UI say "watching your Chase card for this".
  add column if not exists provider_connection_id uuid
    references public.finance_connections (id) on delete set null,
  -- Set when the owner has agreed that this bill may be marked paid by a
  -- matched transaction. Off by default: consent is per bill, not per bank.
  add column if not exists auto_paid_allowed boolean not null default false;

-- One mirror row per browser bill. Partial, because bills created directly on
-- the server (none today, but the form posts here) carry no source_ref.
create unique index if not exists finance_bills_source_ref_idx
  on public.finance_bills (user_id, source_ref)
  where source_ref is not null;

-- ----- finance_bill_payments ------------------------------------------------

create table if not exists public.finance_bill_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  bill_id uuid not null references public.finance_bills (id) on delete cascade,
  -- The occurrence this pays: the day the bill was due, not the day it was
  -- paid. A plain date, same convention as every date in this feature.
  due date not null,
  /**
   * What proved it.
   *
   * 'transaction' — a charge from the bank matched this occurrence.
   * 'user'        — the owner ticked it, or told Jarvis they had paid it.
   *
   * There is deliberately no value meaning "the date came and went".
   */
  source text not null check (source in ('transaction', 'user')),
  txn_id uuid references public.finance_txns (id) on delete set null,
  amount numeric(14, 2),
  currency text not null default 'USD',
  paid_on date,
  paid_at timestamptz not null default now(),
  -- Why, in words, for the row the UI shows under an auto-marked bill.
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The rule, as a constraint: a payment claiming bank evidence must carry it.
  constraint finance_bill_payments_evidence
    check (source <> 'transaction' or txn_id is not null)
);

-- One payment per occurrence. An upsert on this is how the matcher stays
-- idempotent across re-syncs: the same charge found twice updates one row.
create unique index if not exists finance_bill_payments_occurrence_idx
  on public.finance_bill_payments (bill_id, due);

create index if not exists finance_bill_payments_user_idx
  on public.finance_bill_payments (user_id, due desc);

-- A charge pays at most one occurrence, so a txn cannot be the evidence twice.
create unique index if not exists finance_bill_payments_txn_idx
  on public.finance_bill_payments (txn_id)
  where txn_id is not null;

alter table public.finance_bill_payments enable row level security;

-- Same shape as every other policy in this feature: the row is yours or it
-- does not exist to you. The feature never uses the service role, so this is
-- the whole protection, not a second layer.
drop policy if exists finance_bill_payments_owner on public.finance_bill_payments;
create policy finance_bill_payments_owner on public.finance_bill_payments
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

comment on table public.finance_bill_payments is
  'One row per bill occurrence that was actually paid. source=transaction requires txn_id as evidence; nothing may write a payment because a due date passed.';


-- ####################################################################
-- MIGRATION: 20261213000000_gods_army_accounts.sql
-- ####################################################################

-- God's Army — player accounts, roles, plan, and the event log behind the
-- owner's dashboard.
--
-- One row per signed-in player. The player's whole game record (owned items,
-- squads, friends, crew, stats) is the `profile` jsonb — the same shape the
-- game has always saved (src/lib/gods-army/profile.ts) — plus a few columns
-- pulled out of it so the owner's dashboard can sort and total without
-- unpacking every blob.
--
-- Who may touch what:
--   · A player reads, creates and updates ONLY their own row (RLS below), and
--     the player-facing routes use the player's own session, so RLS is the
--     real gate there, not a courtesy.
--   · `role` and `plan` are not writable with the player's session at all —
--     column privileges leave them out — so nobody makes themself the owner or
--     grants themself a plan with the public anon key. Only the server (service
--     role) sets them, from the owner's dashboard.
--   · The owner's dashboard reads every row with the service role, after the
--     route has checked the caller is an owner (src/lib/gods-army/server/access.ts).
--
-- There are no prices anywhere. `plan` is scaffolding: every plan is entitled
-- to everything while billing is off (src/lib/gods-army/plan.ts).
--
-- Safe to run twice.

create table if not exists public.gods_army_players (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  handle text not null default 'Recruit',
  callsign text not null default '',
  role text not null default 'player' check (role in ('player', 'owner')),
  plan text not null default 'free' check (plan in ('free', 'supporter')),
  faith integer not null default 0 check (faith >= 0),
  matches integer not null default 0 check (matches >= 0),
  wins integer not null default 0 check (wins >= 0),
  kills integer not null default 0 check (kills >= 0),
  rank text not null default 'Recruit',
  profile jsonb not null default '{}'::jsonb,
  welcomed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists gods_army_players_updated_idx on public.gods_army_players (updated_at desc);
create index if not exists gods_army_players_handle_idx on public.gods_army_players (lower(handle));

-- What happened, for the owner's totals: rooms opened, matches finished,
-- crew invites sent. Players append their own; nobody but the server reads.
create table if not exists public.gods_army_events (
  id bigserial primary key,
  user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('signup', 'match', 'room_opened', 'invite_sent', 'reset')),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists gods_army_events_kind_idx on public.gods_army_events (kind, created_at desc);
create index if not exists gods_army_events_user_idx on public.gods_army_events (user_id, created_at desc);

alter table public.gods_army_players enable row level security;
alter table public.gods_army_events enable row level security;

-- A player reads their own row.
drop policy if exists gods_army_players_own_read on public.gods_army_players;
create policy gods_army_players_own_read on public.gods_army_players
  for select to authenticated
  using (user_id = auth.uid());

-- A player creates their own row (once — user_id is the primary key).
drop policy if exists gods_army_players_own_insert on public.gods_army_players;
create policy gods_army_players_own_insert on public.gods_army_players
  for insert to authenticated
  with check (user_id = auth.uid());

-- A player updates their own row, and cannot move it to someone else.
drop policy if exists gods_army_players_own_update on public.gods_army_players;
create policy gods_army_players_own_update on public.gods_army_players
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- No delete policy: resetting a record is the owner's, through the server.

-- Column privileges: the player's session may write the game record, never
-- role, plan or welcomed_at. (RLS decides WHICH row; these decide WHICH columns.)
revoke insert, update on public.gods_army_players from anon, authenticated;
grant select on public.gods_army_players to authenticated;
grant insert (user_id, email, handle, callsign, faith, matches, wins, kills, rank, profile, updated_at)
  on public.gods_army_players to authenticated;
grant update (email, handle, callsign, faith, matches, wins, kills, rank, profile, updated_at)
  on public.gods_army_players to authenticated;

-- A player appends their own events; reading them is the server's.
drop policy if exists gods_army_events_own_insert on public.gods_army_events;
create policy gods_army_events_own_insert on public.gods_army_events
  for insert to authenticated
  with check (user_id = auth.uid() and kind in ('match', 'room_opened', 'invite_sent'));

revoke all on public.gods_army_events from anon, authenticated;
grant insert (user_id, kind, data) on public.gods_army_events to authenticated;
grant usage on sequence public.gods_army_events_id_seq to authenticated;


-- ####################################################################
-- MIGRATION: 20261215000000_image_studio_styleprint.sql
-- ####################################################################

-- Image Studio › Styleprint — reusable visual styles, their versions, the
-- drafts waiting to be approved, generations, favourites, follows and reports.
--
-- Same shape as Inspire's tables (20261124000000_image_studio_inspire.sql) and
-- for the same reasons: the app's routes talk to these with the service role
-- and check ownership themselves (src/lib/image-studio/styleprint/server/
-- access.ts), and row-level security is ALSO on, so the public anon key can
-- read published styles and nothing else that is not the member's own.
--
-- Styleprint does NOT touch any inspire_* table. The two applications share
-- accounts and nothing else.
--
-- Safe to run twice.

-- ----- styles ---------------------------------------------------------------

create table if not exists public.styleprints (
  id text primary key,
  owner_id uuid references auth.users(id) on delete cascade,
  name text not null default '',
  visibility text not null default 'private' check (visibility in ('private','public')),
  category text not null default '',
  origin text not null default 'analyzed' check (origin in ('analyzed','mixed','remixed','seed')),
  -- Denormalised so Explore can sort without reading every jsonb blob.
  uses integer not null default 0,
  favorites integer not null default 0,
  featured boolean not null default false,
  staff_pick boolean not null default false,
  -- Taken down by the studio owner. Still visible to its own owner.
  removed boolean not null default false,
  search text not null default '',
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists styleprints_public_idx on public.styleprints (visibility, removed, created_at desc);
create index if not exists styleprints_owner_idx on public.styleprints (owner_id, updated_at desc);
create index if not exists styleprints_uses_idx on public.styleprints (visibility, removed, uses desc);

-- ----- drafts ---------------------------------------------------------------
--
-- A draft is NOT a Styleprint. It is never listed in a library, never
-- published and never reachable by another account: approving it creates a row
-- in styleprints and deletes the draft. That is the owner's approval gate, in
-- the schema rather than in a flag, so no query can leak one by forgetting a
-- filter.

create table if not exists public.styleprint_drafts (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists styleprint_drafts_owner_idx on public.styleprint_drafts (owner_id, updated_at desc);

-- ----- reference images -----------------------------------------------------
--
-- What a person uploaded. Private forever, to everyone but the uploader —
-- publishing a style publishes its SPEC, never the picture it was read from.

create table if not exists public.styleprint_refs (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  draft_id text,
  created_at timestamptz not null default now()
);
create index if not exists styleprint_refs_owner_idx on public.styleprint_refs (owner_id, created_at desc);

-- ----- generations ----------------------------------------------------------

create table if not exists public.styleprint_generations (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  styleprint_id text,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists styleprint_generations_user_idx on public.styleprint_generations (user_id, created_at desc);

-- ----- favourites and follows ------------------------------------------------

-- styleprint_id is NOT a foreign key: the starter set lives in code
-- (src/lib/image-studio/styleprint/seed.ts) and has no row here, and
-- favouriting a starter style has to work on a fresh install.
create table if not exists public.styleprint_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  styleprint_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, styleprint_id)
);

create table if not exists public.styleprint_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  creator_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, creator_id),
  constraint styleprint_follows_not_self check (follower_id <> creator_id)
);
create index if not exists styleprint_follows_creator_idx on public.styleprint_follows (creator_id);

-- ----- reports ----------------------------------------------------------------

create table if not exists public.styleprint_reports (
  id text primary key,
  styleprint_id text not null,
  reporter_id uuid references auth.users(id) on delete set null,
  status text not null default 'open' check (status in ('open','kept','removed')),
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists styleprint_reports_open_idx on public.styleprint_reports (status, created_at desc);

-- ----- the daily AI allowance ---------------------------------------------------

create table if not exists public.styleprint_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  used integer not null default 0,
  primary key (user_id, day)
);

-- One atomic add, so two tabs spending at once cannot both read the old count.
create or replace function public.styleprint_add_usage(p_user uuid, p_day date, p_cost integer) returns void
language sql security definer set search_path = public as $$
  insert into public.styleprint_usage (user_id, day, used) values (p_user, p_day, p_cost)
  on conflict (user_id, day) do update set used = public.styleprint_usage.used + excluded.used;
$$;
revoke all on function public.styleprint_add_usage(uuid, date, integer) from public, anon, authenticated;

-- Counting a use must not read-then-write: two people generating with the same
-- style at the same moment would otherwise record one use between them.
create or replace function public.styleprint_count_use(p_id text) returns void
language sql security definer set search_path = public as $$
  update public.styleprints set uses = uses + 1 where id = p_id;
$$;
revoke all on function public.styleprint_count_use(text) from public, anon, authenticated;

create or replace function public.styleprint_count_favorite(p_id text, p_delta integer) returns void
language sql security definer set search_path = public as $$
  update public.styleprints set favorites = greatest(0, favorites + p_delta) where id = p_id;
$$;
revoke all on function public.styleprint_count_favorite(text, integer) from public, anon, authenticated;

-- ----- row-level security --------------------------------------------------------

alter table public.styleprints enable row level security;
alter table public.styleprint_drafts enable row level security;
alter table public.styleprint_refs enable row level security;
alter table public.styleprint_generations enable row level security;
alter table public.styleprint_favorites enable row level security;
alter table public.styleprint_follows enable row level security;
alter table public.styleprint_reports enable row level security;
alter table public.styleprint_usage enable row level security;

-- Anyone may read a published style that has not been taken down; a member may
-- also read their own, published or not, removed or not.
drop policy if exists styleprints_read on public.styleprints;
create policy styleprints_read on public.styleprints
  for select to anon, authenticated
  using ((visibility = 'public' and removed = false) or owner_id = auth.uid());

drop policy if exists styleprints_own_write on public.styleprints;
create policy styleprints_own_write on public.styleprints
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- A draft is the drafter's alone. There is deliberately no read policy for
-- anon: an unapproved style must not be reachable at all.
drop policy if exists styleprint_drafts_own on public.styleprint_drafts;
create policy styleprint_drafts_own on public.styleprint_drafts
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists styleprint_refs_own on public.styleprint_refs;
create policy styleprint_refs_own on public.styleprint_refs
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists styleprint_generations_own on public.styleprint_generations;
create policy styleprint_generations_own on public.styleprint_generations
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists styleprint_favorites_own on public.styleprint_favorites;
create policy styleprint_favorites_own on public.styleprint_favorites
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Who follows whom is public: a creator page shows a follower count, and a
-- member needs to see whether they already follow someone.
drop policy if exists styleprint_follows_read on public.styleprint_follows;
create policy styleprint_follows_read on public.styleprint_follows
  for select to anon, authenticated using (true);

drop policy if exists styleprint_follows_own on public.styleprint_follows;
create policy styleprint_follows_own on public.styleprint_follows
  for all to authenticated
  using (follower_id = auth.uid())
  with check (follower_id = auth.uid());

-- A member may file a report and see their own. The queue itself is the studio
-- owner's, and is read through the service role in the admin route.
drop policy if exists styleprint_reports_own on public.styleprint_reports;
create policy styleprint_reports_own on public.styleprint_reports
  for all to authenticated
  using (reporter_id = auth.uid())
  with check (reporter_id = auth.uid());

drop policy if exists styleprint_usage_own_read on public.styleprint_usage;
create policy styleprint_usage_own_read on public.styleprint_usage
  for select to authenticated
  using (user_id = auth.uid());

-- ----- image bytes ------------------------------------------------------------------
--
-- Private. Previews and examples of PUBLISHED styles are streamed by the app's
-- file route, which checks visibility first; reference images are streamed
-- only to the account that uploaded them.
insert into storage.buckets (id, name, public)
values ('styleprint-images', 'styleprint-images', false)
on conflict (id) do nothing;


-- ####################################################################
-- MIGRATION: 20261217000000_content_creator_studio.sql
-- ####################################################################

-- ---------------------------------------------------------------------------
-- Content Creator Studio (the app at /apps/personas-studio) — the row-shaped
-- half of a persona.
--
-- Until now the WHOLE board was one JSON blob in app_state under
-- `social-personas:v1`: every persona, every post, every stat snapshot, every
-- draft. Settings-shaped data belongs there — it is small, read on every
-- screen, and the instant localStorage read is why the studio opens with no
-- spinner. Row-shaped data that grows without bound does not: a persona that
-- has posted for a year carries hundreds of posts, each with a stat snapshot
-- per sync, and the blob becomes the app's ceiling.
--
-- So the split is by SHAPE, not by table count:
--   blob  — persona identity, aboutMe + its history, learn settings, pillars,
--           series, approval mode, inbox preferences, nickname order
--   here  — posts, drafts (+ their per-platform variants), assets, samples
--
-- Posture: RLS on, NO policies — the hub's convention for server-owned data
-- (public.server_docs and the queue_247 tables do the same). The publishable
-- key cannot touch these rows at all; only the service role does, from routes
-- that have already checked the viewer. A client-readable copy would route
-- around the owner-only check in middleware, and the approval gate that stops
-- a draft publishing lives in the route layer, not in a column anyone can set.
--
-- Additive only (checklist D1): nothing here drops, renames or empties
-- anything, and the blob's own copy of posts and drafts is left in place —
-- trimming it is a separate, later change, after this import has been
-- verified live.
--
-- Safe to run twice.
-- ---------------------------------------------------------------------------

-- ----- posts ----------------------------------------------------------------
--
-- One piece of content the persona has posted, and what the AI read from it.
-- `history` is every distinct reading of the stats, oldest first — the growth
-- curve each video is judged against.

create table if not exists public.persona_posts (
  id                       text primary key,
  user_id                  text not null,
  persona_id               text not null,
  platform                 text not null default 'other',
  url                      text not null default '',
  external_id              text,
  caption                  text not null default '',
  thumbnail                text,
  posted_at                timestamptz,
  added_at                 timestamptz not null default now(),
  stats                    jsonb not null default '{}'::jsonb,
  history                  jsonb not null default '[]'::jsonb,
  draft_id                 text,
  source                   text not null default 'manual'
                             check (source in ('sync','link','manual')),
  title                    text,
  format                   text,
  topic                    text,
  hook                     text,
  summary                  text,
  watched                  boolean not null default false,
  analyzed_at              timestamptz,
  -- Stamped when the agent planned this post, so a result can be attributed to
  -- the exact creative decision being tested rather than re-derived afterwards.
  from_idea_id             text,
  lever_keys               text[] not null default '{}',
  based_on_lesson_version  integer,
  about_me_version         integer,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create index if not exists persona_posts_persona_idx
  on public.persona_posts (user_id, persona_id, posted_at desc nulls last);
create index if not exists persona_posts_draft_idx on public.persona_posts (draft_id);

-- The dedupe `mergePosts` does in memory, as a database guarantee (D5): the
-- same platform video can never land twice however many times a sync re-reads
-- it. Partial, because a link or hand-added post has no external id and
-- several of those are legitimate.
create unique index if not exists persona_posts_external_key
  on public.persona_posts (user_id, persona_id, external_id)
  where external_id is not null and external_id <> '';

alter table public.persona_posts enable row level security;

-- ----- drafts -----------------------------------------------------------------
--
-- One piece of content being made: idea → script → film → edit → ready →
-- scheduled → posted.
--
-- `approved_at` is the owner's gate. It is unset here and nothing reads it yet;
-- the column exists now because a migration that only adds is cheap and the
-- alternative is a second migration for one timestamp. When the gate ships,
-- the rule is that a draft cannot enter `scheduled` while the persona's
-- approval mode is `required` and this is null — checked in the schedule route
-- AND re-checked by the publish tick, because a gate only in the UI is not one.

create table if not exists public.persona_drafts (
  id           text primary key,
  user_id      text not null,
  persona_id   text not null,
  title        text not null default '',
  hook         text not null default '',
  caption      text not null default '',
  hashtags     text[] not null default '{}',
  outline      text[] not null default '{}',
  notes        text not null default '',
  stage        text not null default 'idea'
                 check (stage in ('idea','script','film','edit','ready','scheduled','posted')),
  account_ids  text[] not null default '{}',
  scheduled_at timestamptz,
  approved_at  timestamptz,
  media        jsonb,
  idea_id      text,
  -- Set by Video Director Chat / Video Studio when a render is made for this
  -- draft. The two studios already share one board controller; these are the
  -- fields the hand-off writes back.
  video_id     text,
  hub_idea_id  text,
  recipe       jsonb,
  results      jsonb not null default '[]'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists persona_drafts_persona_idx
  on public.persona_drafts (user_id, persona_id, updated_at desc);
-- What the calendar asks for: everything with a date, soonest first.
create index if not exists persona_drafts_scheduled_idx
  on public.persona_drafts (user_id, scheduled_at)
  where scheduled_at is not null;

alter table public.persona_drafts enable row level security;

-- ----- per-platform variants ----------------------------------------------------
--
-- One draft, a variant per account: X takes 280 characters where Facebook
-- takes 63,206, a Short is vertical where a Facebook video need not be.
--
-- `edited_by_hand` is why this is a table and not a jsonb column on the draft:
-- a regeneration must overwrite the variants the owner has not touched and
-- leave the ones they have, and that decision is per row.

create table if not exists public.persona_draft_variants (
  id             text primary key,
  user_id        text not null,
  draft_id       text not null references public.persona_drafts(id) on delete cascade,
  account_id     text not null,
  platform       text not null default '',
  caption        text not null default '',
  hashtags       text[] not null default '{}',
  aspect         text not null default '',
  first_comment  text not null default '',
  trim           jsonb,
  edited_by_hand boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (draft_id, account_id)
);

create index if not exists persona_draft_variants_draft_idx
  on public.persona_draft_variants (draft_id);

alter table public.persona_draft_variants enable row level security;

-- ----- assets (the look book, and voice notes) ------------------------------------
--
-- `role` is Video Director Chat's own vocabulary, VERBATIM — the RefRole union
-- in src/lib/video-director/types.ts (character | location | object | style |
-- inspiration | music | footage | ask). Same strings on both sides, so handing
-- a persona's look book to a production needs no mapping layer and the two
-- lists cannot drift apart. Do not "tidy" these into different names.
--
-- A voice note is kind 'voice': `use` says whether it is reference for how the
-- persona writes and talks, or the source a cloned voice was built from.
-- `transcript` is pulled once and kept, because a note in the persona's actual
-- spoken register is the best writing sample there is.

create table if not exists public.persona_assets (
  id          text primary key,
  user_id     text not null,
  persona_id  text not null,
  kind        text not null
                check (kind in ('voice','image','video','audio','font','colour')),
  role        text not null default 'ask'
                check (role in ('character','location','object','style','inspiration','music','footage','ask')),
  use         text not null default 'reference'
                check (use in ('reference','clone-source','clone')),
  storage_key text not null default '',
  name        text not null default '',
  mime        text not null default '',
  bytes       bigint not null default 0,
  transcript  text,
  meta        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists persona_assets_persona_idx
  on public.persona_assets (user_id, persona_id, created_at desc);
create index if not exists persona_assets_role_idx
  on public.persona_assets (user_id, persona_id, kind, role);

alter table public.persona_assets enable row level security;

-- ----- writing samples ------------------------------------------------------------
--
-- "This is how I write" — real posts, pasted text, or a voice note's
-- transcript. Concrete examples beat any list of adjectives, which is why the
-- off-brand ones are kept too and labelled as such.
--
-- `score` is the composite the learning loop already computes, so the selector
-- can take the most recent few plus the best few and track a voice as it
-- changes.

create table if not exists public.persona_samples (
  id         text primary key,
  user_id    text not null,
  persona_id text not null,
  text       text not null default '',
  label      text not null default 'on' check (label in ('on','off')),
  source     text not null default 'pasted'
               check (source in ('pasted','post','voice-note')),
  post_id    text,
  score      double precision,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists persona_samples_persona_idx
  on public.persona_samples (user_id, persona_id, label, created_at desc);

alter table public.persona_samples enable row level security;

-- ----- voice note bytes --------------------------------------------------------------
--
-- Private. Draft media keeps its own bucket (social-personas-media); a voice
-- note is a different thing with a different lifetime, and mixing the two
-- would make "delete this persona's voice" a filename-prefix guess.

insert into storage.buckets (id, name, public)
values ('persona-voice', 'persona-voice', false)
on conflict (id) do nothing;


-- ####################################################################
-- MIGRATION: 20261230100000_images_videos_core.sql
-- ####################################################################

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


-- ####################################################################
-- MIGRATION: 20261230100100_images_videos_rooms.sql
-- ####################################################################

-- ---------------------------------------------------------------------------
-- Images & Videos, part 2 of 4: client rooms. Safe to run twice.
--
-- `user_id` on every table here is the ROOM'S OWNER. A client is a row in
-- media_room_members and nothing more: they have no policy on files, words,
-- places or Drives, so what they see of a video comes only from the server's
-- guest route.
-- ---------------------------------------------------------------------------

create table if not exists public.media_rooms (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  created_at     timestamptz not null default now(),
  name           text not null,
  client_ref     text,
  state          text not null default 'open' check (state in ('open','archived')),
  allow_upload   boolean not null default true,
  allow_download boolean not null default true,
  unique (user_id, id)
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'media_files_room_fk') then
    alter table public.media_files add constraint media_files_room_fk foreign key (user_id, room_id) references public.media_rooms (user_id, id);
  end if;
end $$;

create table if not exists public.media_room_members (
  id                         uuid primary key default gen_random_uuid(),
  user_id                    uuid not null references auth.users(id) on delete cascade,
  created_at                 timestamptz not null default now(),
  room_id                    uuid not null,
  member_user_id             uuid not null references auth.users(id) on delete cascade,
  email                      text not null,
  role                       text not null default 'reviewer' check (role in ('viewer','reviewer')),
  recognition_agreed_at      timestamptz,
  recognition_notice_version int,
  revoked_at                 timestamptz,
  unique (room_id, member_user_id),
  foreign key (user_id, room_id) references public.media_rooms (user_id, id) on delete cascade
);
create index if not exists media_room_members_who_idx on public.media_room_members (member_user_id) where revoked_at is null;

create table if not exists public.media_room_invites (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  room_id    uuid not null,
  email      text not null,
  -- SHA-256 of the link's token. The link itself is never stored.
  token_hash text not null unique,
  expires_at timestamptz not null,
  claimed_by uuid,
  claimed_at timestamptz,
  revoked_at timestamptz,
  foreign key (user_id, room_id) references public.media_rooms (user_id, id) on delete cascade
);
create index if not exists media_room_invites_room_idx on public.media_room_invites (room_id);

create table if not exists public.media_room_versions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  room_id    uuid not null,
  cut_name   text not null default 'Main',
  number     int not null check (number > 0),
  media_id   uuid not null,
  note       text,
  state      text not null default 'draft' check (state in ('draft','shared','approved','changes')),
  unique (room_id, cut_name, number),
  unique (room_id, id),
  foreign key (user_id, room_id) references public.media_rooms (user_id, id) on delete cascade,
  -- Only footage that is IN this room can be shown in it. A family photo cannot.
  foreign key (room_id, media_id) references public.media_files (room_id, id) on delete cascade
);
create index if not exists media_room_versions_media_idx on public.media_room_versions (media_id);

create table if not exists public.media_room_comments (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  created_at     timestamptz not null default now(),
  room_id        uuid not null,
  version_id     uuid not null,
  -- Not a foreign key: a note outlives the account that wrote it.
  author_user_id uuid not null,
  author_name    text not null,
  at_ms          int not null check (at_ms >= 0),
  body           text not null check (length(body) between 1 and 4000),
  parent_id      uuid,
  resolved_at    timestamptz,
  unique (version_id, id),
  foreign key (user_id, room_id) references public.media_rooms (user_id, id) on delete cascade,
  foreign key (room_id, version_id) references public.media_room_versions (room_id, id) on delete cascade,
  foreign key (version_id, parent_id) references public.media_room_comments (version_id, id) on delete cascade
);
create index if not exists media_room_comments_time_idx on public.media_room_comments (version_id, at_ms);
create index if not exists media_room_comments_room_idx on public.media_room_comments (room_id);

create table if not exists public.media_room_approvals (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  room_id    uuid not null,
  version_id uuid not null,
  by_user_id uuid not null,
  decision   text not null check (decision in ('approved','changes')),
  note       text,
  foreign key (user_id, room_id) references public.media_rooms (user_id, id) on delete cascade,
  foreign key (room_id, version_id) references public.media_room_versions (room_id, id) on delete cascade
);
create index if not exists media_room_approvals_version_idx on public.media_room_approvals (version_id, created_at desc);

-- ----- who is in the room -------------------------------------------------------

-- Security definer so a policy on the members table need not call itself.
create or replace function public.media_is_room_member(p_room uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.media_room_members m where m.room_id = p_room and m.member_user_id = auth.uid() and m.revoked_at is null);
$$;
-- May also write: a reviewer, while the room is open.
create or replace function public.media_is_room_reviewer(p_room uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.media_room_members m join public.media_rooms r on r.id = m.room_id
     where m.room_id = p_room and m.member_user_id = auth.uid() and m.revoked_at is null and m.role = 'reviewer' and r.state = 'open');
$$;
revoke all on function public.media_is_room_member(uuid), public.media_is_room_reviewer(uuid) from public, anon;
grant execute on function public.media_is_room_member(uuid), public.media_is_room_reviewer(uuid) to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['media_rooms','media_room_members','media_room_invites','media_room_versions','media_room_comments','media_room_approvals'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
-- media_room_invites: no policy and no grant. The server only.

grant select, insert, update, delete on public.media_rooms, public.media_room_versions to authenticated;
grant select on public.media_room_members to authenticated;
grant select, insert, delete on public.media_room_comments to authenticated;
-- A note can be reworded or ticked off, never moved to another room or author.
grant update (body, resolved_at) on public.media_room_comments to authenticated;
grant select, insert on public.media_room_approvals to authenticated;

drop policy if exists "owner" on public.media_rooms;
create policy "owner" on public.media_rooms for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "member reads" on public.media_rooms;
create policy "member reads" on public.media_rooms for select to authenticated using (public.media_is_room_member(id));

drop policy if exists "owner or self reads" on public.media_room_members;
create policy "owner or self reads" on public.media_room_members for select to authenticated using ((select auth.uid()) in (user_id, member_user_id));

drop policy if exists "owner" on public.media_room_versions;
create policy "owner" on public.media_room_versions for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "member reads" on public.media_room_versions;
create policy "member reads" on public.media_room_versions for select to authenticated using (state <> 'draft' and public.media_is_room_member(room_id));

-- `exists (… versions …)` runs under the reader's own policies, so notes on a draft stay hidden with the draft.
drop policy if exists "owner or member reads" on public.media_room_comments;
create policy "owner or member reads" on public.media_room_comments for select to authenticated using (
  (select auth.uid()) = user_id
  or (public.media_is_room_member(room_id) and exists (select 1 from public.media_room_versions v where v.id = version_id)));
drop policy if exists "author adds" on public.media_room_comments;
create policy "author adds" on public.media_room_comments for insert to authenticated with check (
  (select auth.uid()) = author_user_id
  and ((select auth.uid()) = user_id
    or (public.media_is_room_reviewer(room_id) and exists (select 1 from public.media_room_versions v where v.id = version_id))));
drop policy if exists "owner or author changes" on public.media_room_comments;
create policy "owner or author changes" on public.media_room_comments for update to authenticated
  using ((select auth.uid()) = user_id or ((select auth.uid()) = author_user_id and public.media_is_room_reviewer(room_id)))
  with check ((select auth.uid()) = user_id or ((select auth.uid()) = author_user_id and public.media_is_room_reviewer(room_id)));
drop policy if exists "owner removes" on public.media_room_comments;
create policy "owner removes" on public.media_room_comments for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "owner or member reads" on public.media_room_approvals;
create policy "owner or member reads" on public.media_room_approvals for select to authenticated using (
  (select auth.uid()) = user_id
  or (public.media_is_room_member(room_id) and exists (select 1 from public.media_room_versions v where v.id = version_id)));
drop policy if exists "reviewer decides" on public.media_room_approvals;
create policy "reviewer decides" on public.media_room_approvals for insert to authenticated with check (
  (select auth.uid()) = by_user_id and public.media_is_room_reviewer(room_id)
  and exists (select 1 from public.media_room_versions v where v.id = version_id));


-- ####################################################################
-- MIGRATION: 20261230100200_images_videos_work.sql
-- ####################################################################

-- ---------------------------------------------------------------------------
-- Images & Videos, part 3 of 4: uploads, jobs, the night shift, and the rules
-- the database itself keeps. Safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.media_upload_sessions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users(id) on delete cascade,
  created_at         timestamptz not null default now(),
  uploaded_by        uuid not null,
  media_id           uuid not null,
  drive_id           uuid not null,
  session_uri_sealed text not null,
  origin             text not null,
  bytes_total        bigint not null check (bytes_total >= 0),
  bytes_confirmed    bigint not null default 0,
  fingerprint        text not null,
  state              text not null default 'open' check (state in ('open','paused','finishing','done','expired','failed')),
  expires_at         timestamptz not null,
  last_error         text,
  foreign key (user_id, media_id) references public.media_files (user_id, id) on delete cascade,
  foreign key (user_id, drive_id) references public.media_drives (user_id, id)
);
create index if not exists media_upload_sessions_state_idx on public.media_upload_sessions (user_id, state);
create index if not exists media_upload_sessions_media_idx on public.media_upload_sessions (media_id);

create table if not exists public.media_jobs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  media_id    uuid not null,
  kind        text not null check (kind in ('transcribe','review_copy','transit_to_drive')),
  runner      text not null check (runner in ('pc','worker')),
  state       text not null default 'queued' check (state in ('queued','leased','done','failed')),
  lease_until timestamptz,
  attempts    int not null default 0,
  last_error  text,
  foreign key (user_id, media_id) references public.media_files (user_id, id) on delete cascade
);
create unique index if not exists media_jobs_live_idx on public.media_jobs (media_id, kind) where state in ('queued','leased');
create index if not exists media_jobs_next_idx on public.media_jobs (runner, state, created_at);

create table if not exists public.media_caretaker_runs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  state       text not null default 'running' check (state in ('running','ok','attention','failed')),
  cursor      jsonb,
  checked     int not null default 0,
  verified    int not null default 0,
  repaired    int not null default 0,
  problems    int not null default 0,
  summary     text,
  unique (user_id, id)
);
create unique index if not exists media_caretaker_runs_one_idx on public.media_caretaker_runs (user_id) where state = 'running';
create index if not exists media_caretaker_runs_newest_idx on public.media_caretaker_runs (user_id, started_at desc);

create table if not exists public.media_caretaker_actions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  run_id     uuid not null,
  media_id   uuid,
  drive_id   uuid,
  action     text not null,
  result     text not null check (result in ('ok','fixed','problem')),
  detail     text,
  foreign key (user_id, run_id) references public.media_caretaker_runs (user_id, id) on delete cascade,
  foreign key (user_id, media_id) references public.media_files (user_id, id) on delete set null (media_id),
  foreign key (user_id, drive_id) references public.media_drives (user_id, id) on delete set null (drive_id)
);
create index if not exists media_caretaker_actions_run_idx on public.media_caretaker_actions (run_id, created_at desc);

-- Space promised to an upload between "which Drive?" and its session row being
-- written. Without it two uploads asking in the same second get the same space.
-- Internal to media_reserve_drive(); a hold is ignored after ten minutes.
create table if not exists public.media_drive_holds (
  media_id   uuid primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  drive_id   uuid not null,
  bytes      bigint not null,
  created_at timestamptz not null default now(),
  foreign key (user_id, media_id) references public.media_files (user_id, id) on delete cascade,
  foreign key (user_id, drive_id) references public.media_drives (user_id, id) on delete cascade
);

do $$
declare t text;
begin
  foreach t in array array['media_upload_sessions','media_jobs','media_caretaker_runs','media_caretaker_actions','media_drive_holds'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  foreach t in array array['media_caretaker_runs','media_caretaker_actions'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists "owner reads" on public.%I', t);
    execute format('create policy "owner reads" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- ----- rule 1: which Drive takes this file ----------------------------------------
-- The same rule as pickDrive() in src/lib/images-videos/server/repo.ts. Null = no
-- Drive has room.
create or replace function public.media_reserve_drive(p_user uuid, p_media uuid, p_bytes bigint) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  keep   bigint;
  picked uuid;
  d      record;
  taken  bigint;
begin
  if p_bytes is null or p_bytes < 0 then raise exception 'media_reserve_drive: bad size'; end if;
  if not exists (select 1 from public.media_files f where f.id = p_media and f.user_id = p_user and f.approved_at is not null) then
    raise exception 'media_reserve_drive: not approved';
  end if;
  select a.reserve_bytes into keep from public.media_accounts a where a.user_id = p_user;
  keep := coalesce(keep, 1073741824);

  -- Everyone asking for this account waits here, so the sums below are true.
  perform 1 from public.media_drives x where x.user_id = p_user order by x.id for update;
  delete from public.media_drive_holds h where h.user_id = p_user and (h.media_id = p_media or h.created_at < now() - interval '10 minutes');

  for d in select * from public.media_drives x where x.user_id = p_user and x.state = 'ready' order by x.position loop
    if d.limit_bytes is not null then
      select coalesce(sum(greatest(0, u.bytes_total - u.bytes_confirmed)), 0) into taken
        from public.media_upload_sessions u where u.drive_id = d.id and u.state in ('open','paused','finishing');
      taken := taken + coalesce((
        select sum(h.bytes) from public.media_drive_holds h where h.drive_id = d.id
           and not exists (select 1 from public.media_upload_sessions u where u.media_id = h.media_id and u.created_at >= h.created_at)), 0);
      if d.limit_bytes - coalesce(d.used_bytes, 0) - taken - keep < p_bytes then continue; end if;
    end if;
    picked := d.id;
    exit;
  end loop;

  if picked is not null then
    insert into public.media_drive_holds (media_id, user_id, drive_id, bytes) values (p_media, p_user, picked, p_bytes);
  end if;
  return picked;
end;
$$;
revoke all on function public.media_reserve_drive(uuid, uuid, bigint) from public, anon, authenticated;
grant execute on function public.media_reserve_drive(uuid, uuid, bigint) to service_role;

-- ----- rule 2: no original in Drive without a yes -----------------------------------
create or replace function public.media_original_needs_yes() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.role = 'original' and new.state <> 'superseded'
     and not exists (select 1 from public.media_files f where f.id = new.media_id and f.user_id = new.user_id and f.approved_at is not null) then
    raise exception 'media_locations: this file has not been approved' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
drop trigger if exists media_original_needs_yes on public.media_locations;
create trigger media_original_needs_yes before insert or update of role, media_id, user_id on public.media_locations
  for each row execute function public.media_original_needs_yes();

-- ----- rule 4: what may be deleted from the phone ------------------------------------
-- The same answer as safeToDelete() in src/lib/images-videos/server/care.ts; both are
-- held to tools/images-videos-db/safe-cases.json. security_invoker: the reader's own
-- policies still apply.
create or replace view public.media_safe_to_delete with (security_invoker = true) as
  select f.user_id, f.id as media_id, f.device_ref, f.bytes, l.drive_id, l.last_checked_at
    from public.media_files f
    join public.media_locations l on l.media_id = f.id and l.user_id = f.user_id and l.role = 'original' and l.state = 'verified'
   where f.device_ref is not null
     and f.phone_state in ('on_phone','safe','asked')
     and f.trashed_at is null
     and l.bytes = f.bytes
     and l.last_checked_at >= now() - interval '7 days';
revoke all on public.media_safe_to_delete from public, anon, authenticated;
grant select on public.media_safe_to_delete to authenticated, service_role;


-- ####################################################################
-- MIGRATION: 20261230100300_images_videos_bucket.sql
-- ####################################################################

-- ---------------------------------------------------------------------------
-- Images & Videos, part 4 of 4: where small previews and voice notes live.
-- Private, with no storage policies: only the server reads or writes it, after
-- checking who is asking. Safe to run twice.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('media-previews', 'media-previews', false)
on conflict (id) do update set public = false;
