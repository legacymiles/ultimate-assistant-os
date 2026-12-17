// ---------------------------------------------------------------------------
// What Jarvis can do to a persona, as tool specs.
//
// Video Studio's tools (src/lib/video-hub/tools.ts) already cover ideas,
// planning and the calendar over this same board — a channel IS a persona and a
// planned video IS its draft. What they cannot do is MAKE one: every one of
// them starts by finding a channel by name and fails when there isn't one. So
// "start a channel for my barber shop" had no tool behind it, which is the
// whole of what the owner asked the studio's agent to be able to do.
//
// These three fill that hole and nothing more:
//
//   persona_create      make the channel, with as much of its profile as was said
//   persona_update      change any part of that profile
//   persona_sample_add  teach it how it writes, from a real example
//
// Deliberately NOT here: anything that posts. A draft reaches the calendar and
// waits for the owner's approval, which is a button and not a tool.
//
// Pure: specs only, no React and no board. The runner is jarvisRun.ts.
// ---------------------------------------------------------------------------

export interface PersonaToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

const str = (description: string) => ({ type: "string", description });

/** The profile fields, shared by create and update so they cannot drift apart. */
const PROFILE_FIELDS = {
  handle: str("Its @handle, without the @."),
  shelf: str('What kind of channel it is — the shelf it is filed under, e.g. "Trolling agent", "Fitness influencer".'),
  purpose: str("Who this persona is and what it is for, in a few sentences. Every idea and caption is written from this."),
  niche: str('One line: "Rap music videos", "Baby growth diary".'),
  audience: str("Who it is talking to."),
  voice: str("How it talks — rhythm, length, slang, what it sounds like."),
  goals: str("What it is trying to achieve."),
  never: str("What it must never say or do. This is the guardrail it posts under when nobody is watching."),
  content_types: { type: "array", items: { type: "string" }, description: 'The formats it makes, e.g. ["reels", "carousels"].' },
};

export const PERSONA_TOOLS: PersonaToolSpec[] = [
  {
    name: "persona_create",
    description:
      "Start a new channel or persona in Content Creator Studio. Give it as much of its profile as the owner said — a persona with a purpose, an audience and a voice writes usable captions immediately, one with only a name does not. Never invent facts about their business to fill the fields; ask, or leave them empty.",
    parameters: {
      type: "object",
      properties: { name: str("What to call it."), ...PROFILE_FIELDS },
      required: ["name"],
    },
  },
  {
    name: "persona_update",
    description:
      "Change part of a persona's profile — its purpose, audience, voice, goals, formats, handle or what it must never do. Only the fields given change; everything else is left alone.",
    parameters: {
      type: "object",
      properties: { persona: str("Its name or id."), name: str("A new name, if it is being renamed."), ...PROFILE_FIELDS },
      required: ["persona"],
    },
  },
  {
    name: "persona_sample_add",
    description:
      "Save an example of how a persona writes. One real caption teaches the voice better than a paragraph describing it. Use label 'off' for an example of how it must NOT sound — those are kept on purpose, because \"not like this\" is as useful as \"like this\".",
    parameters: {
      type: "object",
      properties: {
        persona: str("Its name or id."),
        text: str("The example, in the persona's own words."),
        label: { type: "string", enum: ["on", "off"], description: "'on' = sounds like it. 'off' = does not." },
      },
      required: ["persona", "text"],
    },
  },
];

// Added with phase 2: the planning half. Same rule as above — none of these
// can post. persona_plan puts posts ON the calendar as unapproved ideas; the
// approval that makes one go out is a button.
PERSONA_TOOLS.push(
  {
    name: "persona_pillars_set",
    description:
      "Set what a channel keeps coming back to: 3-5 pillars, each with why it exists and the share of posting it should hold. Shares are scaled to 100% on save, so rough numbers are fine. This REPLACES the channel's pillars, so send the whole set, not one.",
    parameters: {
      type: "object",
      properties: {
        persona: str("Its name or id."),
        pillars: {
          type: "array",
          description: "The whole set, 1-8 of them.",
          items: {
            type: "object",
            properties: { name: str("Short name, e.g. Teach."), why: str("Why it exists for this channel."), share: { type: "number", description: "Percent of posting." } },
            required: ["name"],
          },
        },
      },
      required: ["persona", "pillars"],
    },
  },
  {
    name: "persona_plan",
    description:
      "Plan a channel's next posts in one pass: written, balanced across its pillars, and slotted into its own best hours with nothing double-booked. Every post lands as an UNAPPROVED idea on the calendar — this never schedules or posts anything.",
    parameters: {
      type: "object",
      properties: { persona: str("Its name or id."), count: { type: "number", description: "How many posts, 1-30. Default 7." } },
      required: ["persona"],
    },
  },
);

const NAMES = PERSONA_TOOLS.map((t) => t.name);

export const isPersonaTool = (name: string) => NAMES.includes(name);

/** The line on the confirm card, in the owner's words rather than the tool's. */
export function summarisePersona(tool: string, a: Record<string, unknown>): string | null {
  const s = (k: string) => (typeof a[k] === "string" ? (a[k] as string).trim() : "");
  switch (tool) {
    case "persona_create":
      return `Start a new channel called ${s("name") || "(unnamed)"}${s("shelf") ? ` — ${s("shelf")}` : ""}.`;
    case "persona_update": {
      const fields = ["name", "handle", "shelf", "purpose", "niche", "audience", "voice", "goals", "never", "content_types"].filter(
        (k) => a[k] !== undefined && a[k] !== "",
      );
      return `Update ${s("persona")}${fields.length ? `: ${fields.join(", ")}` : ""}.`;
    }
    case "persona_sample_add":
      return `Save a writing sample for ${s("persona")}${s("label") === "off" ? " (as an example of how NOT to sound)" : ""}.`;
    case "persona_pillars_set": {
      const list = Array.isArray(a.pillars) ? (a.pillars as Array<{ name?: string }>).map((p) => p?.name).filter(Boolean) : [];
      return `Set ${s("persona")}'s pillars to ${list.length ? list.join(", ") : "(none)"}.`;
    }
    case "persona_plan":
      return `Plan ${Number(a.count) || 7} posts for ${s("persona")} — unapproved, nothing scheduled.`;
    default:
      return null;
  }
}
