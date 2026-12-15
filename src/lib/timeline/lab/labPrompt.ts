// ---------------------------------------------------------------------------
// What a Build Lab turn sends: the operating instructions, the project as it
// stands (the rendered Master Remake Prompt, the whole inventory, the current
// prototype), and the one answer format the engine reads back (parseTurn).
// Pure, so the tests can read exactly what the model is told.
// ---------------------------------------------------------------------------

import { OPERATING_PROMPT } from "./operatingPrompt";
import { plainReply, PRIORITIES, renderMasterPrompt, SECTIONS, STATUSES, STATUS_MEANING, type Lab } from "./engine";

export const ANSWER_FORMAT = `## How to answer — this lab reads your answer as data

Answer with ONE JSON object and nothing else: no prose before or after it, no code fence. Leave out any field you are not changing.

{
  "reply": "What you say to me, in plain sentences. Short. Say what you changed and why; ask one question only if something essential is missing.",
  "kind": "app" | "website" | "game",
  "opening": "The prompt's first sentence, starting \\"Create an app that…\\", \\"Create a website that…\\" or \\"Create a game that…\\".",
  "sections": { "<section id>": "The WHOLE section, rewritten — never a patch or an addition at the end." },
  "proposals": [ { "name": "…", "purpose": "…", "detail": "how it would work", "why": "why it makes the product better and what it connects to", "priority": "${PRIORITIES.join('" | "')}", "when": "now" | "later", "where": "where it appears", "dependsOn": "…" } ],
  "featureEdits": [ { "name": "an existing feature's exact name", "purpose": "…", "detail": "…", "where": "…", "interactions": "…", "backend": "…", "dependsOn": "…", "integrations": "…", "tests": "…" } ],
  "statusChanges": [ { "name": "exact feature name", "status": "${STATUSES.join('" | "')}" } ],
  "prototype": "<!doctype html>… a COMPLETE self-contained HTML document …",
  "decisions": [ "every decision still open, as the full current list" ],
  "summary": "one line for the version history, e.g. Added the before/after slider to Versions"
}

Section ids: ${SECTIONS.map((s, i) => `${s.id} (${i + 1}. ${s.title})`).join(", ")}.

Rules for the answer:
- Suggestions go in "proposals" and stay Proposed until I approve them. Never put a suggestion in "featureEdits" or "statusChanges" yourself; only move a feature to approved when I have said yes to it in this conversation.
- When I approve, change or remove something, rewrite every section it touches, whole, and set the features' statuses to match. A feature I asked to drop becomes "removed", never silently deleted.
- The feature list itself is written out from the inventory, so the "features" section is only the prose about how the features fit together.
- "prototype" is only for when the prototype should change. It is the WHOLE document every time: one file, all CSS in a <style>, all behaviour in inline <script>, no external scripts, no network calls (it runs offline in a sandbox), Google Fonts allowed. Make it a real clickable prototype: working navigation between screens, tabs, modals, realistic example content, responsive from phone to desktop, with empty, loading and error states where they matter. It must look premium and specific to this product — never a generic dashboard.
- Keep every approved requirement. If you are unsure whether something is approved, ask instead of guessing.`;

/** The statuses, in the words the inventory uses. */
const statusKey = STATUSES.map((s) => `${s} — ${STATUS_MEANING[s]}`).join("\n");

/** Compact enough to send every turn; complete enough that nothing is guessed. */
export function inventoryText(lab: Lab): string {
  if (!lab.features.length) return "(The inventory is empty.)";
  return lab.features
    .map((f) => {
      const bits = [`- ${f.name} [${f.status}${f.priority ? `, ${f.priority}` : ""}]`];
      for (const [label, v] of [
        ["purpose", f.purpose],
        ["does", f.detail],
        ["where", f.where],
        ["use", f.interactions],
        ["backend", f.backend],
        ["depends on", f.dependsOn],
        ["integrations", f.integrations],
        ["tests", f.tests],
        ["why suggested", f.why ?? ""],
      ] as const) {
        if (v.trim()) bits.push(`  ${label}: ${v.trim().replace(/\s+/g, " ").slice(0, 600)}`);
      }
      return bits.join("\n");
    })
    .join("\n");
}

