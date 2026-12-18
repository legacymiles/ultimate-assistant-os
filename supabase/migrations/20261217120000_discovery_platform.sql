-- ---------------------------------------------------------------------------
-- Discovery — the social map, local deals and rewards platform (/apps/discovery).
--
-- WHY THESE TABLES AND NOT A BLOB
--
-- Every other "saved things" app in this hub keeps its data in app_state or
-- server_docs, and that is right while the data is settings-shaped: small,
-- read whole on every screen, one user. None of that is true here.
--
--   * Places and events are SHARED. Ten people recommending the same taco
--     truck must be one pin, which means one canonical row many posts point
--     at — the exact thing a per-user blob cannot express.
--   * The data is unbounded. A city's event calendar is thousands of rows and
--     grows every week.
--   * The reads are geographic. "Everything within 25 miles of here" is a
--     bounding-box query, not a filter over a JSON array held in memory.
--
-- GEOGRAPHY WITHOUT POSTGIS
--
-- lat/lng are plain double precision with a composite index, and a radius read
-- is a bounding box in SQL narrowed by exact haversine in application code
-- (src/lib/friends-night-out/geo.ts, reused rather than rewritten). PostGIS is
-- not enabled on this project and requiring it would make the migration fail
-- on a fresh database for a gain we do not need at city scale.
--
-- SECURITY POSTURE
--
-- RLS is ON with NO policies — the hub's convention for server-owned data
-- (server_docs, the queue_247 tables, persona_posts). The publishable key
-- cannot read a single row; every read and write goes through a route that has
-- already resolved the caller (src/lib/discovery/server/access.ts). This app
-- has public, signed-in and owner surfaces, so the visibility rules are real
-- logic — "published, or mine, or I am the owner, and not removed" — and that
-- logic lives in one tested function rather than being restated as a policy
-- expression per table where one of them would eventually drift.
--
-- PROVENANCE IS A COLUMN, NOT A CONVENTION
--
-- The brief's hardest rule is that nothing unverified may read as confirmed.
-- So `source_kind`, `source_url` and `verified_at` are NOT NULL-defaulted
-- columns on every table that can hold an outside claim — a listing with no
-- provenance is structurally marked unverified rather than relying on each
-- renderer to remember.
--
-- Safe to run twice.
-- ---------------------------------------------------------------------------

-- ----- people ---------------------------------------------------------------

