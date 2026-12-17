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
