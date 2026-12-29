// ---------------------------------------------------------------------------
// "Start from an idea" — the shelf under the chat.
//
// A blank prompt box is the hardest thing to answer, so each idea is a whole
// starting point: it sets the cut, sets the look, and writes the first message
// for you. Pressing one leaves everything editable — it fills the chat, it does
// not send it.
//
// Each idea names a real director preset and a real rendering style, so none of
// them can drift out of step with the engine (a test pins that).
// ---------------------------------------------------------------------------

import type { RenderingStyleId } from "../taxonomy";

export interface Idea {
  id: string;
  /** The director this idea is cut with. */
  presetId: string;
  look: RenderingStyleId;
  title: string;
  /** Genre and feel, under the title. */
  line: string;
  /** What lands in the prompt box. The user's words from here on. */
  prompt: string;
}

export const IDEAS: Idea[] = [
  {
    id: "corridor",
    presetId: "velvet-suspension",
    look: "cinematic-realism",
    title: "Hotel corridor, one take",
    line: "r&b · slow light",
    prompt: "She walks a long hotel corridor at night, singing to herself. Warm lamps, rain on the windows, nothing hurried.",
  },
  {
    id: "stage",
    presetId: "handheld-riot",
    look: "photoreal",
    title: "Stage, hard red light",
    line: "rock · fast cuts",
    prompt: "A packed small venue. Hard red light, sweat, hands in the air, the band going flat out.",
  },
  {
    id: "lasers",
    presetId: "laser-grid-lock",
    look: "cinematic-realism",
    title: "Lasers on the drop",
    line: "house · light as rhythm",
    prompt: "A dark room where the lights do the cutting. Lasers and haze, the crowd only visible in flashes, everything landing on the drop.",
  },
  {
    id: "impossible-room",
    presetId: "liquid-reverie",
    look: "surreal-illustration",
    title: "A room that shouldn't exist",
    line: "electronic · dreamlike",
    prompt: "She is in a room where the furniture floats and the window opens onto another sky. Calm about it, like it is normal.",
  },
  {
    id: "colour-wall",
    presetId: "out-of-frame",
    look: "cinematic-realism",
    title: "Colour wall, wide lens",
    line: "rap · monumental",
    prompt: "Her against flat walls of saturated colour, shot wide and low so she fills the frame. Glossy light, nothing else in shot.",
  },
  {
    id: "street",
    presetId: "streetframe-collage",
    look: "photoreal",
    title: "Street at night, handheld",
    line: "drill · restless",
    prompt: "Night streets, handheld and close. Shop lights, wet pavement, her moving through it with friends.",
  },
  {
    id: "kitchen",
    presetId: "golden-hour-road",
    look: "cinematic-realism",
    title: "Kitchen, late afternoon",
    line: "country · a short film",
    prompt: "Late afternoon in a kitchen. She sings while the light moves across the table. A small story, told properly.",
  },
  {
    id: "panels",
    presetId: "comic-panel-punch",
    look: "comic-book",
    title: "Rooms as panels",
    line: "pop · graphic",
    prompt: "Every shot is a different room, framed dead-on like a panel. Bold colour, strong symmetry, one idea per room.",
  },
];
