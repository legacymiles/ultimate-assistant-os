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
  { rule: "Real first", how: "people, animals, food, cars and objects look PHOTOGRAPHED — real skin texture and pores, real hair strands, real catchlights, real chrome and fabric — unless the person asked for a cartoon or a drawn look; never airbrushed plastic skin, never a flat vector face by default" },
  { rule: "The backdrop is a designed scene, never a plain circle", how: "pick a backdrop that belongs to the idea: a 90s bootleg-rap-tee airbrushed sky in a shield with chrome stars and smoke, a torn-poster collage with halftone and real flowers, a painted wreath with a ribbon banner, a graffiti spray burst with drips and splatter, tattoo flash (roses, dagger, swallows, banner), a neon sign frame on brick, a vintage concert-poster sunburst, a stained-glass arch, a comic speed-line burst, a lowrider-chrome emblem" },
  { rule: "One shape with a wide margin", how: "the whole design is one contained silhouette, centred, with empty margin on every side — nothing touches the picture's edges, so it lifts off cleanly and sits on any shirt" },
  { rule: "Designed edges", how: "the backdrop stops at a deliberate edge — torn paper, a shield, a wreath, drips, splatter, a banner — and anything that fades (smoke, glow) stays inside that edge" },
  { rule: "One cinematic light", how: "one story light — sunset rim, neon spill, forge glow, moonlight — the same light on the people and the backdrop" },
  { rule: "Type is illustration", how: "chrome script, 3D bevelled block letters, ribbon banners, arched varsity, tattoo lettering; one to three big words, spelled exactly, overlapping the scene" },
  { rule: "Break the frame", how: "let a head, an arm or a skateboard step out past the backdrop's edge — depth, and no stamped look" },
  { rule: "Hierarchy 60 / 25 / 15", how: "the people about 60 %, the backdrop about 25 %, accents 15 %; one focal point that reads in a second from across a room" },
  { rule: "Chosen for the shirt", how: "check the colours against the shirt; dark hair on a black shirt needs the backdrop or a rim light behind it" },
  { rule: "Print-safe detail", how: "no hairlines; details at least about 1.5 mm at print size; 300 DPI at the final size" },
  { rule: "Never draw the garment", how: "the artwork alone — no T-shirt, mockup or model wearing it; the shirt colour only decides contrast" },
];

/** The rules as the artist agent reads them. */
export function craftBlock(): string {
  return CRAFT.map((c, i) => `${i + 1}. ${c.rule}: ${c.how}.`).join("\n");
}

/**
 * Designed backdrops the drawer is handed when the brief names none. Each one
 * was tried on Nano Banana 3 on 29 Dec 2026 (real-people/ in the spec folder)
 * and came back as a cool shirt graphic, not a plain disc. Picked by variant so
 * "2 more" never repeats the backdrop.
 */
export const BACKDROPS = [
  "a 90s bootleg-rap-tee backdrop: an airbrushed purple-to-orange sunset sky inside a rounded shield, gold sunburst rays, chrome four-point stars and drifting smoke",
  "a layered collage backdrop: torn cream poster paper with a coral sun disc, palm silhouettes, a band of coarse halftone dots and real flowers spilling over the torn edges",
  "an oval wreath of painted magnolias and eucalyptus around a deep green centre, wrapped by a flowing gold ribbon banner",
  "an explosive graffiti backdrop: a jagged spray-paint burst in electric blue and acid yellow with drips, splatter and wildstyle tags (no brand names)",
  "a classic tattoo-flash backdrop: red and black roses, a heart pierced by a dagger, swallows in flight and a scroll banner",
  "a glowing neon-sign frame on a cut-out patch of brick wall, with the neon light spilling onto the subject",
  "a vintage concert-poster sunburst in cream and burnt orange, trimmed to a ticket-stub shape with halftone fades",
] as const;

/** A backdrop for a variant: the brief's own when it names one, else the next in the bank. */
export function backdropFor(composition: string, variant = 0): string | null {
  if (/backdrop|background|behind (him|her|them|it)|wreath|collage|sunburst|burst|frame|shield|emblem|flash/i.test(composition) && variant === 0) return null;
  return BACKDROPS[variant % BACKDROPS.length];
}

/** Handed to the drawer on every transparent design: a designed backdrop, a wide margin, never a box. */
export const BACKDROP_RULE =
  "The whole design is ONE contained shape with a clean, designed outer silhouette, centred, with a wide empty margin on every side — nothing touches the edges of the image; any smoke, glow or spray stays inside the design's edge.";
