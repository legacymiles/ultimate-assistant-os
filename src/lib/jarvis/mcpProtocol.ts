// ---------------------------------------------------------------------------
// The MCP wire protocol, by hand.
//
// MCP is JSON-RPC 2.0 over HTTP POST. The official SDK would bring a
// dependency and an adapter layer for roughly a hundred lines of dispatch, and
// a Next.js route handler already returns JSON — so this is the dispatch, and
// nothing in here touches the database or a secret. That is deliberate: it
// keeps the protocol unit-testable without Supabase, which is where the bugs
// that silently break a connector actually live (a wrong shape for
// tools/list, a response body returned for a notification).
// ---------------------------------------------------------------------------

/** Versions this server speaks. The first is what we answer with when the
 *  client asks for something we do not recognise. */
export const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;

export const SERVER_INFO = { name: "jarvis-memory", version: "1.0.0" };

export const INSTRUCTIONS =
  "The owner's long-term memory, shared across Jarvis, claude.ai and Claude Code. " +
  "Call search_memory at the start of a task and whenever the owner refers to something from earlier. " +
  "Call get_profile before you ask the owner anything personal, before you write anything in their voice, and before you fill in a form, a letter or an application for them: " +
  "who they are, their family, their businesses, their vehicles and how they write are all already on file, and asking again for something they have confirmed is the thing they most dislike. " +
  "It is read-only and private values are masked — never guess a masked value, ask them for it. " +
  "When they tell you something about themselves that is NOT on file, say so in one line and it is offered to them to save in Jarvis; never assume it is saved. " +
  "Their email addresses each have a JOB: call emails before you send anything for them, sign them up to anything, put an address in a file or on a page, or tell them which address to use — emails with action \"route\" answers \"where does this go?\" from their own rules, and never fall back to their personal, banking or trading address. Some addresses are Google Drive storage: one file lives in ONE drive, so call emails with action \"storage\" (and the file name) before saving or backing anything up to a drive. " +
  "Call save_memory when they state a durable fact, preference, decision or project detail — one short fact per memory. " +
  "Never save passwords, API keys or card numbers. " +
  "Skills live here too, so every device has the same ones: when the owner asks you to create or change a skill, " +
  "write the complete SKILL.md (YAML frontmatter with name and description, then the instructions) and store it with save_skill — " +
  "that is what makes it appear on their Jarvis website, their PC and their VPS. " +
  "Call list_skills to see what skills exist, and get_skill to load one and follow it when a task matches its description. " +
  "The owner's In Queue is here too: requests they typed for you, filed by app, workflow or skill. " +
  "When asked to work the queue, call queue_list, queue_start the one you take, and when it is finished and verified call queue_complete — " +
  "that removes it from their queue. Whenever you finish any work, check queue_list for a request it satisfies and complete that too. " +
  "Never complete a request that is not actually done; queue_note the blocker instead. " +
  "A \"Client edit\" request ends with client_review_preview (posts the preview to the client), then queue_complete. " +
  "Memory rules: call get_router first to see the areas of the owner's world, then get_router with one area for what lives there — open only what the task needs. " +
  "Memories the owner wrote by hand (notes, profile, vault) are read-only for you. " +
  "Before running a workflow or skill, call get_findings for it; after a run, add_finding with what worked or what to avoid. " +
  "When you finish a piece of work, log_activity one line saying what you did, so it lands in the owner's daily log. " +
  "24/7 agents are standing goals that need a MACHINE — Pinokio/Flux, Blender, Unreal — and outlive any one session. " +
  "Whenever you are on the owner's PC or VPS and have a moment, call agent_next with what this machine has; it hands you the next step this machine can actually run, " +
  "together with the note the last machine left. ALWAYS call agent_handoff before you stop for any reason, saying where you got to — that is what lets the work resume on the next machine instead of starting over. " +
  "Games: every request to make, rebuild or improve a game goes through game_request first — Game Studio owns the game's project, blueprint, assets, playtests and gates; never start a separate game project.";

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const TOOLS: ToolDef[] = [
  {
    name: "agent_list",
    description:
      "List the owner's 24/7 agents — standing goals that need one of their machines (Pinokio/Flux, Blender, Unreal) and carry on across sessions. Shows each one's state, progress and what it is waiting for.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "agent_next",
    description:
      "Pick up the next 24/7 agent THIS machine can run, and hold it for 20 minutes. Returns the goal, the steps, and — above all — the note the last machine left saying where it got to, so you carry on instead of starting again. Call this whenever you are on the owner's PC or VPS with time to spare. If nothing matches, it says why in one line and nothing is held.",
    inputSchema: {
      type: "object",
      properties: {
        have: {
          type: "array",
          items: { type: "string" },
          description:
            "What this machine can actually do right now: any of pinokio, blender, unreal, ffmpeg, gpu, shell. Only report what you have CHECKED — claiming pinokio on a machine without it parks the owner's work.",
        },
      },
      required: ["have"],
    },
  },
  {
    name: "agent_note",
    description:
      "Say what just happened on a 24/7 agent you hold. Pass step (a step id like s2) to tick that step off. Pass blocked: true when it needs the owner — a key, a decision — and say what in the note; that frees the agent and shows the reason on their screen.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "The agent id, e.g. a-7k2m9x." },
        note: { type: "string", description: "One or two plain sentences." },
        step: { type: "string", description: "Optional: the step id this finishes." },
        blocked: { type: "boolean", description: "Optional: it needs the owner before it can go further." },
      },
      required: ["id", "note"],
    },
  },
  {
    name: "agent_handoff",
    description:
      "Put a 24/7 agent down, leaving the next machine a note. CALL THIS BEFORE YOU STOP, every time — ending a session, a laptop about to close, a render left running, running out of context. Say exactly where you got to, what is already saved and where, and what the next machine should do first. Without it the next machine starts the goal from the beginning.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        note: { type: "string", description: "Where you got to, and what to do next. Be specific: paths, seeds, ids." },
        steps: {
          type: "array",
          items: { type: "string" },
          description: "Optional: further steps you discovered are needed.",
        },
      },
      required: ["id", "note"],
    },
  },
  {
    name: "agent_done",
    description:
      "The 24/7 agent's goal is actually met. Only call this when it is true and you have checked — the owner stops watching a finished agent. If it is not done, use agent_handoff instead.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, result: { type: "string", description: "One line on what came of it." } },
      required: ["id"],
    },
  },
  {
    name: "agent_add",
    description:
      "File a new 24/7 agent: a goal that needs one of the owner's machines and should be picked up whenever one is free. Use it when they ask for something that needs Pinokio/Flux, Blender or Unreal and the machine you are on cannot do it.",
    inputSchema: {
      type: "object",
      properties: {
        goal: { type: "string", description: "What done looks like, in the owner's words." },
        needs: {
          type: "array",
          items: { type: "string" },
          description: "What a machine must have: pinokio, blender, unreal, ffmpeg, gpu, shell.",
        },
        steps: { type: "array", items: { type: "string" }, description: "Optional: the steps, in order." },
        folder: { type: "string", description: "Optional: the In Queue row it belongs to, e.g. app:cook-connect." },
      },
      required: ["goal"],
    },
  },
  {
    name: "agent_send",
    description:
      "Hand a 24/7 agent's results on to where the owner wired it: an app (to: \"app:ea-world\") gets them as a request in its In Queue folder, another agent (to: \"a-xxxxxx\") is woken up with them as a new step. Only the targets listed under SENDS RESULTS TO in the brief are allowed. Send the real results — names, links, numbers.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "The agent sending." },
        to: { type: "string", description: "app:<slug>, a-xxxxxx, or inbox." },
        text: { type: "string", description: "The results, in full." },
      },
      required: ["id", "to", "text"],
    },
  },
  {
    name: "agent_ran",
    description:
      "Wake runner only: record the harness thread a code-changing run left behind and what came of it (ready for review, landed, pushed, nothing, failed).",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        thread: { type: "string", description: "The harness thread id." },
        branch: { type: "string" },
        outcome: { type: "string", description: "ready, landed, pushed, nothing or failed." },
        why: { type: "string" },
      },
      required: ["id", "thread", "outcome"],
    },
  },

  {
    name: "search_memory",
    description:
      "Search the owner's long-term memory by meaning and by words. Call this at the start of a task and whenever they refer to something from earlier. An empty query returns the most recent memories.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "What to look for, in plain words." },
        limit: { type: "number", description: "How many memories to return (default 8, max 50)." },
      },
      required: ["query"],
    },
  },
  {
    name: "save_memory",
    description:
      "Save one durable fact, preference, decision or project detail. Write it as a single short self-contained sentence. Do not save passwords, keys or card numbers.",
    inputSchema: {
      type: "object",
      properties: {
        content: { type: "string", description: "The fact, as one short sentence." },
        title: { type: "string", description: "Optional short title; the first line is used when omitted." },
        tags: { type: "array", items: { type: "string" }, description: "Optional labels, e.g. [\"project\",\"jarvis\"]." },
        origin: {
          type: "string",
          description: 'Where this is being saved from, e.g. "claude.ai", "claude-code-vps", "jarvis".',
        },
        source: {
          type: "string",
          enum: ["note", "chat", "profile"],
          description:
            'What kind of memory this is. Defaults to "chat". Sources that mirror a real file on disk cannot be written from here.',
        },
      },
      required: ["content"],
    },
  },
  {
    name: "list_recent",
    description: "List the most recently captured memories, newest first.",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number", description: "How many to return (default 20, max 100)." } },
    },
  },
  {
    name: "save_skill",
    description:
      "Create or replace one of the owner's skills in Jarvis. The skill then appears on the Jarvis website and is pulled onto the owner's PC and VPS (~/.claude/skills/<name>) at their next Claude Code session. Pass the COMPLETE SKILL.md each time — it replaces the stored one.",
    inputSchema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "Folder name for the skill: letters, digits, dot, dash, underscore, max 64 (e.g. \"stock-screener\").",
        },
        skill_md: {
          type: "string",
          description:
            "The full SKILL.md: YAML frontmatter (---, name:, description: when to use it, ---) followed by the instructions in markdown.",
        },
        references: {
          type: "object",
          additionalProperties: { type: "string" },
          description:
            'Optional extra text files the SKILL.md refers to, keyed by path under references/, e.g. {"references/checklist.md": "..."}.',
        },
        origin: { type: "string", description: 'Where it was made, e.g. "claude-code-phone", "claude.ai".' },
      },
      required: ["name", "skill_md"],
    },
  },
  {
    name: "list_skills",
    description: "List every skill stored in Jarvis — name, what it is for, when it last changed and from where.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_skill",
    description: "Load one skill's full SKILL.md and reference files from Jarvis, to follow it or edit it.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", description: "The skill's name, as list_skills shows it." } },
      required: ["name"],
    },
  },
  {
    name: "delete_memory",
    description:
      "Delete one memory by id. Only do this when the owner asks to forget something. Memories that mirror a real file (vault notes, master-folder files) cannot be deleted here.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "The memory's id, as returned by search or list." } },
      required: ["id"],
    },
  },
  {
    name: "get_profile",
    description:
      "Who the owner is: their profiles (themselves, their family, their businesses, their vehicles) and the confirmed facts in each, plus how they write and speak. Read it BEFORE asking them anything personal, before writing anything in their voice, and before filling in a form or a letter for them \u2014 the answer is usually already here. Private values are masked and credentials are left out; never guess one, ask them. You cannot write here: tell them what you learned and Jarvis will offer to save it.",
    inputSchema: {
      type: "object",
      properties: {
        about: { type: "string", description: "A name, to get one profile instead of all of them (e.g. \"my van\", \"Northside Prints\"). Leave out for the whole record." },
      },
    },
  },
  {
    name: "emails",
    description:
      "The owner's email addresses and what each one is FOR \u2014 purpose, whose it is, what should arrive there and what must never arrive there. Call it BEFORE you send anything on their behalf, sign them up to anything, put an address on a page or in a file, or tell them which address to use. \"route\" answers \"where does this go?\" from their own rules; \"agents_md\" gives the markdown section to paste into an AGENTS.md or CLAUDE.md. Read-only: to add or change an address, tell them and Jarvis offers it in Profiles \u203a Email desk.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "route", "agents_md", "storage"], description: "list (default) = every address with its job. route = which address something belongs to. agents_md = the pasteable section. storage = the Google Drive storage emails (fill order, space, last backup, files in two drives); with about = a file name, says whether that file is ALREADY in a drive — ask before storing anything." },
        about: { type: "string", description: "For route: what you are about to send or sign up for (\"a supplier invoice\", \"a newsletter signup\"). For list: one address or label, to get just that one." },
      },
    },
  },
  {
    name: "get_router",
    description:
      "The map of the owner's world. With no area: the index of every area (app categories, skill categories, client sites, findings, the owner's own notes). With an area key or name: what lives in that area and how to reach it. Read this before searching, so you open only what the task needs.",
    inputSchema: {
      type: "object",
      properties: { area: { type: "string", description: "An area key from the index (e.g. skills/video-editing, clients, owner-notes) or a loose name. Leave out for the index." } },
    },
  },
  {
    name: "log_activity",
    description:
      "Write one line into the owner's daily log saying what you just did — after finishing a piece of work, not for every step. The log feeds the Jarvis memory map's timeline.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "What you did, in one plain sentence." },
        about: { type: "string", description: "The app, skill or workflow it touched (e.g. cook-connect, felix, studio:film-3d)." },
        timezone: { type: "string", description: "The owner's IANA timezone, so the line lands on their local day." },
      },
      required: ["text"],
    },
  },
  {
    name: "get_findings",
    description:
      "What past runs of a workflow or skill learned — what worked and what to avoid. Call this BEFORE running that workflow, and do not repeat anything marked Avoid.",
    inputSchema: {
      type: "object",
      properties: { workflow: { type: "string", description: "The workflow or skill name (e.g. film-3d, animate-character-story, felix)." } },
      required: ["workflow"],
    },
  },
  {
    name: "add_finding",
    description:
      "After a run of a workflow or skill, save one lesson from it: something that worked (win), something to avoid next time (miss), or a note. One short sentence per finding.",
    inputSchema: {
      type: "object",
      properties: {
        workflow: { type: "string", description: "The workflow or skill name." },
        text: { type: "string", description: "The lesson, in one sentence." },
        kind: { type: "string", enum: ["win", "miss", "note"], description: "win = worked, miss = avoid next time, note = anything else." },
      },
      required: ["workflow", "text"],
    },
  },
  {
    name: "queue_list",
    description:
      "List the owner's In Queue requests — the things they typed into an app's, workflow's or skill's folder for you to do — newest first, with ids, folders, notes and picture links. Pass folder (e.g. flow:animate-my-character, app:jarvis, inbox) to see one folder.",
    inputSchema: {
      type: "object",
      properties: { folder: { type: "string", description: "Optional: one folder id, as queue_list prints it." } },
    },
  },
  {
    name: "site_errors",
    description:
      "The site's error log: every crash AND every failure a page caught and explained (a route that answered 5xx or a crash page, a model that returned broken JSON, a render that failed, every brain failing), grouped, newest first, with how often and on which pages. Owner only. Call this FIRST whenever the owner says something 'didn't work', 'isn't connected', 'made nothing' or 'failed' — and after testing anything live — instead of asking them what happened.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Optional: how many entries, newest first. Default 15." },
        days: { type: "number", description: "Optional: only entries seen in the last N days. Default 7." },
      },
    },
  },
  {
    name: "download_failures",
    description:
      "Every social-media link download that FAILED recently, grouped by site and reason, with the most recent link of each group so you can retry it yourself. Call this whenever the owner says a link, reel, TikTok or video import 'gave an error', 'failed', 'works one time in five' or 'still doesn't work' — instead of asking them to resend the link, which they should never have to do. Also worth a look before changing anything in src/lib/social-import.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Optional: how many groups, newest-worst first. Default 12." },
      },
    },
  },
  {
    name: "queue_add",
    description:
      "File a request in the owner's In Queue, when they ask you to queue something for later rather than do it now. Folder is the queue row it is about (app:<slug>, flow:<workflow-id>, skill:<name>) or inbox.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "The request, in the owner's words. A list of '- items' files one request per item." },
        folder: { type: "string" },
      },
      required: ["text"],
    },
  },
  {
    name: "queue_start",
    description: "Mark a queued request as being worked on, so the owner sees 'working on it'. Call it when you begin.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "The request id, e.g. q-7k2m9x." } },
      required: ["id"],
    },
  },
  {
    name: "queue_note",
    description:
      "Add a short plain-English note to a queued request without finishing it — progress, or why it is blocked ('needs ffmpeg installed'). Pass release: true to put it back to waiting.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        note: { type: "string" },
        release: { type: "boolean" },
      },
      required: ["id", "note"],
    },
  },
  {
    name: "queue_video_link",
    description:
      "Before completing a request that produced a video (Kids Animation Flow, 3D Animation Flow, Custom Video Swap), get the exact commands to upload the finished MP4 so the owner can watch it in Jarvis on any device. Run them, then call queue_complete with video: true.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "The request id." } },
      required: ["id"],
    },
  },
  {
    name: "queue_complete",
    description:
      "The request is DONE: this removes it from the owner's queue and logs it as finished. Call it only after the work is actually finished and verified, never before. Give a one-line result (what changed, where the file is, the commit).",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        result: { type: "string", description: "One line on what came of it." },
        video: { type: "boolean", description: "True when you uploaded its video with queue_video_link's commands." },
      },
      required: ["id"],
    },
  },
  {
    name: "client_review_preview",
    description:
      "Post a finished client edit to Client Review: the Vercel preview of the branch you built becomes the new version on the client's screen and the client is notified. " +
      "Use it for In Queue requests that start with \"Client edit\" (App Builder, folder app:app-builder), after the edits are verified at their pinned spots, the branch is pushed, the pull request is open (never merged — the owner merges to go live) and the preview opens without a login. " +
      "review_id and version_id are in the request. Then call queue_complete.",
    inputSchema: {
      type: "object",
      properties: {
        review_id: { type: "string", description: "The Client Review project id (crp_…), from the request." },
        version_id: { type: "string", description: "The version being built (ver_…), from the request." },
        preview_url: { type: "string", description: "The Vercel preview URL for the branch — must open without a Vercel login." },
        pr_url: { type: "string", description: "The pull request that puts it live when the owner merges it." },
        branch: { type: "string", description: "The branch the edits are on." },
        summary: { type: "string", description: "What changed, in plain words the client will read (one line per edit)." },
      },
      required: ["review_id", "version_id", "preview_url"],
    },
  },
  {
    name: "client_project",
    description:
      "The owner's CLIENT projects \u2014 the websites and apps they build for someone else, each filed under that client in Website Studio \u203a My websites \u203a Client sites. " +
      "Call action=save the moment the owner says a build is for a client, a customer, another business or someone else (\"I'm building a website for a client\", \"this is for another business\", \"build an app for my customer\"): pass their exact words as `text` and it recognises it, matches the client they already have or starts a new one, and saves the ORIGINAL prompt, what the site is for, and where it lives (repo, folder, preview and live addresses). " +
      "Call action=find BEFORE working on a website that exists \u2014 by `repo`, by the folder `path` you are in, by `client` or by `name` \u2014 and it answers with which client it belongs to and the original brief, so you build against what was actually asked for instead of asking again. action=list shows every client and their websites. action=reference keeps a picture or clip the owner gave as inspiration (base64 in `data` plus its `mime`, up to 8 MB). " +
      "It files NOTHING for the owner's OWN projects \u2014 that is deliberate, their personal work stays out of the Clients tab. If save answers that it needs a client, ask whose it is in one line and call again with `client`; never invent a client name.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["save", "find", "list", "reference"], description: "Default find." },
        text: { type: "string", description: "For save: the owner's words, complete \u2014 this is what says whether it is for a client and who." },
        client: { type: "string", description: "The client's business or person name, when the owner named one." },
        for_client: { type: "boolean", description: "True only when the owner said outright it is for a client; false when they said it is their own." },
        name: { type: "string", description: "The website's own name." },
        prompt: { type: "string", description: "For save: the original brief in the owner's own words. Written once and never overwritten." },
        overview: { type: "string", description: "For save: what the website or app is for, its purpose and its main features." },
        repo: { type: "string", description: "GitHub repository, \"owner/name\"." },
        path: { type: "string", description: "The folder the code is in on this machine." },
        preview_url: { type: "string", description: "The preview address." },
        live_url: { type: "string", description: "Where it is live." },
        project: { type: "string", description: "An existing website's id (crp_\u2026) from find or list." },
        data: { type: "string", description: "For reference: the file's bytes, base64." },
        mime: { type: "string", description: "For reference: image/png, image/jpeg, video/mp4\u2026" },
        note: { type: "string", description: "For reference: what the owner said about it." },
      },
      required: ["action"],
    },
  },
  // --- Game Studio (src/lib/game-studio/server/ops.ts runs these) ---
  {
    name: "game_request",
    description:
      "EVERY request to make, rebuild, fix or improve a GAME goes here first — never start a game project anywhere else. Game Studio resumes the matching project (by id or title) or creates exactly one new one, records the request, and returns the project brief: blueprint stage, chosen engine, evidence-based gates and the next step. Then do the work in the project's code folders and report back with game_update.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "The request, in the owner's words." },
        title: { type: "string", description: "The game's name, when known." },
        id: { type: "string", description: "An existing project id, when known (game_list prints them)." },
        mode: { type: "string", enum: ["faithful", "creative"], description: "Faithful recreation of the references, or creative improvement on them." },
        for_whom: { type: "string", description: "The client or person it is for." },
      },
      required: ["text"],
    },
  },
  {
    name: "game_list",
    description: "List the owner's Game Studio projects: id, title, engine, pipeline stage, gates passed, open issues and the next step.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "game_get",
    description: "One Game Studio project in full: blueprint (design, visual, animation, technical, asset manifest), references and their analyses, playtest runs, visual QA reports, issues, versions, and the gates computed from that evidence.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "game_update",
    description:
      "Change a Game Studio project. op is one of: set_section {section: design|visual|animation|technical|assets, value} (replaces ONE blueprint section), upsert_asset {asset}, asset_status {assetId, status: missing|placeholder|sourced|generated|approved}, add_reference {reference}, set_analysis {refId, analysis}, record_run {run} (a real playtest from tools/game-qa), record_qa {qa} (a comparison of a run's captures against the references — must list the images looked at), record_scorecard {card} (the 100-point scorecard from src/lib/game-studio/scorecard.ts: every category score needs evidence, critical tests are pass/fail/not-run on their own evidence, release-ready needs 90+ AND every critical test passing), close_issue {issueId, status, fixedIn}, add_version {version}, set_mode {mode}, pin_engine {engine, reason}. Gates are computed from what you record; there is no way to mark one passed.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Project id." },
        op: { type: "string" },
        args: { type: "object", description: "The operation's fields, e.g. {section, value} or {run}." },
      },
      required: ["id", "op"],
    },
  },
  // --- 24/7 Queue (src/lib/queue247/server/connector.ts runs these) ---] = [
  {
    name: "task_list",
    description:
      "The owner's 24/7 Queue — background tasks running on their server (research, MT4 bot discovery, H3 video recreation, monitors, code changes handed to Claude Code). Lists what is running, what needs the owner, what is scheduled and what finished, grouped like the board.",
    inputSchema: { type: "object", properties: { all: { type: "boolean", description: "Include completed and terminated tasks." } } },
  },
  {
    name: "task_get",
    description: "One 24/7 Queue task in full: config, steps, recent log lines and its top findings.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "task_command",
    description:
      "Tell the 24/7 Queue what to do, in plain words, exactly as the owner would tell Jarvis: file background / recurring / 24/7 tasks, or pause, resume, stop, reschedule or answer an existing one (pass task_id). The queue's planner picks the app, executor and schedule. Returns Jarvis's reply and the tasks it created or changed.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string" }, task_id: { type: "string", description: "Optional existing task this is about." } },
      required: ["text"],
    },
  },
];

