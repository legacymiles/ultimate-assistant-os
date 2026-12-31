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
