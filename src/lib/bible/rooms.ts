// ---------------------------------------------------------------------------
// The Bible's rooms, named once.
//
// This app is several applications behind one front door, the way EA World and
// Jarvis Audio Studio are (src/lib/ea-world/studios.ts). All four rooms are built;
// a room declared with `built: false` renders a panel saying what it will
// hold, so the owner can see the shape of the building while it fills.
//
// Deliberately not inside the shell component. The page is a server component
// and validates `?studio=` before rendering anything, and a "use client"
// module's plain functions cannot be called from the server.
// ---------------------------------------------------------------------------

export type RoomId = "plans" | "scout" | "plays" | "funding";

export interface RoomDef {
  id: RoomId;
  label: string;
  /** What this room is for, shown beside the label where there is room. */
  hint: string;
  blurb: string;
  /** False renders the not-built panel instead of mounting anything. */
  built: boolean;
  /** Accent hue 0-360. The shell's ambient light shifts to it. */
  hue: number;
}

export const ROOMS: RoomDef[] = [
  {
    id: "plans",
    label: "Build Plans",
    hint: "how do I make this?",
    blurb:
      "Every idea you have had, each one holding the ordered, costed, sourced list of what you "
      + "actually do to make it exist and sell the first one. Talk to it to make it cheaper, swap a "
      + "material, or ask whether a step is even allowed where you live.",
    built: true,
    hue: 36,
  },
  {
    id: "scout",
    label: "Deal Scout",
    hint: "what is underpriced near me?",
    blurb:
      "Houses and things priced under what they are worth — tax sales, land banks, foreclosures, "
      + "probate, government surplus and free stuff — and the deals you are working, with the profit "
      + "already made, the cash tied up and the spread still on paper. Found in Money Agent Studio, "
      + "read here live.",
    built: true,
    hue: 168,
  },
  {
    id: "plays",
    label: "Money Plays",
    hint: "what is making money?",
    blurb:
      "Every money agent running in Money Agent Studio — clippers, faceless channels, paid clipping "
      + "campaigns — with what each has made, its views, what it is estimated to earn and what it actually "
      + "paid. The two apps stay separate; the earnings flow in here.",
    built: true,
    hue: 268,
  },
  {
    id: "funding",
    label: "Funding",
    hint: "where does the money come from?",
    blurb:
      "The broker's desk reference from the 6 Figure Funder course: qualify a client in one sheet, every "
      + "lender's rules and minimums, cheat sheets, plays, mistakes and call scripts — searchable.",
    built: true,
    hue: 320,
  },
];

export const DEFAULT_ROOM: RoomId = "plans";

export function isRoom(value: unknown): value is RoomId {
  return ROOMS.some((r) => r.id === value);
}

export function roomDef(id: RoomId): RoomDef {
  return ROOMS.find((r) => r.id === id) ?? ROOMS[0];
}
