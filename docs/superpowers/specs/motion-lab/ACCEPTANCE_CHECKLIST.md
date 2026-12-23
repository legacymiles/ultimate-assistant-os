# Motion Lab — Acceptance checklist

> Phase 8. Every box needs evidence (a command and its result, a screenshot path, a URL). The
> Project Auditor ticks these, never the agent that built the thing. `acceptance.mjs` writes
> ACCEPTANCE_REPORT.md with the requirements matrix this checklist leans on.

## The 15 non-negotiables
- [ ] 1 A mockup is not the app: the RUNNING app was tested, not the prototype — evidence: {{…}}
- [ ] 2 Every visible control does something — click-audit dead-button = 0 — {{…}}
- [ ] 3 Every page reachable by real navigation — flowmap "One connected app" + no planned-page-unreachable — {{…}}
- [ ] 4 No fake buttons (no-op handlers, alert("coming soon"), disabled forever) — {{…}}
- [ ] 5 No dead links — click-audit dead-link = 0 — {{…}}
- [ ] 6 No placeholder backend presented as done (every "saved" really persists — reload journey) — {{…}}
- [ ] 7 No simulated auth presented as real (hashed passwords / real provider, server-checked session) — {{…}}
- [ ] 8 No hard-coded sample data where persistence is required (seed lives in the DB, not the component) — {{…}}
- [ ] 9 Every form validates (inline errors) and submits for real — {{…}}
- [ ] 10 Every important journey tested — every must-feature VERIFIED in the matrix — {{…}}
- [ ] 11 Phone (390) and desktop (1440) both checked, screenshots looked at — {{…}}
- [ ] 12 Existing working features still work (previous journeys all re-run green) — {{…}}
- [ ] 13 No approved requirement silently removed (feature ledger diff vs last approval) — {{…}}
- [ ] 14 No unresolved critical failure — {{…}}
- [ ] 15 Clean code: no dead files, no commented-out blocks, no TODO in shipped paths — {{…}}

## Security gate (Crisp's pre-publish check)
- [ ] No secrets in code or client bundles (`git grep -nE "sk-|eyJhbGci|service_role"`) — {{…}}
- [ ] Every write route checks the session; every read of user data checks the owner — {{…}}
- [ ] RLS on every user table / server-side ownership checks — {{…}}
- [ ] Input validated server-side; no string-built SQL — {{…}}
- [ ] Debug flags / verbose errors off in production — {{…}}
- [ ] Login rate-limited, no account-existence timing leak, sessions expire server-side — {{…}}
- [ ] Body size capped (request aborted), JSON content-type + Origin checked on writes (CSRF) — {{…}}
- [ ] Secure cookies outside localhost, security headers set, CSV exports formula-safe — {{…}}

## Design gate (house standard)
- [ ] design check 0 fails · Feature Legibility 0 fails · jury {{score}} ≥ 8.5 — {{…}}

## Deployment
- [ ] Deployed to {{URL}} / or: runs locally with `{{start command}}` — {{…}}
