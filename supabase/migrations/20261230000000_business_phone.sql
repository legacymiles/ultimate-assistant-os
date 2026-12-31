-- Legacy Line (business phone platform): tenants, numbers, calls, texts, AI
-- receptionists, billing state, webhook ledger.
--
-- Two locks on every customer row. The server routes go through a tenant-scoped
-- store that adds tenant_id to every read and write
-- (src/lib/business-phone/server/db.ts), and row-level security is ALSO on, so
-- the public anon key can only ever read rows of a business the signed-in
-- person belongs to. Nobody but the server can write.
--
-- Safe to run twice.

create table if not exists public.bp_tenants (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  name text not null,
  email text not null default '',
  status text not null default 'active' check (status in ('active','suspended')),
  -- The platform owner's own business: no subscription needed.
  house boolean not null default false,
  stripe_customer_id text unique,
  -- Where this business stands with the carriers' texting registration. The owner sets it.
  texting text not null default 'not_started' check (texting in ('not_started','submitted','approved','rejected')),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
-- One business per account: two clicks on Get Started never make two.
create unique index if not exists bp_tenants_owner_idx on public.bp_tenants (owner_user_id);

create table if not exists public.bp_members (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.bp_tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'agent' check (role in ('owner','admin','agent')),
  -- The phone we ring first when this person presses Call.
  ring_phone text not null default '',
  created_at timestamptz not null default now(),
  unique (tenant_id, user_id)
);
create index if not exists bp_members_user_idx on public.bp_members (user_id);

create table if not exists public.bp_plans (
  id text primary key,
  name text not null,
  tagline text not null default '',
  price_cents integer not null check (price_cents >= 0),
  limits jsonb not null,
  features jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  sort integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Prices, provider cost estimates, approved reviews, Telnyx resource ids.
create table if not exists public.bp_config (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.bp_subscriptions (
  tenant_id uuid primary key references public.bp_tenants(id) on delete cascade,
  plan_id text not null references public.bp_plans(id),
  status text not null,
  -- What this customer really pays: a price change never moves people already subscribed.
  price_cents integer not null default 0,
  stripe_subscription_id text unique,
  period_start timestamptz,
  period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.bp_number_orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.bp_tenants(id) on delete cascade,
  e164 text not null,
  number_type text not null default 'local' check (number_type in ('local','toll_free')),
  status text not null check (status in ('awaiting_payment','queued','ordering','ordered','active','failed','canceled')),
  telnyx_order_id text,
  stripe_session_id text unique,
  monthly_cost numeric not null default 0,
  error text,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bp_number_orders_tenant_idx on public.bp_number_orders (tenant_id, created_at desc);
create index if not exists bp_number_orders_status_idx on public.bp_number_orders (status);

create table if not exists public.bp_numbers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.bp_tenants(id) on delete cascade,
  e164 text not null,
  telnyx_id text,
  number_type text not null default 'local',
  label text not null default '',
  assigned_to text not null default '',
  status text not null default 'active' check (status in ('active','released')),
  routing jsonb not null default '{}'::jsonb,
  monthly_cost numeric not null default 0,
  created_at timestamptz not null default now(),
  released_at timestamptz
);
-- A live number belongs to exactly one customer.
create unique index if not exists bp_numbers_live_idx on public.bp_numbers (e164) where status = 'active';
create index if not exists bp_numbers_tenant_idx on public.bp_numbers (tenant_id);

create table if not exists public.bp_contacts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.bp_tenants(id) on delete cascade,
  e164 text not null,
  name text not null default '',
  email text not null default '',
  notes text not null default '',
  opted_out boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, e164)
);

create table if not exists public.bp_calls (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.bp_tenants(id) on delete cascade,
  number_id uuid references public.bp_numbers(id) on delete set null,
  session_id text not null unique,
  control_id text not null default '',
  direction text not null check (direction in ('incoming','outgoing')),
  from_e164 text not null,
  to_e164 text not null,
  flow text not null default '',
  status text not null,
  handled_by text not null default '',
  bridged boolean not null default false,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_secs integer not null default 0,
  ai_secs integer not null default 0,
  conversation_id text,
  transcript jsonb not null default '[]'::jsonb,
  summary text not null default '',
  recording_key text,
  voicemail boolean not null default false,
  heard boolean not null default false,
  text_back text not null default ''
);
create index if not exists bp_calls_tenant_idx on public.bp_calls (tenant_id, started_at desc);
create index if not exists bp_calls_from_idx on public.bp_calls (tenant_id, from_e164);

create table if not exists public.bp_messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.bp_tenants(id) on delete cascade,
  number_id uuid references public.bp_numbers(id) on delete set null,
  contact_e164 text not null,
  direction text not null check (direction in ('incoming','outgoing')),
  body text not null default '',
  media jsonb not null default '[]'::jsonb,
  status text not null,
  error text,
  kind text not null default 'person' check (kind in ('person','auto_reply','text_back','follow_up','help','alert')),
  read boolean not null default true,
  telnyx_id text unique,
  created_at timestamptz not null default now()
);
create index if not exists bp_messages_thread_idx on public.bp_messages (tenant_id, contact_e164, created_at desc);

