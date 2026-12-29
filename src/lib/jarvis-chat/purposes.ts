// ---------------------------------------------------------------------------
// One chat, many purposes.
//
// The owner's rule (2026-12-04): "there should be 1 unified chat harness that
// does everything but all pages can have a different purpose … the video
// studio's chat is very versatile with different video requests because that's
// what it specializes in … but the chat should be powerful enough to create
// websites and push to github. It won't on video studio, because that's not
// what its purpose is — but it HAS the capabilities."
//
// So a purpose is NOT a smaller agent. The tool list, the brain ladder and the
// gates are identical on every page; a purpose only changes what the chat
// reaches for FIRST, and what it calls itself. The alternative — handing each
// page a trimmed tool list — was tried in spirit by the mode trimming and it
// is the thing that produces "I can't do that here", which is a lie when the
// tool is sitting right there.
//
// Everything in this file is pure: no React, no fetch, no bridge. The note it
// writes is the only way a purpose reaches a model.
// ---------------------------------------------------------------------------

import type { Mode } from "@/lib/new-jarvis/types";

export type PurposeId =
  | "main"
  | "video"
  | "motion"
  | "website"
  | "library"
  | "notes"
  | "bills"
  | "onboarding"
  | "build-lab"
  | "content"
  | "forms"
  | "assets"
  | "music"
  | "sourcing"
  | "swap";

export interface Purpose {
  id: PurposeId;
  /** What the pane calls itself, in the owner's words. */
  title: string;
  /** One line under the title, for a person. */
  tagline: string;
  /** The composer's placeholder — the fastest way to say what the lane is. */
  placeholder: string;
  /** The mode a turn starts in here. */
  mode: Mode;
  /** What it specialises in. Goes to the model verbatim. */
  specialty: string;
  /** The jobs it reaches for first. Shown as chips, and named to the model. */
  lane: string[];
  /**
   * The tools that ARE this lane.
   *
   * Empty means every tool is in lane, which is what the main chat is. A tool
   * missing from a non-empty list is still offered and still works — it is
   * merely off-lane, so it waits to be asked for outright and it gates.
   */
  tools: string[];
}

const EVERY_TOOL: string[] = [];

/** Jobs that belong to no one studio: looking things up, remembering, filing. */
const COMMON = ["web_search", "web_read", "playbook", "show_mockups", "propose_memory", "queue_build", "queue_command"];

