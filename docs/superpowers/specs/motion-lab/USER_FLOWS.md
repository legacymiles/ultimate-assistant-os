# Motion Lab — User flows

> Every important task, step by step, with what the user sees at each step and every way it can go
> wrong. Each flow becomes at least one journey test in `tests/journeys/` (TEST_PLAN.md maps them).

## Flow: {{Sign up → first success}}
Covers: {{F1, F2}} · Role: {{user}} · Journey test: `{{signup.journey.mjs}}`

| # | Page | User does | System does | User sees |
|---|---|---|---|---|
| 1 | {{home}} | {{clicks "Get started"}} | — | {{sign-up form}} |
| 2 | {{signup}} | {{submits email + password}} | {{creates account, session cookie}} | {{dashboard with empty state + one obvious first action}} |

Unhappy paths:
- {{email already used}} → {{inline error under the field, form keeps what was typed}}
- {{server down}} → {{plain-English error + Retry button; nothing lost}}

States on the way: loading {{…}} · empty {{…}} · success {{…}} · error {{…}}
