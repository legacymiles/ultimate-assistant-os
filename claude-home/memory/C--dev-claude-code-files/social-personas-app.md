---
name: social-personas-app
description: "Social Personas at /apps/social-personas — posting AGENTS filed under a nickname, each with a profile picture, @handle and an about-me.md injected into every generation, plus a self-improving engagement loop (deconfounded lever effects, 90% CIs, versioned lesson sets) and approve-first Facebook publishing"
metadata: 
  node_type: memory
  type: project
  originSessionId: 8a5b4349-aaac-490f-8bf6-204d47ab8814
  modified: 2026-11-01T12:00:00.000Z
---

Built 2026-09-19. Rebuilt 2026-11-01 as a persona-agent system (board `version: 2`, same
blob key `social-personas:v1`, migrated in place on read — the old flat `niche` becomes the
nickname rather than being guessed at).

**Shape.** NICKNAME ("Trolling agent") is the shelf; one or more PERSONAS sit under it, each
with `username`, `avatar`, and `aboutMe` + `aboutMeHistory`. Nicknames are DERIVED from the
personas, never stored as their own records, so a rename cannot orphan a row. Ships seeded
with Barry Knows Things (`seed.ts`) and six weeks of history.

- **`learn.ts` is the product.** Maturity gate (48h + reach) → comment-weighted composite,
  robust-z within reach tiers → additive back-fitting over 3 passes (co-occurring levers split
  credit) → shrinkage by `K_LEVER = 4` → 90% t-interval on a POOLED variance → tier → ranked by
  **`ciLo`, never the mean**. That one choice is what stops n=2 beating n=40.
- **n=1 is deliberately not identified**: its interval is widened to span zero, because a single
  observation cannot separate "this lever works" from "that post did well".
- The pooled variance is not optional — a cell's own sd at n=2 collapses when both points clip,
  and hands a fluke a confident-looking interval.
- `planBatch` reads the LIVE effects, not `lessonLog`. Deriving it from the stored log made the
  day's ideas depend on whether a derivation had run yet; on first load it had not, so the ideas
  came out generic while the Learning tab showed the real winner.
- Lesson sets are append-only; the **diff between versions is the visible self-improvement**.
- Seed data encodes three traps the tests assert: a DECOY (`fb_i2`, most views/likes/shares,
  scores near the bottom), a TRAP (`fb_bp1`, best rate at n=1, must stay unproven), and a real
  7-post pattern that reaches `proven`.
- `about-me.md` goes into the prompt FIRST and WHOLE as a STYLE LOCK, ahead of the numbers.
- Publishing: `/api/social-personas/publish` refuses without `confirm: true`; the policy guard in
  `formats.ts` runs again on the exact text. Auto-publish ships off. FB scopes now include
  `pages_manage_posts` + `read_insights` (reach, without which there is no rate to learn from).

**Gotcha that cost an hour:** an OpenRouter call can return an EMPTY reply with
`finish_reason=length` — the model spent the whole `max_tokens` on reasoning and wrote nothing.
It reads as a refusal or a timeout and is neither. `ai.ts` now takes `reasoningEffort` and the
ideas route passes `"low"`; the empty-reply error also prints finish_reason and token use.
The ideas route additionally retries once on malformed JSON (this persona writes quoted speech,
and a stray `"` broke the batch).

Older notes that still hold: OAuth tokens live in server_docs keyed by `connectionId`, never in
the blob; **OpenRouter refuses video under $1 balance (402)** and the gateway then 400s on
`video_url`, hiding the real cause; Chrome's `scrollIntoView` returns a Promise, so never write
`useEffect(() => el.scrollIntoView())`.

Related: [[hub-ai-provider]], [[ai-rankings-app]]
