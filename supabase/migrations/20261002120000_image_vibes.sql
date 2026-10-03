-- ============================================================================
-- Image Studio — the shared vibe registry.
--
-- `image_vibes` is one row per named look, and it is deliberately world-
-- readable: the whole point of the Vibe Lab is that a look one person names
-- becomes a category everyone can generate from. See
-- docs/superpowers/specs/2026-10-02-image-studio-vibe-lab-design.md.
--
-- Three decisions worth knowing before changing anything here:
--
-- 1. THE PRIMARY KEY IS THE SLUG, not a uuid. The id appears in the Generate
--    tab's URL, in the catalog handed to the vision model, and in every
--    matched verdict, and a readable id is what makes a bad match obvious in
--    a log. Collisions are resolved before insert by uniqueSlug().
--
-- 2. dataset_count IS MAINTAINED, NOT COUNTED. The library table shows it for
--    every row at once, and a count(*) per row would be a join per row.
--    insert_vibe_sample() keeps the two in step.
--
-- 3. NO UNIQUE INDEX IS PARTIAL. A PostgREST upsert cannot use a partial
--    unique index — error 42P10, which is what broke the Jarvis memory sync.
--    Resist adding a WHERE clause to one.
--
-- Additive and idempotent: safe to run twice.
-- ============================================================================

-- 1 of 4 --------------------------------------------------------------------
create table if not exists public.image_vibes (
  id            text primary key,
  name          text not null,
  family        text not null default '',
  style         text not null default '',
  vibe          text not null default '',
  brief         text not null default '',
  style_block   text not null default '',
  aspect        text not null default 'portrait'
                  check (aspect in ('portrait', 'square', 'landscape')),
  model         text not null default '',
  hue           int[] not null default '{210,280}',
  icon          text not null default '✦',
  kind          text not null default 'community'
                  check (kind in ('builtin', 'community')),
  uses          int not null default 0,
  dataset_count int not null default 0,
  cover_path    text,
  created_by    text,
  created_at    timestamptz not null default now()
);

-- The library's default sort, and the Generate picker's order.
create index if not exists image_vibes_family_idx on public.image_vibes (family, uses desc);
create index if not exists image_vibes_uses_idx on public.image_vibes (uses desc, created_at desc);

-- 2 of 4 --------------------------------------------------------------------
create table if not exists public.image_vibe_samples (
  id           uuid primary key default gen_random_uuid(),
  vibe_id      text not null references public.image_vibes (id) on delete cascade,
  storage_path text not null,
  caption      text not null default '',
  created_at   timestamptz not null default now()
);

create index if not exists image_vibe_samples_vibe_idx
  on public.image_vibe_samples (vibe_id, created_at desc);

-- 3 of 4 --------------------------------------------------------------------
-- Filing a sample and bumping the counter are one statement, so the number the
-- library shows cannot drift from the rows behind it.
create or replace function public.insert_vibe_sample(
  p_vibe_id text,
  p_storage_path text,
  p_caption text
) returns int
language plpgsql
security invoker
as $$
declare
  v_count int;
begin
  insert into public.image_vibe_samples (vibe_id, storage_path, caption)
  values (p_vibe_id, p_storage_path, coalesce(p_caption, ''));

  update public.image_vibes
     set dataset_count = dataset_count + 1,
         uses = uses + 1
   where id = p_vibe_id
  returning dataset_count into v_count;

  return coalesce(v_count, 0);
end;
$$;

-- 4 of 4 --------------------------------------------------------------------
alter table public.image_vibes enable row level security;
alter table public.image_vibe_samples enable row level security;

-- Readable by anyone, including before sign-in: the library is the app's
-- shared vocabulary and a signed-out visitor should still see it.
drop policy if exists image_vibes_read on public.image_vibes;
create policy image_vibes_read on public.image_vibes for select using (true);

drop policy if exists image_vibe_samples_read on public.image_vibe_samples;
create policy image_vibe_samples_read on public.image_vibe_samples for select using (true);

-- Writable by a signed-in visitor, who may add to the taxonomy. There is
-- deliberately no check on `kind`: a built-in's authority lives in
-- vibes-seed.ts, and the store takes a seed id's brief, name and kind from
-- code rather than from its row (see mergeWithSeed in vibes.ts), so a row that
-- claims to be built-in gains nothing by it. The column exists so a
-- materialised seed row — one created the first time someone files a sample
-- against Nostalgia — still reads as built-in to a plain SQL query.
drop policy if exists image_vibes_insert on public.image_vibes;
create policy image_vibes_insert on public.image_vibes
  for insert to authenticated with check (true);

drop policy if exists image_vibes_update on public.image_vibes;
create policy image_vibes_update on public.image_vibes
  for update to authenticated using (true) with check (true);

drop policy if exists image_vibe_samples_insert on public.image_vibe_samples;
create policy image_vibe_samples_insert on public.image_vibe_samples
  for insert to authenticated with check (true);