export function labSystem(lab: Lab): string {
  const proto = lab.prototype
    ? `## The current prototype (edit THIS document when I ask for prototype changes)\n\n${lab.prototype.html}`
    : "## The current prototype\n\nThere is no prototype yet. Build one as soon as there is enough to show.";
  const rejected = lab.rejected.length ? `\n\nRecommendations I already rejected — do not suggest them again: ${lab.rejected.map((r) => r.name).join(", ")}.` : "";
  const unfolded = lab.unfolded.length
    ? `\n\nI approved these with a button since the prose was last rewritten. Fold them into every section they touch on your next answer: ${lab.unfolded.join(", ")}.`
    : "";
  const pics = (lab.references ?? []).filter((r) => r.kind === "image").length;
  const references = (lab.references ?? []).length
    ? `\n\nI showed you the references listed under "Reference material" in the prompt. Follow what each note says to take from it.${pics ? ` ${pics === 1 ? "The picture is" : `The ${pics} pictures are`} attached to my latest message, in the same order, when you can see pictures; if you can't, work from my notes and never pretend you saw them.` : ""}`
    : "";
  return [
    OPERATING_PROMPT,
    `# Where you are working

You are running inside Projects Timeline, in this project's Build Lab. The lab keeps the project record for you: the Master Remake Prompt is assembled from the opening, the twelve sections and the feature inventory every time, and each change you make is saved as a new version. You change the project ONLY through the JSON answer described below — the lab applies it and shows me the result beside this chat.

Feature statuses:
${statusKey}`,
    ANSWER_FORMAT,
    `# The project: ${lab.name}

## The current Master Remake Prompt

${renderMasterPrompt(lab)}

## The feature inventory, every feature with its status

${inventoryText(lab)}${rejected}${unfolded}${references}`,
    proto,
  ].join("\n\n---\n\n");
}

/** The conversation so far, as the model sees it. Recent turns only — the state is in the system prompt. */
export function labMessages(lab: Lab, next: string, keep = 16): { role: "user" | "assistant"; content: string }[] {
  const past = lab.messages
    .filter((m) => !m.error)
    .slice(-keep)
    .map((m) => ({
      role: m.role === "you" ? ("user" as const) : ("assistant" as const),
      // Past answers go back as plain words plus what was really applied. Sending
      // them as {"reply": …} taught weak models that a bare reply is a whole answer.
      content: m.role === "you" ? m.text : plainReply(m.text) + (m.changes?.length ? `\n\n[Applied to the lab: ${m.changes.join("; ")}]` : "\n\n[Nothing was applied to the lab.]"),
    }));
  return [...past, { role: "user", content: `${next}\n\n${ANSWER_REMINDER}` }];
}

/** Ends every request: weak models follow the last thing they read. */
export const ANSWER_REMINDER =
  "(Answer with ONE JSON object in the ANSWER FORMAT. Put every section you change in \"sections\" in full, every feature change in \"featureEdits\" or \"statusChanges\", and the whole new page in \"prototype\" if you change it. Saying you changed something without sending it changes nothing.)";

/** The message a "Fold in" button sends. */
export function foldInRequest(names: string[]): string {
  return `I approved ${names.join(", ")}. Fold ${names.length === 1 ? "it" : "them"} into every section of the Master Remake Prompt ${names.length === 1 ? "it touches" : "they touch"}, fill in each feature's details, and update the prototype if it should show ${names.length === 1 ? "it" : "them"}.`;
}

/** The message "Rewrite the whole prompt" sends (rule 9 on demand). */
export const REWRITE_ALL = "Rewrite the complete Master Remake Prompt now: the opening and all twelve sections, each one whole, consistent with every approved feature and decision. Check it against every requirement approved so far and tell me anything that was missing.";

/** The message "Inspect a build" sends (rule 12), with what the owner pasted. */
export function inspectRequest(report: string): string {
  return `Here is what the coding agent came back with. Compare it against the prototype, the Master Remake Prompt, the feature inventory and the acceptance criteria. In your reply, list visual differences, missing functionality, broken functionality, wrong workflows, backend problems, performance problems and unverified claims as separate groups, then write targeted correction instructions. Move features whose build is wrong to needs-correction and features the report proves work to verified — only when the evidence shows it.\n\n${report}`;
}

/** Everything a coding agent gets: the whole prompt, then the approved prototype as its visual reference. */
/** In Queue takes 4 pictures per request. */
export const HANDOFF_PICTURES = 4;

export function handOffText(lab: Lab, limit = 95_000): string {
  const prompt = renderMasterPrompt(lab);
  const pics = (lab.references ?? []).filter((r) => r.kind === "image").length;
  const sent = Math.min(pics, HANDOFF_PICTURES);
  const picLine = pics
    ? `\n\n(${[`Picture${sent === 1 ? " 1 of the reference material is" : `s 1–${sent} of the reference material are`} attached to this request.`, pics > sent ? `Pictures ${sent + 1}–${pics} are in the project's Build Lab › References.` : ""].filter(Boolean).join(" ")})`
    : "";
  if (!lab.prototype) return (prompt + picLine).slice(0, limit);
  const head = `${prompt}${picLine}\n\n## The approved prototype\n\nThis is the clickable prototype the owner approved in the Build Lab. Treat it as the visual and behavioural reference for every screen it shows; the prompt above wins wherever they differ.\n\n\`\`\`html\n`;
  const room = limit - head.length - 8;
  if (room < 2000) return prompt.slice(0, limit);
  const html = lab.prototype.html.length > room ? `${lab.prototype.html.slice(0, room)}\n<!-- prototype cut short to fit -->` : lab.prototype.html;
  return `${head}${html}\n\`\`\``;
}