create table if not exists public.discovery_profiles (
  id            text primary key,
  handle        text not null,
  display_name  text not null default '',
  bio           text not null default '',
  avatar_url    text,
  city          text not null default '',
  state         text not null default '',
  country       text not null default 'US',
  -- Home point. Every "near me" read falls back to this when the browser
  -- refuses location, which is why the app never dead-ends on a denied prompt.
  home_lat      double precision,
  home_lng      double precision,
  radius_mi     integer not null default 25 check (radius_mi between 1 and 500),
  -- Birthday is stored as month+day ONLY. The year is what makes a birth date
  -- identity-theft material, and the birthday finder does not need it.
  birth_month   integer check (birth_month between 1 and 12),
  birth_day     integer check (birth_day between 1 and 31),
  interests     text[] not null default '{}',
  audiences     text[] not null default '{}',
  -- 'near' | 'city' | 'following' | 'anywhere'
  feed_scope    text not null default 'near',
  is_private    boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index if not exists discovery_profiles_handle_idx
  on public.discovery_profiles (lower(handle));

-- ----- the canonical spine ----------------------------------------------------
--
-- A PLACE is always there. An EVENT happens at a time. They are separate
-- tables, not one table with a nullable date, because the questions differ:
-- a place is open or closed right now, an event is upcoming or past. Friends
-- Night Out learned this the hard way and the distinction is carried forward.

create table if not exists public.discovery_places (
  id            text primary key,
  -- The dedupe key: normalised name + coordinates rounded to ~150m. Two
  -- submissions that produce the same key are the same place, so the unique
  -- index below is what actually prevents the duplicate rather than a
  -- best-effort check in application code that races itself.
  canonical_key text not null,
  name          text not null,
  category      text not null default 'other',
  subcategory   text not null default '',
  description   text not null default '',
  address       text not null default '',
  city          text not null default '',
  state         text not null default '',
  country       text not null default 'US',
  lat           double precision not null,
  lng           double precision not null,
  phone         text not null default '',
  website       text not null default '',
  photo_url     text,
  -- 'free' | 'paid' | 'donation' | 'unknown' — unknown is a real state, never
  -- a default to paid. Telling someone free when the door is $40 is worse than
  -- telling them to check.
  price_tier    text not null default 'unknown'
                  check (price_tier in ('free','paid','donation','unknown')),
  price_min     numeric(10,2),
  price_max     numeric(10,2),
  price_note    text not null default '',
  -- The one audience rule kept from the cut filtering feature: an adult-only
  -- venue is flagged here and excluded from family and kids reads in code.
  adult_only    boolean not null default false,
  tags          text[] not null default '{}',
  -- Provenance. 'community' | 'official' | 'ai' | 'seed' | 'osm'
  source_kind   text not null default 'community'
                  check (source_kind in ('community','official','ai','seed','osm')),
  source_url    text not null default '',
  source_label  text not null default '',
  external_id   text,
  verified_at   timestamptz,
  submitted_by  text,
  save_count    integer not null default 0,
  like_count    integer not null default 0,
  removed       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index if not exists discovery_places_canonical_idx
  on public.discovery_places (canonical_key);
create index if not exists discovery_places_geo_idx
  on public.discovery_places (lat, lng);
create index if not exists discovery_places_category_idx
  on public.discovery_places (category, removed);

create table if not exists public.discovery_events (
  id            text primary key,
  canonical_key text not null,
  place_id      text references public.discovery_places (id) on delete set null,
  title         text not null,
  description   text not null default '',
  category      text not null default 'other',
  -- Where it is, denormalised: an event can have a location without a
  -- canonical place (a park closure, a street festival with no venue row).
  venue_name    text not null default '',
  address       text not null default '',
  city          text not null default '',
  state         text not null default '',
  country       text not null default 'US',
  lat           double precision,
  lng           double precision,
  -- 'once' | 'weekly' | 'monthly' | 'seasonal' | 'ongoing' | 'limited'
  recurrence    text not null default 'once'
                  check (recurrence in ('once','weekly','monthly','seasonal','ongoing','limited')),
  -- Human schedule for the recurring kinds: "Every Saturday 9am-1pm".
  schedule_note text not null default '',
  starts_at     timestamptz,
  ends_at       timestamptz,
  price_tier    text not null default 'unknown'
                  check (price_tier in ('free','paid','donation','unknown')),
  price_min     numeric(10,2),
  price_max     numeric(10,2),
  price_note    text not null default '',
  adult_only    boolean not null default false,
  age_note      text not null default '',
  registration_url text not null default '',
  organizer     text not null default '',
  photo_url     text,
  tags          text[] not null default '{}',
  source_kind   text not null default 'community'
                  check (source_kind in ('community','official','ai','seed','osm')),
  source_url    text not null default '',
  source_label  text not null default '',
  external_id   text,
  verified_at   timestamptz,
  -- Set when a scout run found the listing gone or marked cancelled. Kept
  -- rather than deleted so a saved event does not vanish from someone's
  -- history without explanation.
  cancelled_at  timestamptz,
  expired       boolean not null default false,
  submitted_by  text,
  save_count    integer not null default 0,
  like_count    integer not null default 0,
  removed       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index if not exists discovery_events_canonical_idx
  on public.discovery_events (canonical_key);
create index if not exists discovery_events_geo_idx
  on public.discovery_events (lat, lng);
create index if not exists discovery_events_when_idx
  on public.discovery_events (starts_at, expired, removed);

-- One row per upcoming instance of a recurring event, so "this weekend" is a
-- range scan rather than a schedule interpreted in application code on every
-- read. Generated forward a bounded distance and trimmed as they pass.
create table if not exists public.discovery_occurrences (
  id          text primary key,
  event_id    text not null references public.discovery_events (id) on delete cascade,
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  cancelled   boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists discovery_occurrences_when_idx
  on public.discovery_occurrences (starts_at, cancelled);
create unique index if not exists discovery_occurrences_unique_idx
  on public.discovery_occurrences (event_id, starts_at);

-- ----- saving -----------------------------------------------------------------

create table if not exists public.discovery_collections (
  id           text primary key,
  user_id      text not null,
  name         text not null,
  description  text not null default '',
  -- An automatic collection is one the classifier files into; the user cannot
  -- rename or delete it, which is what makes "save anything and never organise"
  -- hold. `auto_key` is the category it owns.
  auto_key     text,
  cover_url    text,
  is_public    boolean not null default false,
  -- Set when this collection was copied from someone else's, so the original
  -- keeps its credit.
  copied_from  text,
  item_count   integer not null default 0,
  follow_count integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists discovery_collections_user_idx
  on public.discovery_collections (user_id);
create unique index if not exists discovery_collections_auto_idx
  on public.discovery_collections (user_id, auto_key) where auto_key is not null;

-- Polymorphic by design: a collection holds places, events, deals, birthday
-- offers and gas stations side by side, because that is how a person thinks
-- about "Places to Take My Son". The kind + target_id pair is checked in code.
create table if not exists public.discovery_collection_items (
  id            text primary key,
  collection_id text not null references public.discovery_collections (id) on delete cascade,
  user_id       text not null,
  kind          text not null
                  check (kind in ('place','event','deal','birthday','station','post')),
  target_id     text not null,
  note          text not null default '',
  -- Snapshot of what was saved, so a collection still reads correctly if the
  -- canonical row is later removed or edited by a moderator.
  snapshot      jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists discovery_collection_items_coll_idx
  on public.discovery_collection_items (collection_id);
create unique index if not exists discovery_collection_items_unique_idx
  on public.discovery_collection_items (collection_id, kind, target_id);

-- ----- social ------------------------------------------------------------------

create table if not exists public.discovery_follows (
  follower_id  text not null,
  -- 'user' | 'collection'
  target_kind  text not null default 'user' check (target_kind in ('user','collection')),
  target_id    text not null,
  created_at   timestamptz not null default now(),
  primary key (follower_id, target_kind, target_id)
);

create index if not exists discovery_follows_target_idx
  on public.discovery_follows (target_kind, target_id);

-- A community recommendation. Points at a canonical place or event rather than
-- carrying its own copy, so many posts about one venue stay one pin.
create table if not exists public.discovery_posts (
  id          text primary key,
  user_id     text not null,
  kind        text not null check (kind in ('place','event')),
  target_id   text not null,
  body        text not null default '',
  photo_url   text,
  like_count  integer not null default 0,
  comment_count integer not null default 0,
  removed     boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists discovery_posts_target_idx
  on public.discovery_posts (kind, target_id, removed);
create index if not exists discovery_posts_user_idx
  on public.discovery_posts (user_id, created_at desc);

create table if not exists public.discovery_reactions (
  user_id     text not null,
  kind        text not null check (kind in ('place','event','post','collection','deal')),
  target_id   text not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, kind, target_id)
);

create index if not exists discovery_reactions_target_idx
  on public.discovery_reactions (kind, target_id);

create table if not exists public.discovery_comments (
  id          text primary key,
  user_id     text not null,
  kind        text not null check (kind in ('place','event','post')),
  target_id   text not null,
  body        text not null,
  removed     boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists discovery_comments_target_idx
  on public.discovery_comments (kind, target_id, removed, created_at);

-- ----- deals and offers -----------------------------------------------------

create table if not exists public.discovery_deals (
  id            text primary key,
  title         text not null,
  merchant      text not null default '',
  description   text not null default '',
  -- 'shopping' | 'food' | 'entertainment' | 'service' | 'giveaway' | 'clearance'
  category      text not null default 'shopping',
  place_id      text references public.discovery_places (id) on delete set null,
  city          text not null default '',
  state         text not null default '',
  lat           double precision,
  lng           double precision,
  discount_note text not null default '',
  is_free       boolean not null default false,
  starts_at     timestamptz,
  -- A deal with no expiry is suspicious, so the renderer shows "no end date
  -- given" rather than implying it runs forever.
  expires_at    timestamptz,
  offer_url     text not null default '',
  source_kind   text not null default 'community'
                  check (source_kind in ('community','official','ai','seed','osm')),
  source_url    text not null default '',
  source_label  text not null default '',
  verified_at   timestamptz,
  submitted_by  text,
  save_count    integer not null default 0,
  removed       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists discovery_deals_geo_idx on public.discovery_deals (lat, lng);
create index if not exists discovery_deals_expiry_idx on public.discovery_deals (expires_at, removed);

-- Birthday offers are their own table, not a deal category, because they carry
-- requirements no other offer has: whether a loyalty account is needed, how far
-- ahead you must sign up, and the window either side of the date.
--
-- The brief's instruction "do not invent birthday freebies" is enforced
-- structurally: `source_url` is required to be non-empty for a row to publish
-- (checked in the store), and `verified_at` drives the badge.
create table if not exists public.discovery_birthday_offers (
  id              text primary key,
  merchant        text not null,
  what_you_get    text not null,
  -- 'food' | 'restaurant' | 'shopping' | 'entertainment' | 'beauty' | 'experience'
  category        text not null default 'food',
  is_free         boolean not null default true,
  discount_note   text not null default '',
  loyalty_required boolean not null default false,
  loyalty_name    text not null default '',
  signup_url      text not null default '',
  -- How many days before the birthday you must already be a member.
  signup_lead_days integer not null default 0,
  advance_registration boolean not null default false,
  -- The redemption window, in days either side of the date.
  valid_days_before integer not null default 0,
  valid_days_after  integer not null default 0,
  valid_note      text not null default '',
  -- National offers have no coordinates; local ones do.
  is_national     boolean not null default true,
  city            text not null default '',
  state           text not null default '',
  lat             double precision,
  lng             double precision,
  source_kind     text not null default 'official'
                    check (source_kind in ('community','official','ai','seed','osm')),
  source_url      text not null default '',
  source_label    text not null default '',
  verified_at     timestamptz,
  expires_at      timestamptz,
  removed         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists discovery_birthday_geo_idx
  on public.discovery_birthday_offers (lat, lng);

-- Which birthday offers a person has marked used, so the list stops nagging.
create table if not exists public.discovery_birthday_redemptions (
  user_id     text not null,
  offer_id    text not null references public.discovery_birthday_offers (id) on delete cascade,
  year        integer not null,
  redeemed_at timestamptz not null default now(),
  primary key (user_id, offer_id, year)
);

-- ----- rewards wallet ---------------------------------------------------------

create table if not exists public.discovery_rewards_providers (
  id            text primary key,
  name          text not null,
  -- 'gas' | 'grocery' | 'restaurant' | 'retail' | 'pharmacy' | 'other'
  category      text not null default 'other',
  logo_url      text,
  signup_url    text not null default '',
  login_url     text not null default '',
  -- What this provider can actually do, stated honestly. 'manual' means we
  -- store what the user types and nothing syncs — the brief forbids promising
  -- automatic synchronisation for providers that do not support it, and no
  -- public loyalty API exists for most fuel brands.
  integration   text not null default 'manual'
                  check (integration in ('manual','oauth','api')),
  integration_note text not null default '',
  has_birthday_reward boolean not null default false,
  created_at    timestamptz not null default now()
);

-- A membership. The number is NEVER stored in the clear: `secret_cipher` holds
-- the envelope-encrypted payload produced by the hub's vault, and this table
-- has no column that could hold a password at all — the brief forbids storing
-- provider passwords, so there is nowhere to put one even by mistake.
create table if not exists public.discovery_rewards_memberships (
  id            text primary key,
  user_id       text not null,
  provider_id   text not null references public.discovery_rewards_providers (id) on delete cascade,
  label         text not null default '',
  -- Encrypted member number / barcode payload. Opaque to this database.
  secret_cipher jsonb,
  -- Last four only, so the wallet can show something recognisable without
  -- decrypting on every render.
  hint          text not null default '',
  -- Balances the user typed in themselves. Marked as self-reported in the UI;
  -- never presented as synced.
  points        integer,
  points_note   text not null default '',
  expires_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists discovery_memberships_user_idx
  on public.discovery_rewards_memberships (user_id);
create unique index if not exists discovery_memberships_unique_idx
  on public.discovery_rewards_memberships (user_id, provider_id, label);

-- ----- fuel ---------------------------------------------------------------------
--
-- Station LOCATIONS are free and real: OpenStreetMap via Overpass, the same
-- adapter Friends Night Out already uses. Station PRICES are not — no free
-- public price API exists. So prices here are either a user report with a
-- timestamp, or the EIA's published regional average clearly labelled as an
-- average rather than this station's price. Nothing is ever rendered as a live
-- price, which is the brief's explicit instruction.

create table if not exists public.discovery_stations (
  id           text primary key,
  canonical_key text not null,
  name         text not null,
  brand        text not null default '',
  address      text not null default '',
  city         text not null default '',
  state        text not null default '',
  lat          double precision not null,
  lng          double precision not null,
  source_kind  text not null default 'osm'
                 check (source_kind in ('community','official','ai','seed','osm')),
  source_url   text not null default '',
  external_id  text,
  removed      boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create unique index if not exists discovery_stations_canonical_idx
  on public.discovery_stations (canonical_key);
create index if not exists discovery_stations_geo_idx
  on public.discovery_stations (lat, lng);

create table if not exists public.discovery_fuel_reports (
  id          text primary key,
  station_id  text not null references public.discovery_stations (id) on delete cascade,
  user_id     text,
  grade       text not null default 'regular'
                check (grade in ('regular','midgrade','premium','diesel','e85')),
  price       numeric(6,3) not null,
  -- 'user' means somebody standing at the pump typed it. 'eia-average' means
  -- it is a regional average standing in for an unknown station price, and the
  -- UI says so in those words.
  kind        text not null default 'user'
                check (kind in ('user','eia-average','official')),
  reported_at timestamptz not null default now(),
  created_at  timestamptz not null default now()
);

create index if not exists discovery_fuel_reports_station_idx
  on public.discovery_fuel_reports (station_id, grade, reported_at desc);

-- ----- community submissions and moderation -------------------------------------

create table if not exists public.discovery_submissions (
  id          text primary key,
  user_id     text not null,
  kind        text not null check (kind in ('place','event','deal','birthday','resource','station')),
  payload     jsonb not null default '{}'::jsonb,
  -- 'pending' | 'approved' | 'rejected' | 'duplicate'
  status      text not null default 'pending'
                check (status in ('pending','approved','rejected','duplicate')),
  -- When the duplicate detector matched an existing canonical row, which one.
  duplicate_of text,
  reviewer_id text,
  reviewer_note text not null default '',
  published_id text,
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists discovery_submissions_status_idx
  on public.discovery_submissions (status, created_at);

create table if not exists public.discovery_reports (
  id          text primary key,
  user_id     text not null,
  kind        text not null,
  target_id   text not null,
  -- 'wrong' | 'closed' | 'expired' | 'spam' | 'unsafe' | 'duplicate' | 'other'
  reason      text not null default 'other',
  detail      text not null default '',
  status      text not null default 'open' check (status in ('open','actioned','dismissed')),
  reviewer_id text,
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists discovery_reports_status_idx
  on public.discovery_reports (status, created_at);

-- ----- recommendations and source health ------------------------------------------

create table if not exists public.discovery_recommendations (
  id          text primary key,
  user_id     text not null,
  kind        text not null check (kind in ('place','event','deal','birthday','collection')),
  target_id   text not null,
  -- Which personalised shelf this was generated for: 'picked' | 'following' |
  -- 'trending' | 'hidden-gem' | 'free-weekend' | 'new' | 'date-night' |
  -- 'family' | 'travel'
  shelf       text not null default 'picked',
  -- Why it was picked, in words, shown to the person. An unexplained
  -- recommendation is the one people learn to ignore.
  reason      text not null default '',
  score       numeric(6,3) not null default 0,
  -- Set when the person dismissed it, with the reason they gave. Both the
  -- dismissal and its reason feed the next generation.
  dismissed_at timestamptz,
  dismiss_reason text not null default '',
  shown_at    timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists discovery_recs_user_idx
  on public.discovery_recommendations (user_id, shelf, dismissed_at);
create unique index if not exists discovery_recs_unique_idx
  on public.discovery_recommendations (user_id, kind, target_id, shelf);

-- Health of each outside source, so the Sources panel can say "needs
-- TICKETMASTER_API_KEY" rather than silently returning nothing.
create table if not exists public.discovery_sources (
  id           text primary key,
  label        text not null,
  ok           boolean not null default true,
  reason       text not null default '',
  last_run_at  timestamptz,
  last_count   integer not null default 0,
  last_error   text not null default '',
  updated_at   timestamptz not null default now()
);

-- ----- row level security -------------------------------------------------------
--
-- On, with no policies. See the posture note at the top of this file: the
-- service role reaches these rows from routes that have already checked who is
-- asking, and the publishable key reaches nothing.

alter table public.discovery_profiles              enable row level security;
alter table public.discovery_places                enable row level security;
alter table public.discovery_events                enable row level security;
alter table public.discovery_occurrences           enable row level security;
alter table public.discovery_collections           enable row level security;
alter table public.discovery_collection_items      enable row level security;
alter table public.discovery_follows               enable row level security;
alter table public.discovery_posts                 enable row level security;
alter table public.discovery_reactions             enable row level security;
alter table public.discovery_comments              enable row level security;
alter table public.discovery_deals                 enable row level security;
alter table public.discovery_birthday_offers       enable row level security;
alter table public.discovery_birthday_redemptions  enable row level security;
alter table public.discovery_rewards_providers     enable row level security;
alter table public.discovery_rewards_memberships   enable row level security;
alter table public.discovery_stations              enable row level security;
alter table public.discovery_fuel_reports          enable row level security;
alter table public.discovery_submissions           enable row level security;
alter table public.discovery_reports               enable row level security;
alter table public.discovery_recommendations       enable row level security;
alter table public.discovery_sources               enable row level security;