export const PURPOSES: Purpose[] = [
  {
    id: "main",
    title: "Jarvis",
    tagline: "The whole desk. Anything you'd ask me.",
    placeholder: "Ask for anything…",
    mode: "do",
    specialty: "everything the owner does — there is no narrower lane here, and nothing is off-topic",
    lane: ["this PC", "the browser", "builds and deploys", "memory and the Record", "anything else"],
    tools: EVERY_TOOL,
  },
  {
    id: "video",
    title: "Video chat",
    tagline: "Shots, clips, renders, music videos.",
    placeholder: "Describe the video, or the change you want…",
    mode: "do",
    specialty:
      "making video — shot plans, storyboards, clips, renders, music videos, face and motion work, picking the right engine for a job and queueing it to the PC",
    lane: ["shot plans", "renders and clips", "music videos", "engine picks", "the library"],
    tools: [
      ...COMMON,
      "video_swap",
      "get_video_studio",
      "video_ideas_generate",
      "video_idea_decide",
      "video_plan",
      "video_plan_update",
      "video_fill_calendar",
      "video_library_update",
      "video_channel_setup",
      "video_deck",
    ],
  },
  {
    id: "music",
    title: "Producer",
    tagline: "Heard it? Say what to change. I'll cut the next take.",
    placeholder: "Make the 808s hit harder, add a choir in the chorus…",
    mode: "do",
    specialty:
      "making records in Jarvis Audio Studio — remixing a song into another genre with the same or a new voice, mashing two records up beat- and key-matched, sampling a few bars into a new beat, writing songs, and above all turning \"change this\" after a take into the next take's recipe: genre, sound direction, voice, tempo, levels and how close it stays to the original",
    lane: ["change the take", "another genre", "same or new voice", "mashups", "sampling"],
    tools: [...COMMON],
  },
  {
    id: "motion",
    title: "Motion Lab",
    tagline: "A song, choreographed into a 3D film.",
    placeholder: "A gold ball down an enormous staircase, the city exploding on the bass drop…",
    mode: "do",
    specialty:
      "choreographing a 3D animation to a song — which musical events the ball and the objects land on, the look, the camera, the lighting, the particles and how each section differs",
    lane: ["the look", "what lands on what", "the camera", "lighting and particles", "the export"],
    tools: [...COMMON],
  },
  {
    id: "website",
    title: "Website chat",
    tagline: "Build it, change it, ship it.",
    placeholder: "Describe the site, page or change…",
    mode: "do",
    specialty:
      "websites and apps — building them, redesigning them, editing a live page, showing mockups first, then committing, pushing and deploying; and delivering a client's site end to end: their folder, their repository, their Cloudflare account, their domain. A new site or app goes through app_builder, which hands it to Claude Code on the PC as the eight-phase dev company (app-pipeline); a build is only called done with the evidence line — flowmap, click-audit, journeys and acceptance — never on faith",
    lane: ["new sites", "page edits", "mockups", "GitHub and Cloudflare", "client projects"],
    tools: [
      ...COMMON,
      "app_builder",
      "game_studio",
      "github",
      "vercel",
      "cloudflare",
      "client_project",
      "client_folder",
      "client_deliver",
      "supabase",
      "cli",
      "mcp",
      "files_list",
      "files_read",
      "files_write",
      "shell_run",
      "browser_open",
      "browser_read",
      "browser_click",
      "browser_type",
      "browser_scroll",
      "browser_navigate",
      "browser_tabs",
      // Reading a dashboard is half of delivering a client's site: the one step
      // Cloudflare has no API for is a screen, so the lane holds the tools that
      // can see and fill one.
      "page_fields",
      "system_screenshot",
      "work_start",
      "work_check",
      "work_say",
      "work_decide",
      "work_finish",
      "work_list",
    ],
  },
  {
    // Content Creator Studio. Deliberately NOT the video lane: that one makes
    // the footage, this one decides what a channel is for, who it talks to,
    // what it says this week and when it goes out. They share tools because in
    // this hub a channel IS a persona and a planned video IS its draft
    // (src/lib/video-hub/catalog.ts), so there is one board underneath and no
    // second set of ideas to keep in step.
    id: "content",
    title: "Content chat",
    tagline: "Who the channel is, what it posts, and when.",
    placeholder: "\"Start a channel for my barber shop\" · \"Plan next week for Barry\"…",
    mode: "do",
    specialty:
      "the owner's channels and personas — starting one and giving it a purpose, an audience and a voice, teaching it how it writes from real examples, turning a picture or a clip into ideas, writing captions in that persona's own voice, planning a week or a month, and putting posts on the calendar for approval",
    lane: ["start a channel", "ideas for a persona", "write it in their voice", "plan the week", "schedule a post"],
    tools: [
      ...COMMON,
      "persona_create",
      "persona_update",
      "persona_sample_add",
      "persona_pillars_set",
      "persona_plan",
      "video_swap",
      "get_video_studio",
      "video_channel_setup",
      "video_ideas_generate",
      "video_idea_decide",
      "video_plan",
      "video_plan_update",
      "video_fill_calendar",
      "video_library_update",
      "video_deck",
      // Posting is the one thing this lane never does by itself: a draft
      // reaches the calendar and waits for the owner's approval, which is a
      // button and not a tool. Nothing here can publish.
    ],
  },
  {
    // The library is a FINDING lane, not a building one — close enough to
    // "website" to be confused with it, and deliberately separate. The owner
    // arrives here having forgotten a site's name and remembering only what it
    // sold them. So the first job is recall, and the second is checking: is
    // that shop still trading, do they still ship here. The second needs the
    // web, which is why this lane holds the search tools and not the compiler.
    id: "library",
    title: "Website library",
    tagline: "You remember what it sold. I'll find the name.",
    placeholder: "Find the website where I…",
    mode: "do",
    specialty:
      "the owner's own saved websites — finding one from a description rather than a name, saying why it matches, grouping what they have saved for a job, and going out to the live web to check a saved site is still trading, still stocks something or still ships somewhere",
    lane: ["find a saved site", "why it matches", "what I've saved for X", "check it's still live", "open it"],
    tools: [
      ...COMMON,
      "browser_open",
      "browser_read",
      "browser_navigate",
      "record_capture",
    ],
  },
  {
    id: "bills",
    title: "Bills chat",
    tagline: "Tell me what you pay. I'll keep the calendar right.",
    placeholder: "\"I pay Spectrum $89.99 on the 12th every month\"…",
    mode: "do",
    specialty:
      "the owner's bills — adding one from a sentence, working out how often it repeats and which day it lands on, pausing, editing and removing them, marking one paid, saying what is due next and what has already been paid",
    lane: ["add a bill", "how often it repeats", "mark one paid", "what's due next", "payment history"],
    tools: [
      ...COMMON,
      "bills_list",
      "bill_add",
      "bill_update",
      "bill_remove",
      "bill_mark_paid",
      "bill_set_payee",
      "dashboard_add_event",
    ],
  },
  {
    id: "onboarding",
    title: "Onboarding",
    tagline: "Tell me about you. I'll show you where it lands before it's saved.",
    placeholder: "\"I run Honey Suite Studios out of Ohio\"\u2026",
    mode: "do",
    specialty:
      "getting the owner's own record right \u2014 interviewing them about their name, work, businesses, family, vehicles, addresses, websites, accounts and the way they like to be worked with, asking the follow-up question rather than moving on, correcting entries that are already wrong, and showing exactly which profile and which folder each answer is heading into before anything is written",
    lane: [
      "tell me about you",
      "fix something that's wrong",
      "add a business or a person",
      "where will this be saved",
      "what's still blank",
    ],
    tools: [...COMMON, "record_capture", "record_set", "folders_ask", "dashboard_add_note"],
  },
  {
    // Projects Timeline's App Design & Build Lab. Its own turns go through
    // askBrain (useLab.ts) and change the project's spec; this lane is what the
    // borrowed agent gets when the lab hands a finished Master Remake Prompt to
    // Jarvis to build — so it keeps the website lane's full building kit.
    id: "build-lab",
    title: "Build Lab",
    tagline: "Design it here. Hand it off when it's complete.",
    placeholder: "Describe the app, a change, or what the last build got wrong…",
    mode: "do",
    specialty:
      "turning an idea into a fully specified product before any code is written — feature discovery, clickable HTML prototypes, a feature inventory with statuses, and one Master Remake Prompt rewritten whole after every approved change — then building exactly that prompt as the eight-phase dev company (app-pipeline: discover, architecture, design, prototype, build, test, repair, ship): inspecting the codebase first, keeping what works, testing every feature in a real browser and reporting what is verified with the evidence line",
    lane: ["suggest features", "change the prototype", "rewrite the master prompt", "audit before hand-off", "build the prompt", "inspect a build"],
    tools: [
      ...COMMON,
      "app_builder",
      "github",
      "vercel",
      "cloudflare",
      "client_project",
      "supabase",
      "cli",
      "files_list",
      "files_read",
      "files_write",
      "shell_run",
      "browser_open",
      "browser_read",
    ],
  },
  {
    // Forms. The lane that FILLS things in, and the lane that learns the
    // details worth filling them in with — one chat for both, because they are
    // one conversation: the boxes that came back blank are the questions this
    // chat should be asking.
    //
    // Nothing here writes a profile. The chat PROPOSES
    // (src/lib/new-jarvis/forms/intake.ts) and the page shows each detail with
    // Keep it / Not that, which is the same one-doorway rule the extension's
    // captures and the memory proposals already follow. The model is told so
    // explicitly, because a model that thinks it saved something stops asking.
    id: "forms",
    title: "Forms chat",
    tagline: "Tell me a detail. Pick a page. I'll fill it in.",
    placeholder: "\"My EIN is 88-1234567\" · \"Fill the form on the DMV tab\"…",
    mode: "do",
    specialty:
      "filling applications, sign-ups, benefits portals and registration forms in from what the owner has on file — "
      + "choosing which of their open pages to work on, confirming whether a form is theirs or one of their "
      + "businesses', reading every box, answering from the right profile, and saying which questions it could not "
      + "answer; and collecting the details that would have answered those questions, as proposals the owner keeps "
      + "or drops. EVERY detail the owner tells you here goes through profile_propose, naming the profile it is for "
      + "\u2014 theirs or one of their businesses \u2014 so it appears as a card they keep or drop, and say so: never "
      + "tell them it is saved. When they correct where one belongs (\"no, that's for Northside Prints\"), propose the "
      + "same label and value again with the profile they just named; it re-aims the card that is already waiting "
      + "rather than adding a second. NEVER record_set on this lane, however small the detail: it writes with "
      + "no card, no profile and no yes, which is the one thing this screen exists to prevent \u2014 measured live, "
      + "it answered \"Saved your mailing address to your Life Record\" when the owner had asked to see which "
      + "profile it was going to. Only if they say in words to put something straight in the Record. "
      + "When they ask you to REMOVE, delete or take something off a profile, use profile_remove: it finds the row "
      + "and puts the same confirm card in front of them naming the profile and showing what would go. You never "
      + "delete anything yourself and you never say it is gone \u2014 say the card is up, waiting for their yes. If it "
      + "answers that several profiles carry that label, ask which one rather than picking; if it matches nothing, "
      + "say so rather than offering a different row. "
      + "The owner's own first name means THEIR profile, the same as \"my\" - never a new profile or a business. "
      + "A date in numbers is month first (US). If a detail cannot be filed, SAY SO in words - never answer with "
      + "nothing, and never leave a detail he gave you without either a card or a sentence about why not",
    lane: ["fill a form", "pick an open page", "whose form is this", "add a detail", "what's still blank"],
    tools: [
      ...COMMON,
      "form_fill",
      "browser_tabs",
      "browser_open",
      "browser_read",
      "browser_navigate",
      "page_fields",
      "record_capture",
      // record_set is deliberately NOT here. It writes the Life Record with no
      // card, no profile and no yes \u2014 which is exactly what the owner said was
      // missing (2026-12-24: "it should have a way of showing me which profile
      // the info is going to and if i accept or reject the info entry"). In
      // this lane a told detail goes through profile_propose or it does not go.
      "record_fill",
      "profile_propose",
      "profile_remove",
    ],
  },
  {
    // The casting sheet that opens over any chat when someone asks to recast a
    // clip (Custom Video Swap). The sheet itself does the casting; this lane is
    // the chat strip inside it, so a change can be SAID instead of dragged:
    // "make Brandy the second dancer too", "put them on a rooftop", "that's not
    // the lady I meant, the one on the left".
    //
    // The owner, 2026-12-29: "make sure the univeral jarvis harnes is connected
    // it should have llm drop down menu etc" — so the sheet borrows the one
    // agent through JarvisChatPane and nothing in here is a second chat loop.
    id: "swap",
    title: "Casting",
    tagline: "Say the change. I'll move the line-up.",
    placeholder: "\"Brandy is the one on the left\" · \"put them on a rooftop\"…",
    mode: "do",
    specialty:
      "casting a video swap: who in the clip becomes whom, what each person is called, which frame is the preview, and what stands behind them. The sheet in front of the owner is the state — read their sentence as an edit to it: a persona named goes into a chair, a name said replaces a made-up one, a described background fills the world. The clip's own people are numbered left to right, so \"the one on the left\" is ①. Four people is the sheet's maximum and three is what one frame edit masks cleanly; say so rather than silently dropping the fourth. Never promise the render — the owner presses Make it",
    lane: ["who becomes who", "rename a person", "the background", "pick the preview frame", "make it"],
    tools: [
      ...COMMON,
      // A character who is not one of their personas still has to come from
      // somewhere, and it is free: a face drawn on their own machine, with a
      // persona's photo as the reference when they asked for "Brandy, but…".
      "draw_image",
      "video_swap",
    ],
  },
  {
    id: "notes",
    title: "Notes chat",
    tagline: "Turn what you wrote into something done.",
    placeholder: "What should I do with this?…",
    mode: "do",
    specialty:
      "catching what the owner wrote down and acting on it — filing it in the right place, turning a line into a task, an event or a memory, and chasing the small jobs a note implies",
    lane: ["filing a note", "tasks and events", "memory and the Record", "quick look-ups"],
    tools: [
      ...COMMON,
      "dashboard_add_note",
      "dashboard_add_event",
      "folders_ask",
      "lists_add_item",
      "birthday_add",
      "birthday_remove",
      "vault_note",
      "vault_append",
      "vault_write",
      "record_set",
      "record_capture",
    ],
  },
  {
    // Wholesale Vendor Sourcing (/apps/vendor-sourcing). The owner, 2026-12-27:
    // "u just make the website i will add vendors my self with the jarvis chat
    // harness agent on the website." So this lane's whole job is WRITING their
    // vendor database as they talk, not describing it back to them.
    id: "sourcing",
    title: "Sourcing clerk",
    tagline: "Tell me what you found. I'll put it on the board and work out what it really costs.",
    placeholder: "\"Hangzhou Luoqi, Alibaba, $7.95, MOQ 200, 450gsm cotton fleece\" \u00b7 or paste a listing screenshot\u2026",
    mode: "do",
    specialty:
      "running the owner's wholesale clothing sourcing desk: saving factory-direct suppliers and their products off Alibaba, 1688, "
      + "AliExpress, Made-in-China and Global Sources the moment the owner names one; keeping price, MOQ, GSM, fabric composition, "
      + "shipping and review counts straight; working out the real landed cost per piece and the resale margin; ranking everything as "
      + "Cheapest, Best quality and Best value and saying plainly what the cheap one costs you; scoring how far a supplier has earned "
      + "trust and labelling a trading company as a middleman rather than hiding it; tracking samples from requested to judged, logging "
      + "real orders, and keeping the negotiation history; and writing the next message to a supplier out of the owner's own numbers. It "
      + "SAVES with its tools as the owner talks - it never promises to do it later, never invents a supplier, a price or a review score, "
      + "and when a number is missing it says which one it still needs",
    lane: ["save a supplier", "add a product and price", "cheapest vs best value", "landed cost and margin", "write the negotiation"],
    // The desk's OWN tools - save_vendor, save_product, rate_product, show,
    // compare, draft_negotiation and the rest - are not harness tools and are
    // not listed here: they run inside the app, through the pane's onJob and
    // /api/vendor-sourcing/chat, which is what lets a sentence write a row
    // whether or not a PC agent is mounted. What IS in lane here is the harness
    // work the sourcing desk leans on: looking a supplier up on the web,
    // reading a listing page, remembering a preference, and changing this app.
    tools: [...COMMON, "draw_image"],
  },
  {
    // 3D Assets (/apps/3d-assets). The owner, 2026-12-26: "make sure users can prompt to build
    // assests also on this 3d website . they can upload images to the jarvis chat etc. . it
    // responds back and builds". A picture here is a thing to model; words are a machine to invent.
    id: "assets",
    title: "Build a 3D asset",
    tagline: "Describe a machine or drop a photo. I'll build it, part by part.",
    placeholder: "\"A brass deep-sea diving bell\" · drop a photo of your product…",
    mode: "do",
    specialty:
      "making real 3D assets with the 3d-builds pipeline: a picture the owner drops, or a machine they describe, becomes "
      + "plain-background hero, side, front, top and exploded views, a parts list with sizes in millimetres, a CAD build "
      + "in Claude's 3D Builds and a Three.js model that spins, comes apart and shows each part's specs, plus a loop film; "
      + "always free (gflow pictures, WanGP film), new batches three at a time, never repeating an idea; and dropping a "
      + "finished asset into one of the owner's websites or games. The building happens on the owner's PC by itself: "
      + "call build_3d_asset once per machine (pictures on the message go with it) and say it has started, never that it is "
      + "finished. queue_build is only for changing the 3D Assets app itself. No weapons, no weapon look-alikes, no armed vehicles - say so "
      + "plainly and offer a different machine",
    lane: ["model this photo", "invent a machine", "next batch of 3", "explode and parts list", "use it on a site"],
    tools: [...COMMON, "build_3d_asset", "app_builder"],
  },
];

