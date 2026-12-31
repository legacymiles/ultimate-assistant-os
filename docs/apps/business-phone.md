# Legacy Line

Route: `/apps/business-phone` · Category: Apps · Live

Record reviewed: 2026-12-31

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- business-phone "what to change"`.

## What it does

A complete business phone company in one site. The public pages sell monthly plans; each customer gets a dashboard with their numbers, calls, texts, contacts, voicemail, billing and an AI receptionist that answers, takes down the job and texts the caller back. The owner's side (/apps/business-phone-admin) runs it: customers, number orders, plans and prices, usage, margins, support, logs, and a Connections page that tests every key and takes the owner's own line live. Numbers, calls and texts are real ones through Telnyx and payments go through Stripe; until those are connected the site says so and sells nothing.

## Features

- **Public website:** Home, Business Phone Lines, AI Receptionist (a demo you can change and ask things), Features, Pricing with a bill estimator, Get Started, Login, and a draft Legal page. Style C "Bold": citron, teal and coral, with one voice line that runs through every page.
- **Get Started:** pick a number, a plan, an account and a business name, then pay on Stripe's page. The order page follows the number until it is active. Choices survive leaving and coming back.
- **Dashboard:** Overview, Phone Numbers (add, name, assign, choose who answers open and closed, greeting, release), Calls (history, filters, recording, transcript, call back by ringing your own phone first), Messages, Contacts, Voicemail, AI Receptionist, Business Settings, Billing, Support with a line check.
- **AI receptionist, one per number:** name, voice, personality, greeting, business facts, questions, services, people to pass calls to, fallback, what to ask, appointment requests, text after the call, minutes limit, and a rehearsal call.
- **Automatic texts:** missed-call text-back, after-hours reply, follow-up. One of each per person every 12 hours. STOP, START and HELP are handled.
- **Owner's side** (`/apps/business-phone-admin`): money in and out with estimated margins, customers (pause, restore), number orders (retry), plans, rates and reviews, support, logs and webhook events, Connections (tests every key, makes the Telnyx profiles, takes the owner's own line live).
- **Billing:** Stripe subscriptions, extra numbers, overage added to the renewal invoice, plan changes, cancel and resume, card and invoices on Stripe's pages.

## Must keep working

- Nothing is sold, and no money is taken, unless Stripe and Telnyx are both connected.
- A number is bought once per order, even when a payment event repeats or the server stops half way.
- Only one payment page is open per customer at a time, and none after a payment went through.
- A customer reaches only their own numbers, calls, texts, recordings, contacts and bill. The tenant comes from the signed-in person, never from the request.
- Webhooks without a valid signature are refused. Provider keys, ids and costs never reach a customer's browser, and customers never read the provider's name.
- Someone who replied STOP is never texted again until they text START.
- A price changed on the owner's side shows on the public pages with no code. People already paying keep their price.
- Appointments are requests that the business confirms. The site never says a time is booked.
- Reviews stay empty until the owner adds a real one.
- Recording is off until switched on, and callers are told.
- On the owner's Overview, what needs the owner comes before the money picture.
- On a phone the call list opens with every call closed, and every filter is on the screen without sliding.
- On Connections a finished step is one short row, with its instructions behind Details.

## Data

The list below cannot see this app's tables, because every read goes through `src/lib/business-phone/server/db.ts`. They are, in `supabase/migrations/20261230000000_business_phone.sql`: `bp_tenants`, `bp_members`, `bp_plans`, `bp_config`, `bp_subscriptions`, `bp_number_orders`, `bp_numbers`, `bp_contacts`, `bp_calls`, `bp_messages`, `bp_assistants`, `bp_requests`, `bp_usage`, `bp_payments`, `bp_webhook_events`, `bp_logs`, `bp_tickets`. Row security is on for all of them with no policies, so only the server reads them. Recordings are files in private storage. With no database key the rows live in `.data/business-phone/` on this computer.

## How to test it

- `npx vitest run src/lib/business-phone`
- `node docs/superpowers/specs/business-phone/tests/run.mjs desktop` (and `phone`, both can run at once): every journey in a real browser, with Telnyx and Stripe replaced by a local stand-in and a throwaway database. Add `--pages` to click through chosen pages, or `--look` to photograph them at both sizes.
- `node docs/superpowers/specs/business-phone/check-live.mjs home dashboard/calls admin/plans`: layout faults at 1440 and 390.
- `node scripts/business-phone-dev-seed.mjs`: example data for a local server.

## Requested, not built yet

- Calls taken inside the browser (today a call rings your own phone first).
- Carrier registration for texting (10DLC) from inside the site. Today it is done in the Telnyx portal and its state is set on the owner's side.
- Moving a number in from another company by self-service. Today it is done in the Telnyx portal, then brought in under Numbers.
- Inviting staff to an account.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/business-phone/(site)` — public
- Page `/apps/business-phone/(site)/features` — public
- Page `/apps/business-phone/(site)/get-started` — public
- Page `/apps/business-phone/(site)/legal` — public
- Page `/apps/business-phone/(site)/lines` — public
- Page `/apps/business-phone/(site)/login` — public
- Page `/apps/business-phone/(site)/new-password` — public
- Page `/apps/business-phone/(site)/pricing` — public
- Page `/apps/business-phone/(site)/receptionist` — public
- Page `/apps/business-phone/dashboard` — public
- Page `/apps/business-phone/dashboard/billing` — public
- Page `/apps/business-phone/dashboard/calls` — public
- Page `/apps/business-phone/dashboard/contacts` — public
- Page `/apps/business-phone/dashboard/messages` — public
- Page `/apps/business-phone/dashboard/numbers` — public
- Page `/apps/business-phone/dashboard/numbers/[id]` — public
- Page `/apps/business-phone/dashboard/receptionist` — public
- Page `/apps/business-phone/dashboard/settings` — public
- Page `/apps/business-phone/dashboard/support` — public
- Page `/apps/business-phone/dashboard/voicemail` — public
- `src/app/api/business-phone/`
- `src/components/business-phone/`
- `src/lib/business-phone/`

