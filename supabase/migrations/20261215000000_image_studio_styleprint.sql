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
