# Video Director Chat — spec and reuse plan

Status: **awaiting the owner's approval** (look + four decisions at the end). Mockup:
`docs/mockups/video-director-chat/index.html`.

## End goal

A director that gets better at each kind of video over time. A workflow is not a button. It is a
versioned skill with its own method, its own H3 strategy and its own test record, and Jarvis
writes the skill itself and proves it on real H3 clips. The app is the place where that learning
shows.

**Named quality bar:** OpenArt Director (`openart.ai/suite/director`) for the interface. The skill
engine is held to: every listed workflow has a v1 skill, and every *tested* workflow has a real
attempt history with scores taken from frames of the actual clip.

**Depth:** plain-commercial. It is an owner-only app inside the existing signed-in hub, so the
hub's own login, RLS and admin cover the Foundation. There is no second tenant and no billing.

## What OpenArt Director actually does (studied 2026-12-14, signed out)

- **Shell:** a left rail with Agents (Chat / Director), Tools, Assets (Director Projects,
  Character & World, Brand kit, Media, Workflows) and Inspire. The field is `#090A0A`. Type is
  Bricolage Grotesque, 600 weight, tight tracking. The headline fades from white to 30% white.
- **Home:** a "Vibe Direct Your Next Video" stage. A pink-to-violet glow rises from below behind a
  dark composer (radius 32 px, tiptap): `+` attach, model picker, "Guide me", mic, send. Below it
  sit three white suggestion pills, a **Quick Starts** grid of 12 cards with photos, example
  projects, and **Inspirations** tabs per category.
- **Intake per workflow** (`?quickStart=<id>`): a modal with an example carousel on the left and
  workflow-specific slots on the right. The primary button reads "Direct my …".
  - **Music Video** first asks for a type (Narrative / Lyrics / Visualizer), then the song
    (upload or Suno link), who is in it (import or describe a character) and the visual direction.
  - **Product Ads** asks for up to 8 product images (or a link), the product's name, and why it is
    worth buying.
  - **Micro Drama** asks for up to 4 cast members (import or describe), what happens, and a vibe
    (Romance / Thriller / Comedy / Horror / Custom).