### Sign-in & who can use it

- Account sign-up — `src/components/business-phone/GetStarted.tsx`, `src/components/business-phone/auth.ts`
- Email + password sign-in — `src/components/business-phone/auth.ts`
- Google sign-in — one tap + button (src/lib/auth/google.ts) — `src/components/business-phone/Login.tsx`, `src/components/business-phone/auth.ts`
- Needs a signed-in user (requireUser / auth.getUser) — `src/app/api/business-phone/me/route.ts`, `src/lib/business-phone/server/access.ts`
- Owner-only check (requireOwner / isOwner) — `src/lib/business-phone/server/access.ts`

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/business-phone/admin` | owner's sign-in |
| GET POST PATCH | `/api/business-phone/me` | public |
| GET POST | `/api/business-phone/me/billing` | public |
| GET POST | `/api/business-phone/me/calls` | public |
| PATCH | `/api/business-phone/me/calls/[id]` | public |
| GET | `/api/business-phone/me/calls/[id]/recording` | public |
| POST | `/api/business-phone/me/checkout` | public |
| GET POST PATCH DELETE | `/api/business-phone/me/contacts` | public |
| GET POST | `/api/business-phone/me/messages` | public |
| GET POST | `/api/business-phone/me/numbers` | public |
| PATCH DELETE | `/api/business-phone/me/numbers/[id]` | public |
| GET | `/api/business-phone/me/numbers/[id]/check` | public |
| GET | `/api/business-phone/me/overview` | public |
| GET PUT | `/api/business-phone/me/receptionist` | public |
| GET | `/api/business-phone/me/receptionist/sample` | public |
| GET PATCH | `/api/business-phone/me/requests` | public |
| PATCH | `/api/business-phone/me/settings` | public |
| GET POST | `/api/business-phone/me/support` | public |
| GET | `/api/business-phone/public` | public |
| GET | `/api/business-phone/public/numbers` | public |
| POST | `/api/business-phone/webhooks/stripe` | per-account key (no session) |
| POST | `/api/business-phone/webhooks/telnyx` | per-account key (no session) |
| POST | `/api/business-phone/webhooks/telnyx/tool` | per-account key (no session) |
| POST | `/api/business-phone/webhooks/tick` | per-account key (no session) |

### Data & database rules

- _No database, storage or saved data of its own._

### Keys & outside services

- `BUSINESS_PHONE_DATA_DIR` — `src/lib/business-phone/server/db.ts`
- `BUSINESS_PHONE_EMAIL_FROM` — `src/lib/business-phone/server/mail.ts`
- `BUSINESS_PHONE_ORIGIN` — `src/lib/business-phone/server/platform.ts`
- `BUSINESS_PHONE_STRIPE_SECRET_KEY` — `src/lib/business-phone/server/billing.ts`
- `BUSINESS_PHONE_STRIPE_WEBHOOK_SECRET` — `src/lib/business-phone/server/billing.ts`
- `BUSINESS_PHONE_TICK_SECRET` — `src/app/api/business-phone/admin/route.ts`, `src/app/api/business-phone/webhooks/tick/route.ts`
- `HUB_OWNER_EMAILS` — `src/lib/business-phone/server/access.ts`
- `NEXT_PUBLIC_SITE_URL` — `src/lib/business-phone/server/platform.ts`
- `NEXT_PUBLIC_SUPABASE_URL` — `src/components/business-phone/AdminConnections.tsx`, `src/lib/business-phone/server/db.ts`
- `RESEND_API_KEY` — `src/lib/business-phone/server/mail.ts`
- `STRIPE_SECRET_KEY` — `src/lib/business-phone/server/billing.ts`
- `SUPABASE_SERVICE_ROLE_KEY` — `src/app/api/business-phone/admin/route.ts`, `src/lib/business-phone/server/db.ts`
- `TELNYX_API_KEY` — `src/lib/business-phone/server/telnyx.ts`
- `TELNYX_INSIGHT_GROUP_ID` — `src/lib/business-phone/server/assistants.ts`
- `TELNYX_PUBLIC_KEY` — `src/lib/business-phone/server/telnyx.ts`

### Called on a schedule

- .github/workflows/business-phone-tick.yml calls /api/business-phone/webhooks/tick

### Tests

- `src/lib/business-phone/rules.test.ts`
- `src/lib/business-phone/server/db.test.ts`
- `src/lib/business-phone/server/platform.test.ts`
<!-- code:end -->
