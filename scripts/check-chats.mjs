#!/usr/bin/env node
// ---------------------------------------------------------------------------
// One harness for every Jarvis chat — enforced, not requested.
//
// The owner's ask (2026-12-06): "make sure that this harness is used for all
// future chat bots in my jarvis apps." A line in a document does not do that.
// The next session does not read this conversation, and the cost of a second
// hand-rolled chat is not style — it is a second set of gates, a second brain
// fallback that dead-ends, and a turn that tells the owner "Claude isn't
// signed in on this PC" with a working brain one call away. That bug shipped
// once already.
//
// So this runs inside `npm run verify`, beside check:records, and it fails the
// build. Five rules, each catching one real signature of a second harness:
//
//   1  ONE DOOR.  A file that calls the PC agent's `brain/claude` route is
//      reaching for a brain by hand. Only the door itself may, plus the
//      listed exceptions.
//   2  REGISTERED LANES.  A chat mounted with a purpose nobody registered is
//      how the studios drift apart again.
//   3  A CHAT IS NOT A HARNESS.  A chat component that posts to an API must
//      go through a door, so it inherits the ladder, the step-down note and
//      the gates instead of rebuilding them badly.
//   4  ONE MESSAGE BOX.  A textarea where Enter sends is a chat box. There is
//      one: chat-shell/ChatComposer. ("everytime i say create this universal
//      chat harness it looks different. it needs to have 1 look", 2026-12-29.)
//   5  ONE LOOK.  Only chat-shell/first-light.css may style it. A page gives
//      the chat a place to stand, never a skin.
//
// What this does NOT catch: a brand-new chat written in some third way nobody
// has thought of yet. That is review's job. These five are the ways it has
// actually gone wrong here.
//
// Every exception is listed below WITH ITS REASON, on purpose — a list that
// names why is a list that can shrink. One that is hidden only grows.
// ---------------------------------------------------------------------------

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");

/** The one door. Everything else asks through it. */
const DOOR = "src/lib/jarvis-brain";

/** Rule 1 — who may call the PC's brain route directly, and why. */
const MAY_CALL_BRAIN = {
  "src/lib/jarvis-brain/index.ts": "IS the door: planBrain's own call.",
  "src/components/new-jarvis/NewJarvis.tsx":
    "The chat's plan rung, run BY askBrain — the call is inside the ladder, not around it.",
  "src/lib/recall/agent.ts":
    "Recall's agent predates the ladder and already steps down to the cloud with a note. Worth moving onto askBrain; not worth rewriting blind.",
  "src/lib/realtime-agent/askAgent.ts":
    "Alex talks cloud-FIRST and keeps a deliberate 429 rule the ladder does not model yet.",
  "src/lib/mockup/useCodedMockups.ts":
    "Writes mockups on the owner's plan and falls back to the hub's own route; never a chat turn.",
};

/** Rule 3 — chat components that are not Jarvis chats, and why. */
const NOT_A_JARVIS_CHAT = {
  "src/components/cook-connect/play/ChatPanel.tsx": "Players talking to each other at a card table. No model.",
  "src/components/voice/ChatVoiceButton.tsx": "The Talk button and voice switches. No model.",
  "src/components/image-studio/inspire/Chat.tsx": "Asks an image agent for pictures, not Jarvis for work.",
  "src/components/image-studio/Composer.tsx": "An image prompt box.",
  "src/components/app-builder/Composer.tsx": "An app-builder interview box; the build goes to In Queue.",
  "src/components/app-builder/AgentChat.tsx": "Shows a harness thread's output; it does not think.",
  "src/components/buildflip-2/Composer.tsx": "BuildFlip's own prompt box, its own route.",
  "src/components/queue247/JarvisComposer.tsx": "Files a 24/7 task; the planner thinks on the server.",
  "src/components/ai-live-studio/ChatPanel.tsx": "A live-studio transcript view.",
  "src/components/new-jarvis/ChatView.tsx": "Renders the one chat's blocks; NewJarvis owns the loop.",
  "src/components/recall/AgentChat.tsx": "Recall's own agent — see the Rule 1 note for src/lib/recall/agent.ts.",
  "src/components/jarvis/ChatTab.tsx": "The Studio chat, on /api/jarvis/chat. Carries a lane; see the Jarvis record.",
  "src/components/seedance/SeedanceChat.tsx": "Music Video Studio's director chat, on its own route. Carries a lane.",
  "src/components/seedance/create/TuneChat.tsx": "Tunes one video's edit; its own small route.",
};

/** Rule 4 - textareas where Enter submits that are not somebody talking to an AI, and why. */
const NOT_A_MESSAGE_BOX = {
  "src/components/chat-shell/ChatComposer.tsx": "IS the message box.",
  "src/components/client-review/ClientPortal.tsx": "A client's edit-request form, with pins on their site. A person reads it.",
  "src/components/cook-connect/views/RecipeEditorView.tsx": "The Link field of the recipe form.",
  "src/components/video-director/ReverseEngineer.tsx": "The Video links field. Its chat is the shared one.",
  "src/components/realtime-lucy/RealtimeLucy.tsx": "The live video's prompt: Enter applies it to the stream.",
};

/** Rule 5 - stylesheets that may name the chat's own classes, and why. */
const MAY_STYLE_CHAT = {
  "src/components/chat-shell/first-light.css": "IS the look.",
  "src/components/new-jarvis/new-jarvis-chat.css": "The main Chat room First Light was drawn from; same palette.",
};

const DOORS = [
  "@/lib/jarvis-brain",
  "@/lib/new-jarvis/askEvent",
  "@/lib/new-jarvis/liveChat",
  "@/components/jarvis-chat/",
  "../jarvis-chat/",
  "./JarvisChatPane",
];

