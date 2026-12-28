// ---------------------------------------------------------------------------
// Music Creator — the tool registry.
//
// This is the extension point of the whole app. A tool is a self-contained
// music app that happens to live inside the studio: it owns its own screen,
// its own interface and its own state, and shares only the project store, the
// voice library and the GPU client with the others.
//
// To add a tool:
//   1. write `src/components/music-creator/tools/<YourTool>.tsx`, exporting a
//      component that takes `ToolProps`;
//   2. add one entry below;
//   3. lazy-load it in `toolComponent()` at the bottom of this file.
//
// Nothing else in the studio needs to change — the home grid, the routing, the
// project list and the "open in its own tool" behaviour all read this array.
//
// `requires` is what keeps the studio honest. A tool that needs a model the
// server does not have is shown with the reason spelled out rather than opening
// onto a button that cannot work. Tools requiring nothing (the writing tools)
// stay fully usable with no GPU at all, which is most of the studio's value on
// a laptop.
// ---------------------------------------------------------------------------

import type { Project } from "./types";

/** A capability a tool needs from the GPU server, or "ai" for the text model. */
export type Requirement = "yue2" | "auk" | "sheetsage" | "ai";

export interface ToolDef {
  id: string;
  title: string;
  /** One line under the title on the studio home. */
  tagline: string;
  /** The longer description on the tool's own header. */
  blurb: string;
  /** Grouping on the home screen. */
  area: "create" | "transform" | "voice";
  /** Icon key from the hub's icon set. */
  icon: "Sparkles" | "Layers" | "Bulb" | "Film" | "Mic" | "Note" | "Target";
  /** Two hues for the tile's gradient. */
  hue: [number, number];
  /**
   * A looping clip for the tile, and the still that shows at rest.
   *
   * Made by the preview-icon skill, which films what the tool DOES to
   * something rather than a picture of its screen — a generated interface is
   * garbled mush at this size and dates instantly. The poster is what paints;
   * the clip is mounted only on hover (see `Tile`), so a grid of these costs
   * nothing until somebody reaches for one.
   */
  previewIcon?: { src: string; poster: string };
  requires: Requirement[];
  /** False while a tool is registered but not yet written. */
  ready: boolean;
  /** What the tool can do with no GPU server at all. Shown in the offline note. */
  offlineNote?: string;
}

export const TOOLS: ToolDef[] = [
  {
    id: "song-creator",
    title: "Song Creator",
    tagline: "Type a style and lyrics — an AI producer does the rest",
    blurb:
      "Type the style (a one-line idea or a full production prompt) and, optionally, lyrics. The AI Producer " +
      "reads the idea, designs the record, and engineers a ≤1,000-character style, finished lyrics, vocal and " +
      "arrangement direction — shown next to your original — or send it exactly as typed. Renders a complete " +
      "48 kHz stereo song on YuE2, waking the GPU if it is asleep.",
    area: "create",
    icon: "Note",
    hue: [268, 199],
    requires: ["yue2"],
    ready: true,
    offlineNote:
      "Writing, the style builder, the lyric sheet and the arrangement all work with no GPU. " +
      "Only the render itself needs the server.",
  },
  {
    id: "hook-creator",
    title: "Hook Creator",
    tagline: "Catchy hooks, many at once",
    blurb:
      "Chase one earworm. Write a handful of hook candidates, then render the short ones you " +
      "like across several seeds and keep the take that sticks.",
    area: "create",
    icon: "Bulb",
    hue: [42, 330],
    requires: ["yue2"],
    ready: true,
    offlineNote: "Hook writing and comparison work offline; rendering needs the server.",
  },
  {
    id: "mashup",
    title: "Mashup",
    tagline: "Two songs — YouTube links or files — one voice over the other's beat",
    blurb:
      "Two songs on two decks. One sings, the other plays — matched in tempo and key, made on your PC for free. Tell the Producer what to change and the next take joins the session.",
    area: "transform",
    icon: "Layers",
    hue: [190, 286],
    // Two slabs, each banded into its parts, interlocking into one.
    previewIcon: { src: "/hub/icons/mashup.mp4", poster: "/hub/icons/mashup.webp" },
    // Nothing on the cloud GPU: the music studio on the owner's PC makes it
    // (tools/music-local). The tool checks that itself and says so in place.
    requires: [],
    ready: true,
    offlineNote: "Needs the music studio on your PC (free). With the PC off, the job can be filed in In Queue.",
  },
  {
    id: "remix-stems",
    title: "Remix",
    tagline: "One song, any genre — same voice or a new one",
    blurb:
      "Pick any of 38 genres and remix a song in it — the same singer over a new band, or a new voice. Tell the Producer what to change and it cuts the next take. Free, on your PC.",
    area: "transform",
    icon: "Target",
    hue: [160, 199],
    // A record on edge, its grooves re-cut behind a passing band of light.
    previewIcon: { src: "/hub/icons/remix.mp4", poster: "/hub/icons/remix.webp" },
    requires: [],
    ready: true,
    offlineNote: "Needs the music studio on your PC (free). With the PC off, the job can be filed in In Queue.",
  },
  {
    id: "sample",
    title: "Sample",
    tagline: "Upload a song, chop a piece, flip it into a new beat",
    blurb:
      "Drag across a song's waveform to chop the part you want, and a new beat is built around it. Tell the Producer how to flip it. Free, on your PC.",
    area: "transform",
    icon: "Film",
    hue: [32, 352],
    requires: [],
    ready: true,
    offlineNote: "Needs the music studio on your PC (free). With the PC off, the job can be filed in In Queue.",
  },
  {
    id: "artist-voice",
    title: "Artist Persona Studio",
    tagline: "Search any artist. Build the persona. Make the record.",
    blurb:
      "Type an artist and Jarvis checks your library, researches their voice, flow, writing and " +
      "production, and connects the models. Pick a persona, give it an idea or lyrics, and make a " +
      "complete song — sung lead, spoken ad-libs, mix and master — then save it to your library.",
    area: "voice",
    icon: "Mic",
    hue: [268, 32],
    // Nothing here gates the whole tool: research works without a GPU and the
    // song plan works without one too. Music and ad-libs are checked next to
    // the buttons that need them, where the message can say what to do.
    requires: [],
    ready: true,
    offlineNote:
      "Search, persona building from the public catalogue and songwriting work without a GPU. " +
      "Rendering, cloned ad-libs and mastering need the server; the stage says so where they are used.",
  },
];

export function toolById(id: string): ToolDef | undefined {
  return TOOLS.find((t) => t.id === id);
}

export const AREAS: { id: ToolDef["area"]; title: string; note: string }[] = [
  { id: "create", title: "Create", note: "Start from nothing but an idea." },
  { id: "transform", title: "Transform", note: "Start from music that already exists." },
  { id: "voice", title: "Voice", note: "Who is singing, speaking or rapping it." },
];

/** What every tool component is handed by the studio shell. */
export interface ToolProps {
  project: Project;
  /** Merge a patch into the open project and persist it. */
  update: (patch: Partial<Project>) => void;
  /** Merge into the tool's own `data` bag without touching the rest. */
  setData: (patch: Record<string, unknown>) => void;
  /**
   * Update against the project as it is NOW rather than as it was at render.
   *
   * Use this for anything written AFTER an `await` — a model answer, a finished
   * job. `update({ request: { ...project.request, style } })` spreads the copy
   * the component rendered with, so a lyric typed while the model was thinking
   * would be thrown away when the answer landed.
   */
  patch: (fn: (current: Project) => Partial<Project>) => void;
}
