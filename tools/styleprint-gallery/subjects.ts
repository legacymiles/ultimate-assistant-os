// What each of a style's three pictures is OF.
//
// The first is the card: a different hero per category, so forty cards are not
// forty chest-up portraits. The other two are shared across every style on
// purpose — the same two subjects drawn forty ways IS the comparison this
// gallery exists to show.
import type { Category } from "../../src/lib/image-studio/styleprint/types";

export const HERO: Record<Category, string> = {
  Photography: "a person walking alone along a wet city street at night, seen from across the road",
  Portrait: "a close portrait of one person looking just past the camera, head and shoulders",
  Fashion: "one model standing full length against a plain wall, weight on one hip",
  Music: "a singer at a microphone on a small stage, caught mid-phrase",
  Film: "a person sitting alone in a parked car, seen through the windscreen",
  Experimental: "a single wooden chair in the middle of an empty room",
};

export const ALSO = [
  "two people talking on a doorstep, one half-turned away",
  "a person getting out of a car, one foot already on the kerb",
];

export function subjectsFor(category: Category): string[] {
  return [HERO[category], ...ALSO];
}