export interface RpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export interface RpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export type ToolRunner = (name: string, args: Record<string, unknown>) => Promise<string>;

function ok(id: string | number | null, result: unknown): RpcResponse {
  return { jsonrpc: "2.0", id, result };
}

function err(id: string | number | null, code: number, message: string): RpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

export function negotiateVersion(asked: unknown): string {
  return typeof asked === "string" && (PROTOCOL_VERSIONS as readonly string[]).includes(asked)
    ? asked
    : PROTOCOL_VERSIONS[0];
}

/**
 * Handle one JSON-RPC message.
 *
 * Returns null for a notification (a message with no id). Returning a body for
 * one is the single most common way a hand-written MCP server appears to work
 * in curl and then hangs a real client, so it is explicit here and covered by
 * a test.
 */
export async function handleRpc(msg: RpcRequest, run: ToolRunner): Promise<RpcResponse | null> {
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined || msg.id === null;

  switch (msg.method) {
    case "initialize":
      return ok(id, {
        protocolVersion: negotiateVersion(msg.params?.protocolVersion),
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });

    case "notifications/initialized":
    case "notifications/cancelled":
      return null;

    case "ping":
      return isNotification ? null : ok(id, {});

    case "tools/list":
      return ok(id, { tools: TOOLS });

    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      if (!TOOLS.some((t) => t.name === name)) {
        return err(id, -32602, `No tool named ${name}.`);
      }
      try {
        const text = await run(name, args);
        return ok(id, { content: [{ type: "text", text }] });
      } catch (e) {
        // A failed tool is reported INSIDE the result with isError, not as a
        // JSON-RPC error: the model is meant to see what went wrong and adapt,
        // and a protocol-level error is not shown to it.
        return ok(id, {
          content: [{ type: "text", text: e instanceof Error ? e.message : "The tool failed." }],
          isError: true,
        });
      }
    }

    default:
      if (isNotification) return null;
      return err(id, -32601, `Unknown method ${msg.method ?? "(none)"}.`);
  }
}