create table if not exists public.bp_assistants (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.bp_tenants(id) on delete cascade,
  number_id uuid not null unique references public.bp_numbers(id) on delete cascade,
  enabled boolean not null default false,
  config jsonb not null,
  telnyx_assistant_id text unique,
  sync_status text not null default 'draft' check (sync_status in ('draft','live','error')),
  sync_error text,
  updated_at timestamptz not null default now()
);
create index if not exists bp_assistants_tenant_idx on public.bp_assistants (tenant_id);

-- Leads, messages taken and appointment requests from the AI receptionist.
create table if not exists public.bp_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.bp_tenants(id) on delete cascade,
  kind text not null check (kind in ('lead','message','appointment')),
  source_id text not null unique,
  contact_e164 text not null default '',
  data jsonb not null,
  status text not null default 'new' check (status in ('new','confirmed','done')),
  created_at timestamptz not null default now()
);
create index if not exists bp_requests_tenant_idx on public.bp_requests (tenant_id, created_at desc);

-- One row per thing used. (kind, source_id) makes a repeated webhook harmless.
create table if not exists public.bp_usage (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.bp_tenants(id) on delete cascade,
  kind text not null check (kind in ('call_minutes','texts','ai_minutes','provider_cost')),
  source_id text not null,
  qty numeric not null,
  at timestamptz not null default now(),
  unique (kind, source_id)
);
create index if not exists bp_usage_tenant_idx on public.bp_usage (tenant_id, at);

create table if not exists public.bp_payments (
  id text primary key,
  tenant_id uuid not null references public.bp_tenants(id) on delete cascade,
  amount_cents integer not null,
  status text not null check (status in ('paid','failed')),
  detail text not null default '',
  at timestamptz not null default now()
);

create table if not exists public.bp_webhook_events (
  id text primary key,
  provider text not null check (provider in ('telnyx','stripe')),
  type text not null,
  status text not null check (status in ('processing','done','failed','ignored')),
  attempts integer not null default 1,
  error text,
  tenant_id uuid,
  received_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bp_webhook_events_idx on public.bp_webhook_events (received_at desc);

create table if not exists public.bp_logs (
  id uuid primary key default gen_random_uuid(),
  level text not null check (level in ('info','warn','error')),
  area text not null,
  message text not null,
  tenant_id uuid,
  at timestamptz not null default now()
);
create index if not exists bp_logs_at_idx on public.bp_logs (at desc);

create table if not exists public.bp_tickets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.bp_tenants(id) on delete cascade,
  subject text not null,
  status text not null default 'open' check (status in ('open','answered','closed')),
  urgent boolean not null default false,
  thread jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bp_tickets_tenant_idx on public.bp_tickets (tenant_id, updated_at desc);

-- Row security on and no policies at all: a signed-in customer with the public
-- key reads nothing here directly. Every read goes through the server, which
-- takes the business from the membership row and leaves out what is not theirs
-- to see, such as provider ids and what each number costs the platform.
do $$
declare t text;
begin
  foreach t in array array['bp_tenants','bp_members','bp_plans','bp_config','bp_subscriptions','bp_number_orders',
    'bp_numbers','bp_contacts','bp_calls','bp_messages','bp_assistants','bp_requests','bp_usage','bp_payments',
    'bp_webhook_events','bp_logs','bp_tickets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Recordings and voicemail. Private: played through a short signed link after
-- an ownership check.
insert into storage.buckets (id, name, public)
values ('business-phone', 'business-phone', false)
on conflict (id) do nothing;
