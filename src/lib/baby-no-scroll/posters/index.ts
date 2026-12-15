// Every game's poster painter, by arcade id. One import per game so a game's
// artwork lives next to nothing else; the shelf asks posterFor(id).

import type { ArcadeId } from "../ages";
import { arcadeGame } from "../ages";
import { fallbackPoster } from "./fallback";
import type { PosterPainter } from "./types";
import { paint as aquarium } from "./aquarium";
import { paint as balloons } from "./balloons";
import { paint as blast } from "./blast";
import { paint as bubbles } from "./bubbles";
import { paint as catcher } from "./catcher";
import { paint as city } from "./city";
import { paint as colorlab } from "./colorlab";
import { paint as count } from "./count";
import { paint as dash } from "./dash";
import { paint as eggs } from "./eggs";
import { paint as faces } from "./faces";
import { paint as fireworks } from "./fireworks";
import { paint as fishing } from "./fishing";
import { paint as jelly } from "./jelly";
import { paint as memory } from "./memory";
import { paint as messages } from "./messages";
import { paint as music } from "./music";
import { paint as musicmaker } from "./musicmaker";
import { paint as peekaboo } from "./peekaboo";
import { paint as puzzle } from "./puzzle";
import { paint as race } from "./race";
import { paint as rescue } from "./rescue";
import { paint as shapes } from "./shapes";
import { paint as popup } from "./popup";
import { paint as sort } from "./sort";
import { paint as sparkle } from "./sparkle";
import { paint as tower } from "./tower";
import { paint as turbo } from "./turbo";
import { paint as zoom } from "./zoom";

const POSTERS: Partial<Record<ArcadeId, PosterPainter>> = {
  aquarium,
  balloons,
  blast,
  bubbles,
  catcher,
  city,
  colorlab,
  count,
  dash,
  eggs,
  faces,
  fireworks,
  fishing,
  jelly,
  memory,
  messages,
  music,
  musicmaker,
  peekaboo,
  popup,
  puzzle,
  race,
  rescue,
  shapes,
  sort,
  sparkle,
  tower,
  turbo,
  zoom,
};

export function posterFor(id: ArcadeId): PosterPainter {
  return POSTERS[id] ?? fallbackPoster(arcadeGame(id)?.hue ?? 200);
}