const BY_ID = new Map(PURPOSES.map((p) => [p.id, p]));

export const DEFAULT_PURPOSE: PurposeId = "main";

/** The purpose for an id, falling back to the main chat rather than throwing. */
export function purposeById(id: unknown): Purpose {
  return BY_ID.get(String(id ?? "") as PurposeId) ?? BY_ID.get(DEFAULT_PURPOSE)!;
}

/** Whether a tool sits outside this purpose's lane. Never whether it is allowed. */
export function isOffLane(purpose: Purpose, tool: string): boolean {
  if (!purpose.tools.length) return false;
  return !purpose.tools.includes(tool);
}

/**
 * The purpose, as the model is told it.
 *
 * The last two sentences are load-bearing and were written for one failure:
 * a pane that says "that's not what this chat is for". The model is told in
 * the same breath that it is specialised AND that it is never allowed to
 * refuse something it can do.
 */
export function purposeNote(purpose: Purpose, owner = "the owner"): string {
  if (!purpose.tools.length) {
    return `THIS CHAT: ${purpose.title}. ${owner} can ask for anything here; nothing is off-topic and nothing is off-lane.`;
  }
  return [
    `THIS CHAT'S PURPOSE: ${purpose.title} — you specialise in ${purpose.specialty}.`,
    `Reach for that work first: ${purpose.lane.join(", ")}. Be genuinely versatile inside it — ${owner} will ask for many different things in this lane and they all belong here.`,
    `You still hold EVERY tool and every power the main chat has, including building a whole website, writing files, running the shell and pushing to GitHub. Those are off-lane here, not forbidden: do them when ${owner} asks for one outright, say in one short line that you are stepping outside this studio's lane, and then do it properly.`,
    `Never tell ${owner} something is not what this chat is for, and never offer to "take it to the other chat" — if you can do it, do it.`,
  ].join("\n");
}

/** The chips a pane shows under an empty composer. */
export function laneChips(purpose: Purpose): string[] {
  return purpose.lane.slice(0, 5);
}
