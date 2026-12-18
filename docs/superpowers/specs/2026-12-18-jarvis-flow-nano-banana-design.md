# Jarvis Flow — a Nano Banana drawer for Claude Code sessions

**Date:** 2026-12-18
**Status:** approved, building

## Why

Nano Banana 3 is better than Flux 2 Klein at photorealism, legible text and
reference-following, and it takes up to 14 reference images. There is no free
way to reach it:

- **Flow has no API.** Nothing in Flow's help pages, the Gemini API docs or the
  pricing page documents developer access to `flow.google.com`.
- **The Gemini API has no free tier for it.** `gemini-nano-banana-3` is listed
  as "Not supported" on the free tier — paid only, Tier 1 = 100 RPM / 1,000 RPD
  at ~$0.0336 per 1K image.

The owner's Flow subscription quota is therefore the only free door, and the
only way through it is a browser.

## The quotas this is built around

From <https://support.google.com/flow/answer/16729550>:

| | No plan | Plus & Pro | Ultra |
|---|---|---|---|
| Nano Banana 3, native 1K | 20/day | 150/day | 600/day |
| NB 2.1 + 2 Lite (shared pool) | 400/day | 1,000/day | 1,000/day |
| NB3 native 2K | — | 75/day | 300/day |

Rules that the quota ledger must encode:

- Images cost **0 Flow credits**. They sit outside the credit system on their
  own daily caps, so the monthly credit balance is irrelevant here.
- A pool resets **24h after the first generation with that model or shared
  pool**, not at midnight.
- Failed and safety-blocked generations **do not count**.
- NB 2.1 and NB 2 Lite share one pool.

## Decisions

| Decision | Why |
|---|---|
| **Separate Google account, separate Chrome profile** | Owner, 2026-12-18: *"lets just use another gmail ... i dont want to risk my main account."* Automated access is against Google's terms and enforcement lands on the whole account. A throwaway account bounds the loss to this feature. |
| **Claude Code sessions are the only caller** | Owner's pick. No hub lane, no Jarvis tool, nothing under `src/`. The scarce NB3 quota goes to build artwork, not to whatever app happens to run. |
| **Per-set ladder, not per-day** | Owner, 2026-12-18: *"only the first image is generated with nb3 then the second goes to nano 2.1."* The first image of a set establishes the look on NB3 and is then **attached as a reference** to every later image in that set on 2.1. A set of six costs one NB3 call, not six. |
| **Hybrid driving (approach C)** | Actions are real clicks in a real signed-in browser; the finished image is read from the **network response those clicks cause**, not scraped from the DOM. The fragile half becomes the robust half, and the bytes are full resolution instead of a thumbnail. |
| **Real headful Chrome, positioned off-screen** | Owner picked "no window you see". True headless is the profile Google challenges hardest. `--window-position=-3000,-3000` gets an unwatched desktop without the detection penalty. |
| **Its own folder, `tools/jarvis-flow/`** | `jarvis-bridge/browser.mjs` keeps a single module-level context bound to `out/browser-profile`, which is signed into the owner's main account. Sharing it is the exact account mixing this design exists to avoid. |

## Architecture

Five units. A Flow redesign should only ever break one of them.

| Unit | Job | Depends on |
|---|---|---|
| `flow-profile.mjs` | Owns the dedicated Chrome profile, off-screen. Hands back a signed-in Flow page. Reports signed-in / signed-out. | Playwright |
| `flow-draw.mjs` | Page + prompt + model + refs → image bytes. **The only file that knows Flow's UI.** | `flow-profile` |
| `flow-quota.mjs` | **Pure.** Per-pool daily counts with the 24h-from-first-generation reset. No browser, fully unit-testable. | nothing |
| `flow-set.mjs` | **Pure.** The ladder: image 1 → NB3, images 2..n → 2.1 with image 1 attached. Decides, never fetches. | `flow-quota` |
| `flow.mjs` | CLI: `flow draw "prompt" --count 6 --out ./art`. Orchestrates, writes files, prints the log. | all of the above |

Plus a `jarvis-flow` skill, so a session reaches for this instead of defaulting
to Flux 2 when a build needs real artwork.

### Fallback ladder

1. NB3 for image 1 of a set.
2. NB3 pool dry → the set opens on 2.1 instead.
3. Both Flow pools dry → Flux 2 on WanGP, with a log line saying so, so a build
   never stalls.

### State

One JSON ledger beside the profile, `out/flow-quota.json`: per pool, the
timestamp of the first generation in the current window and the count since. No
database, no migration.

## What the owner does, once

Account creation and passwords are the owner's, never Claude's. First run opens
a **visible** window on `flow.google.com`; the owner signs in by hand with the
separate Gmail; every run after that is already signed in and off-screen. Same
convention `jarvis-bridge` already uses for its own profile.

## Testing

- **Unit, no browser:** quota arithmetic, the 24h reset boundary, the shared
  2.1/2-Lite pool, and the ladder's model choice per position in a set.
- **Live:** sign-in survives a full restart; a real set drawn on real Flow with
  NB3 first and 2.1 after; the files opened and confirmed to be real images
  matching the prompt; and, with a pool marked spent, a confirmed step-down
  rather than a failure.

"Done" is not said without that live evidence.

## Known risks, accepted

- **Terms of service.** Scripted access to Flow is against Google's terms. The
  separate account is the mitigation, not a fix.
- **Fragility.** Flow is a Labs product; Nano Banana Pro retires 2026-12-22.
  Expect `flow-draw.mjs` to need reworking every month or two. Every other unit
  is insulated from it by design.
