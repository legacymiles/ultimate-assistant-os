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
