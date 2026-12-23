# Motion Lab — Implementation plan

> Phase 5's order (Crisp's data-first build order — the cure for "mockup with no function"):
> 1 data + seed → 2 the main page on REAL records → 3 forms and interactions that write → 4 the other
> pages → 5 auth + roles → 6 integrations → 7 polish. A checkpoint after every step.
> Parallel work only where files do not overlap — each task names the files it owns.

| # | Task | Agent | Owns files | Depends on | Done when | Status |
|---|---|---|---|---|---|---|
| 1 | {{schema + seed}} | backend-dev | {{db/…}} | — | {{rows readable through the API}} | pending |
| 2 | {{main page on real data}} | frontend-dev | {{app/…}} | 1 | {{journey "…" passes}} | pending |

## Reuse
{{existing components / routes / libs this build reuses instead of rewriting}}

## Risks
{{the hard feature, and how it is de-risked first}}
