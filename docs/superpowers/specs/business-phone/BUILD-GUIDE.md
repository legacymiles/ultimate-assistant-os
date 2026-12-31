# Building the real pages (read all of this first)

The owner approved the drawings in `design/pages/`. Your job: turn your drawings into real React pages that look THE SAME and really work. Repo root is this worktree; run everything from it.

## Read first
1. `design/pages/GUIDE.md` sections "Look", "Words", "What the product really does" (they still bind you; ignore its file/skeleton parts and example data).
2. Your drawings: `design/pages/<page>.html` + its `<page>.js`, and `design/pages/shots/<page>-1440.png` / `-390.png` (LOOK at them; they are the target).
3. Shared code in `src/components/business-phone/`: `Dash.tsx` (useDash), `ui.tsx`, `api.ts`, `format.ts`, `Voice.tsx`, `line.ts`, `icons.tsx`, `CallText.tsx`, `Site.tsx`, `Login.tsx` (a finished page: copy its style). Shapes: `src/lib/business-phone/types.ts`. Then the API routes your pages call under `src/app/api/business-phone/` (they are the contract; read them, do not guess).

## How a page is made
- Route file `src/app/apps/business-phone/(site)/<x>/page.tsx`, `src/app/apps/business-phone/dashboard/<x>/page.tsx` or `src/app/apps/business-phone-admin/<x>/page.tsx`: a tiny server file with `metadata.title` that renders a component from `src/components/business-phone/<Name>.tsx`. Frames, fonts, toasts and base styles are already in the layouts.
- The page's own styles were converted for you: import `./css/<page>.css` and wrap the page in `<div className="pg-<page>">` (or fragment-free wrapper). Every rule in it is scoped to `.bp :where(.pg-<page>)`. You own that file: fix it, add to it, remove what the mock-up switch needed. `home` and `overview` had no page styles (they live in base.css), their files are empty and yours to fill.
- Links: `next/link` with `to("pricing")`, `to("dashboard/calls")`, `admin("customers")` from `@/lib/business-phone/brand`. The name is `BRAND`, never typed out.
- Reading: `const calls = useApi<T>("me/calls?show=missed", 20)` then `<Loaded from={calls}>{(d) => ...}</Loaded>` (loading, failure with Try again, not-connected, all handled). Pass a refresh in seconds on lists that change by themselves.
- Writing: `const { busy, run } = useDo()`; `run(async () => { await api("me/x","PATCH",body); ... }, "name", (e) => e.code === "extra_charge" ? (handle, true) : undefined)`. Failures show themselves in plain words. `const { toast } = useSay()`; `toast("Removed.", undo)` only offers Undo if undo truly reverses it on the server.
- After changing something shared call `reloadMe()`, `numbers.reload()` or `contacts.reload()` from `useDash()`. `call(e164)` and `text(e164)` open the shared sheets. `nameOf`, `lineName`, `tz` (pass tz to every date formatter).
- Dialogs: `<Sheet title onClose>`; forms: `Field`, `Switch`, `Go`, `Tabs`, `Meter`, `Li`, `St`, `Empty`.

## Must hold
- **Nothing pretend.** No example people, numbers, calls or figures as if real. Dashboard and admin show only what the API returns. The marketing site may show example calls when labelled as examples (as drawn). Drop every "Mockup view" switch and "Example data" line. If the drawing shows something the API cannot do, leave it out and report it; if a small missing field blocks an approved feature, report it.
- Every control works. Nothing is a dead end. Empty, loading, failed, not connected, no plan, plan limit, and "you are not the owner" (403) are all handled in plain words with a way on.
- `catch {}` without a written reason fails the build. Failures a person triggers go through `api()`/`useDo()` or `reportCaught(e, "business-phone/<step>")`.
- One `data-standout` and one `data-component` per page, as in the drawing. 44px targets, 16px text, works at 1440, 820 and 390, keyboard, focus, reduced motion (`calm()`), no sideways scroll.
- Never the provider's name outside admin. Strict TypeScript, no `any`, no new packages. Compact code in the style of `Login.tsx`; comments only where the reason is not obvious. Reuse; do not re-create shared parts.
- **Own only your files.** Never edit the shared files above, `css/base.css`, layouts, API routes, `src/lib/**`, config or another agent's page. Need a shared change? Work around it in your page CSS and put it in your report.
- Do not commit, stash, switch branch, install, delete files, or start/stop servers. Never print or open `.env.local`.

## Checking (a dev server is already running on http://localhost:3467 with local example data, no accounts, nothing connected)
- First open of a page compiles for up to a minute; that is normal. Others share the server and its data: restore what your tests change.
- `node docs/superpowers/specs/business-phone/check-live.mjs dashboard/calls --out <scratch>/shots-<you>` must print 0 faults; then LOOK at the 1440 and 390 pictures beside the drawing and fix differences.
- Then a short playwright-core script of your own in the scratch folder (see how check-live.mjs loads it): click every control and prove each does what it says, including after a reload; force the states you cannot reach with `page.route` (empty lists, 500, 503 `{"error":"...","code":"not_connected"}`, 403, a connected account). Local sign-in is always the owner of "Harbor Plumbing", who is also the platform owner.
- Types: `node ../../../node_modules/typescript/bin/tsc -p <scratch>/tsconfig.bp.json` (20 s) prints nothing for your files.
- One browser at a time, keep each script under a minute.
- Scratch folder: `C:/Users/honey/AppData/Local/Temp/claude/s/539167700048/scratchpad`

## Report (under 250 words)
Pages done, what you clicked and saw (counts), anything not working or not covered, API or shared changes needed with exact detail.
