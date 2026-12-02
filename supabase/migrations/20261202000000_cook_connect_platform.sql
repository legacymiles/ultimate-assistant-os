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
