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