function walk(dir, out = [], ext = /\.(ts|tsx)$/) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out, ext);
    else if (ext.test(name)) out.push(full);
  }
  return out;
}

const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");

/** The registered lanes, read out of the registry itself. */
function registeredPurposes() {
  const file = path.join(SRC, "lib/jarvis-chat/purposes.ts");
  const text = readFileSync(file, "utf8");
  const block = text.slice(text.indexOf("export const PURPOSES"));
  return new Set([...block.matchAll(/^\s{4}id: "([a-z-]+)",/gm)].map((m) => m[1]));
}

const files = walk(SRC);
const purposes = registeredPurposes();
const problems = [];

for (const file of files) {
  const name = rel(file);
  const text = readFileSync(file, "utf8");

  // --- 1. one door -------------------------------------------------------
  if (text.includes('"brain/claude"') && !MAY_CALL_BRAIN[name]) {
    problems.push({
      file: name,
      what: "calls the PC agent's brain/claude route directly",
      fix: `Ask through ${DOOR} instead — askBrain({ plan, cloud }) for a tool loop, or askJarvisText for words. That gets the ladder, the step-down note and the "neither brain could answer" message for free. If this genuinely cannot, add it to MAY_CALL_BRAIN in scripts/check-chats.mjs with the reason.`,
    });
  }

  // --- 2. registered lanes ----------------------------------------------
  const mountsChat = /JarvisChatPane|JarvisChatDock|askJarvis\(/.test(text);
  if (mountsChat) {
    for (const m of text.matchAll(/purpose[:=]\s*"([a-z-]+)"/g)) {
      if (!purposes.has(m[1])) {
        problems.push({
          file: name,
          what: `uses the lane "${m[1]}", which no one registered`,
          fix: `Add it to PURPOSES in src/lib/jarvis-chat/purposes.ts — a title, a placeholder, the jobs it reaches for first and its in-lane tools — or use one of: ${[...purposes].join(", ")}.`,
        });
      }
    }
  }

  // --- 3. a chat is not a harness ---------------------------------------
  const looksLikeChat = /(^|\/)[A-Za-z]*(Chat|Composer)[A-Za-z]*\.tsx$/.test(name);
  const postsToApi = /["'`]\/api\//.test(text);
  const usesDoor = DOORS.some((d) => text.includes(d));
  if (looksLikeChat && postsToApi && !usesDoor && !NOT_A_JARVIS_CHAT[name]) {
    problems.push({
      file: name,
      what: "is a chat that talks to an API without going through the one harness",
      fix: `If the owner is talking to JARVIS here, send the words with askJarvis({ text, send: true, purpose }) and show the run with liveChat — or just mount <JarvisChatPane purpose="…" />, which already does both. If this chat is NOT Jarvis (a game chat, an image prompt box, its own small route), add it to NOT_A_JARVIS_CHAT in scripts/check-chats.mjs saying what it is.`,
    });
  }
}

// --- 4. one message box ---------------------------------------------------
for (const file of files.filter((f) => f.endsWith(".tsx"))) {
  const name = rel(file);
  if (NOT_A_MESSAGE_BOX[name]) continue;
  const text = readFileSync(file, "utf8");
  // Tag by tag, so a form's plain textarea beside a real ChatComposer is fine.
  const boxes = text.split(/<textarea\b/i).slice(1).map((t) => t.slice(0, 1400).split(/\/>|<\/textarea>/)[0]);
  if (boxes.some((b) => /["']Enter["']/.test(b) && /shiftKey/.test(b))) {
    problems.push({
      file: name,
      what: "draws its own message box (a textarea where Enter sends)",
      fix: "Use <ChatComposer> from src/components/chat-shell/ChatComposer.tsx, or mount <JarvisChatPane>. Page buttons go in `controls`, menus in `above` and `onKeyDown`. If nobody is talking to an AI here, add it to NOT_A_MESSAGE_BOX in scripts/check-chats.mjs with the reason.",
    });
  }
}

// --- 5. one look ----------------------------------------------------------
for (const file of walk(SRC, [], /\.css$/)) {
  const name = rel(file);
  if (MAY_STYLE_CHAT[name]) continue;
  const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const hit = css.match(/\.(chat-composer|chat-send|jv-(?:pane|btn|open|head|log|dock|turn|me|ans|card)|cc-(?:top|slot|shot|bar|router|field))(?![\w-])/);
  if (hit) {
    problems.push({
      file: name,
      what: `restyles the shared chat (${hit[0]})`,
      fix: "Position the element AROUND the chat instead. A change to how the chat looks goes in src/components/chat-shell/first-light.css, where every app gets it.",
    });
  }
}

if (problems.length) {
  console.error(`A chat is not going through the one Jarvis harness (${problems.length}):\n`);
  for (const p of problems) {
    console.error(`  ${p.file}`);
    console.error(`    ${p.what}`);
    // The fix, every time. A check that only names the failure gets worked
    // around; one that names the door gets followed.
    console.error(`    fix: ${p.fix}\n`);
  }
  console.error("Why this is a gate and not a note: a second chat means a second set of gates and a");
  console.error("second brain fallback. The one that dead-ended on \"Claude isn't signed in on this PC\"");
  console.error("reached the owner once already. See docs/apps/jarvis.md.");
  process.exit(1);
}

console.log(
  `Chats: every one goes through the harness (${purposes.size} lanes, ${Object.keys(MAY_CALL_BRAIN).length} brain callers, ${Object.keys(NOT_A_JARVIS_CHAT).length} chats that are not Jarvis).`,
);
