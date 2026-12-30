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
