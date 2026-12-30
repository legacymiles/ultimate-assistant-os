// ---------------------------------------------------------------------------
// DTF Studio › Create — the shop's craft rules for cinematic shirt art.
//
// The owner, 29 Dec 2026: *"u need tips and tricks on better cooler, cinematic
// or realistic design artwork that can be put on t shirts … they dont have to
// be blank but it has to be designed to have negative transparent space in the
// background."* These twelve rules came out of drawing the five example designs
// (docs/superpowers/specs/dtf-studio-create/examples/) — what worked, and the
// two misses the alpha check caught. The artist agent is handed them every turn
// (ARTIST_SYSTEM) and the drawer gets the backdrop rule (BACKDROP_RULE), so the
// site follows them instead of a sheet just describing them.
// ---------------------------------------------------------------------------

export const CRAFT: { rule: string; how: string }[] = [
  { rule: "Design a shape, not a picture", how: "the whole design reads as one bold silhouette — a badge, a splash, a diagonal swoosh; if a rectangle shows, it is a poster" },
  { rule: "The background is a shape too", how: "cool backdrops are welcome — a sunburst cut to a circle, a sliced sunset disc, paint splashes, a neon triangle, a scene inside an emblem — but they stop at a designed edge; past it is shirt" },
  { rule: "Fade with dots, never blur", how: "halftone dots, spray specks, drips, sparks and stars end the shape; soft gradients and glows become semi-transparent pixels that print as haze or a white halo" },
  { rule: "Outline plus keyline", how: "a thick dark outline holds the art and a light keyline around the outside separates it from any shirt colour" },
  { rule: "Realism inside, graphic outside", how: "render fur, chrome, skin and fabric realistically, then lock it in with bold edges and flat backdrop colours" },
  { rule: "One cinematic light", how: "one story light — forge glow, neon spill, moonlight, sunset rim — drawn as solid bright colour on the edges, not a faint glow" },
  { rule: "Type is illustration", how: "3D bevelled block letters, wildstyle, ribbon banners, arched varsity; words overlap the subject or grow out of the action; one to three big words, spelled exactly" },
  { rule: "Break the frame", how: "let the hero step out of its circle, sun or emblem — depth, and no stamped look" },
  { rule: "Hierarchy 60 / 25 / 15", how: "hero about 60 %, title about 25 %, accents 15 %; one focal point that reads in a second from across a room" },
  { rule: "Four to six inks, chosen for the shirt", how: "check every ink against the shirt colour; dark detail on a dark shirt needs the keyline to carry it" },
  { rule: "Print-safe detail", how: "no hairlines; lines at least about 0.5 mm and details at least 1.5 mm at print size; 300 DPI at the final size" },
  { rule: "Never draw the garment", how: "the artwork alone — no T-shirt, mockup or model in the picture; the shirt colour only decides contrast" },
];

/** The rules as the artist agent reads them. */
export function craftBlock(): string {
  return CRAFT.map((c, i) => `${i + 1}. ${c.rule}: ${c.how}.`).join("\n");
}

/** Handed to the drawer on every transparent design: a backdrop is allowed, a box is not. */
export const BACKDROP_RULE =
  "Any backdrop is a designed shape behind the subject — a sunburst disc, a sliced sunset, paint splashes, a neon frame or an emblem circle — that stops at a clear edge and fades out with halftone dots, spray specks, drips or sparks, never with a soft blur; break the frame where it adds depth; a thick dark outline and a light keyline around the whole design.";