- **Workspace:** behind a sign-in, so it was **not inspected**. The tutorials ("OpenArt Director
  Is Next Level AI Video!") show chat on one side and a scene/shot board on the other. The
  mockup follows that pattern. If the owner signs in to OpenArt in the browser pane, I can study
  the real workspace before building it.

## What already exists and gets reused (audited on `main`)

| Need | Reuse | Notes |
|---|---|---|
| Workflow + skill text | `src/lib/studio/workflows.ts` (134 workflows) + `src/lib/studio/skills/<id>.md` | Director workflows point at a Studio workflow where one exists. Only missing ones get new skill files |
| Skill versions + status | `src/lib/studio/cardVersions.ts` + `server/cardVersions.ts` (`propose`, `setStatus`, `rollback`, `liveVersion`; experimental → validated → production; source `reverse-engineer`) | This is the "Skill Versions" store. Nothing new is needed |
| Skill resolution in chat | `loadSkillsFor` (owner edit → production version → repo file) + `studioContext` | The director chat gets the right skill for free |
| The chat itself | `/api/jarvis/chat` with `workflows`, `characters`, a new lane `director` in `jarvis-chat/purposes.ts`. The `studio_storyboard` / `studio_generate` / `studio_score` tools run in the browser through `ChatTab.act()` | One harness, so it passes `check:chats`. No second chat loop |
| Storyboard + shots | `src/lib/studio/storyboard.ts` (`Storyboard`, `Shot`, `shotPrompt`, `h3Form`) + `preflight.ts` | The board on the right of the workspace is this type |
| H3 render, single clip | `src/lib/studio/render.ts` `runRender` → studio-bridge `:42010` (free, PC) | Cloud path (opt-in only): `/api/auteur/generate` → RunPod H3 |
| H3 film | `src/lib/studio/film.ts` `startFilm` / `watchFilm` | Stitched export |
| Unattended test renders | H3 Lab worker: `/api/h3-lab/worker/{claim,result,upload}` + `tools/h3-lab-worker`, clips in bucket `h3-lab` | Tests keep running with the tab closed |
| Clip measurement | `tools/h3-lab-worker/lib/measure.mjs` (freezes, cuts, SSIM) + `h3-lab/score.ts` `combineScores` | Measured half of the score |
| Clip judging | `h3-lab/server/brain.ts` `judgeAsk` and `video-hub/server/checks.ts` `judgeClip` + `video-swap/frame.ts` `filmstrip` | Judged half of the score. Extended to an 8-category rubric |
| Characters | `src/lib/studio/useCharacters.ts` (Photos + Profiles faces) | Cast board and replace |
| Uploads / clips | `blobStore.signedUploadUrl` + `docStore.writeDoc` (server_docs) | Same pattern as Personas media |
| Reverse Engineer | H3 Prompt Lab › Video Reverse Engineering storage: `video-knowledge` Studies, `video-recreation` attempts, `studio-card-versions`, bucket `h3-lab` | See decision 2 |
| Skill export to every device | `saveSkill` (`jarvis/server/skills.ts`), precedent `h3-lab/lab` `guide.publish` | "Final System Prompt" also becomes a real Claude skill |

## New code (only what is missing)

```
src/app/apps/video-director/page.tsx
src/components/video-director/      DirectorHome, IntakeSheet, Workspace, StoryboardBoard,
                                    CastBoard, RefTray, SkillLab, LabTree, AttemptCompare
src/lib/video-director/             pure + tests:
  workflows.ts    the 23 starter workflows → Studio workflow ids, intake slots, category
  skill.ts        DirectorSkill record (below), lint, merge into a card version
  rubric.ts       8 categories + workflow-specific weights → overall, the 7.0 pass rule
  loop.ts         the test loop state machine: concept → prompts → render → judge → revise → stop
  lab.ts          the folder tree (index doc over the existing stores), attempt numbering, never overwrite
  refs.ts         reference roles (character/location/object/style/inspiration/music/footage) + "ask" rule
  project.ts      production record, status steps
  server/         store.ts (projects + workflow docs), author.ts (one sentence → skill v1), judge.ts
src/app/api/video-director/{projects,workflows,author,test,lab,media}/route.ts
```

### The workflow skill record

```ts
interface DirectorSkill {
  id: string; name: string; category: "film"|"music"|"style"|"commercial"|"custom";
  studioWorkflow?: string;          // existing Studio workflow it extends
  version: number; status: "experimental"|"validated"|"production";
  systemPrompt: string;             // the specialist's full instructions
  method: string[];                 // production steps in order
  intake: InputSlot[];              // which inputs the intake sheet shows
  cinematography: string[]; continuity: string[];
  h3: { form: "ref2va"|"fl2va"; shotSec: [number, number]; refOrder: string[]; template: string };
  rubric: { category: string; weight: number; passLine: string }[]; // 8 base + specialist checks
  best?: { attempt: number; score: number };
  history: { version: number; changed: string; attempts: number[] }[];
}
```

Shared director ability (the `film-plan` doctrine, continuity, H3 prompt discipline) lives once
in the lane. Each workflow adds only its specialism, so a new workflow never copies the app.

### Create a workflow from one sentence

`author.ts` runs four passes: classify the format → field research (`jarvis-search`, Scholar
pass) → write every DirectorSkill field → lint (every field present, an H3 template that fits the
`h3-prompt` length rule). The result is saved as card version v1 with status **experimental**, and
a Lab folder is created. The skill is editable in the Skill Lab.

### The test loop (honest by construction)

1. The concept and shot prompts are written from the skill. That is 1–2 shots of 5 s at 832×480.
2. Renders queue to the H3 Lab worker on the PC. Each attempt gets its own folder number, and
   folders are never overwritten.
3. The score comes from the clip: measured (freezes, cuts, SSIM drift) plus judged (a vision
   model looks at 8 frames against the rubric). Eight categories are each scored 0–10, then
   weighted into the overall score.
4. Below 7.0, the reviser rewrites the skill from the judge's notes. The change is recorded as a
   prompt diff, and the next version is tested.
5. The loop stops at ≥ 7.0 (status becomes validated), at the render budget, or on a failure. The
   report states which. A failed or missing render is recorded as a failure and never scored.

## Acceptance (from the brief)

The brief's §13 checklist is the gate, plus the house standard: design check 0 fails, Feature
Legibility 0 fails, `jury` ≥ 8.5. `npm run verify` must pass, Video Studio's own tests must still
pass, and its routes must be untouched.
