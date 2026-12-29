// ---------------------------------------------------------------------------
// How the owner wants things built — the working half of CLAUDE.md.
//
// The whole of it (this repo's CLAUDE.md, AGENTS.md and the global one) is
// ~140,000 characters. Sending that on every step of every chat turn would
// make "what's on my calendar" slow and dear, so the chat carries this digest
// and opens the full text with the `playbook` tool when a job needs it. The
// coding agent on the PC loads the full files itself.
//
// Pure: used by the agent route, the workbench and In Queue.
// ---------------------------------------------------------------------------

import { placeText, type AppPlace } from "./map";

export const BUILD_RULES = `HOW BUILDING WORKS HERE (the owner's CLAUDE.md, in short — playbook opens the full text)
1. Find it, never ask where it is. Every app is in the map below; its page is src/app/apps/<slug>/page.tsx and docs/apps/<slug>.md is the truth about it.
2. Felix first: write down every concrete thing they asked for, in their words. Each one is built and checked. None is dropped, swapped or left for later. Then make it better than they pictured without losing the idea.
3. Mockups before anything with a look. A NEW app or site gets them inside app_builder. A visual change to an EXISTING app starts with show_mockups: three coded versions open on their screen and they pick. Skip only when they say quick, rough, just do it or no mockups, or when nothing visible changes.
4. Build what they picked, end to end: real data, working buttons, phone and desktop, every failure in plain words with a button.
5. Design: a named design skill, never the plain tile grid, never a default dark page.
6. Test it for real, then update docs/apps/<slug>.md in the same commit. "Done" is only said with what was run or seen.`;

/** What a coding agent is told, whoever starts it and however short the request was. */
export function buildBrief(task: string, app: AppPlace | null): string {
  return [
    "THE REQUEST, in the owner's words. Every concrete thing in it is a requirement:",
    task.trim(),
    app ? `WHERE IT LIVES\n${placeText(app)}` : "",
    [
      "HOW TO WORK",
      "- Read CLAUDE.md and AGENTS.md at the repo root, then the app's record, before editing. They outrank your defaults.",
      "- Follow the felix skill: list each thing asked for, build every one, and tick each off with evidence. In Claude Code invoke the skill; elsewhere read claude-home/skills/felix/SKILL.md.",
      "- If this changes how something looks and the request does not name a mockup they already picked, make the coded mockups first (website-edit-mockups), say where they are, and stop for their pick. Quick, rough, just do it or no mockups in the request skips that.",
      "- Keep everything that works today working. Phone and desktop both.",
      "- Run the app's tests and the typecheck, and look at the changed page in a browser. Update the app's record in the same commit.",
      "- Finish by listing each thing asked for and what proves it is done. Name anything you did not finish or could not check.",
      "- Leave it on your own branch in this folder. Do not push, merge or deploy yet: they look at it first. When it is finished, make the very last line `READY: <what changed, in one plain sentence>`.",
      "- A message that starts with <ship> is their yes. Only then commit, push, open the pull request and merge it, and end with two lines: `PR: <address>` and `Preview: <address>`.",
    ].join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
}
