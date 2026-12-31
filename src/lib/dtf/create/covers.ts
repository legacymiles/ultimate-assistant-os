// ---------------------------------------------------------------------------
// DTF Studio — the picture on every style card, in the Styles popup and Explore.
//
// In order: the artwork the person drew in the style (previewAssetId, handled by
// StyleArt), the style's own example picture once the owner's PC has drawn it
// (tools/styleprint-gallery wires those into GALLERY by the same slug), then a
// picture from the Styleprint gallery with a close look. The rest show their inks.
// Every picture here is one the app drew itself; none is a photo of anything real.
//
// Pure and tested.
// ---------------------------------------------------------------------------
import { GALLERY } from "@/lib/image-studio/styleprint/gallery";
import type { ShirtStyle } from "./types";

/** Style slug → a gallery picture with a close look, until its own is drawn. */
const NEAR: Record<string, string> = {
  "hollywood-blockbuster": "summer-blockbuster-one-sheet",
  "dark-thriller": "the-antagonist-reveal-poster",
  "due-date-comedy-poster": "two-in-the-afterglow",
  "zero-to-hero-transformation": "before-after-reveal",
  "space-captain": "star-voyage-family",
  "undercover-agents": "bodyguard-for-hire-trailer",
  "vampire-dynasty": "palace-oil-portrait",
  "retro-movie-rental-cover": "grindhouse-print",
  "apocalypse-rising": "after-the-fall-survivor-poster",
  "midnight-mafia": "street-cinema-sleeve",
  "neon-identity": "rain-city-crime-series-poster",
  "star-athlete-promo-poster": "twelfth-round-fight-poster",
  "game-winner-action-shot": "stadium-strobe",
  "ultimate-fight-night": "twelfth-round-fight-poster",
  "streetwear-collage": "sticker-bomb-demo-tape",
  "street-legend": "street-grain",
  "custom-sneaker-drop": "sole-hero-poster",
  "music-superstar-rollout": "platinum-pressing-portrait",
  "tokyo-underground": "neon-underground",
  "gothic-streetwear": "concrete-couture-campaign",
  "midnight-racing-club": "sodium-hour",
  "comic-pop": "origin-night-hero-poster",
  "artist-spotlight": "pause-on-channel-nine",
  "royal-renaissance": "palace-oil-portrait",
  "double-exposure": "rain-city-crime-series-poster",
  "last-photograph": "last-light-session",
  "underground-grunge": "sticker-bomb-demo-tape",
  "punk-propaganda": "landslide-campaign-poster",
  "outlaw-heritage": "dead-or-alive-wanted-sheet",
  "personal-time-capsule": "tape-twelve-living-room",
  "luxury-editorial": "the-editorial-set",
  "celebrity-fragrance-campaign": "unreasonable-fragrance-ad",
  "luxury-watch-society": "movement-macro-campaign",
  "luxury-magazine-spread": "newsstand-takeover-cover",
  "golden-sculpture": "living-statue-marble",
  "surreal-luxury": "cibachrome-gloss",
  "mugshot-millionaire": "height-chart-mixtape",
  "cereal-superstar": "mascot-cereal-box",
  "fake-celebrity-tabloid": "breaking-news-me",
  "luxury-parody": "billion-dollar-tissue",
  "absurdist-comedy": "grand-touring-lawn-mower",
  "corporate-villain": "money-room-set",
  "fake-billionaire": "impossible-flex",
  "internet-legend": "die-cut-reaction-stickers",
  "unbothered-energy": "the-sly-glance",
  "character-chaos": "photo-dump-contact-sheet",
  "vintage-comedy-club": "velvet-soul-sleeve",
  "awkward-family-studio-portrait": "department-store-sky-backdrop",
  "family-disaster-movie": "snowglobe-feature-poster",
  "family-heist-crew": "frontier-family-western",
  "family-superteam": "origin-story-heroes",
  "plushie-transformation": "storybook-3d-feature-poster",
  "museum-collection": "living-statue-marble",
  "energy-drink-legend": "movement-macro-campaign",
  "ultimate-food-commercial": "drive-thru-royalty",
  "future-product-launch": "chrome-and-shadow",
  "fake-billion-dollar-brand": "billion-dollar-tissue",
  "video-game-cover": "boxed-hero-game-cover",
  "playable-character-select": "reunion-special-promo-blast",
  "surreal-dreamer": "dream-world-drift",
  "giant-among-us": "giant-over-miniature-city",
  "gravity-doesnt-exist": "impossible-sleeve-universe",
  "portal-jumper": "monumental-portal-traveler",
  "alternate-universe": "split-identity-sleeve",
  "living-headspace": "time-traveler-collage",
  "floating-empire": "floating-city-atlas",
  "legendary-warrior": "realm-of-ash-and-banner-poster",
  "intergalactic-empire": "twin-suns-saga-key-art",
  "heaven-and-hell": "split-identity-sleeve",
  "nature-reclaimed": "after-the-fall-survivor-poster",
  "dreamscape-architecture": "floating-city-atlas",
  "ancient-civilization": "living-statue-marble",
  "airbrush-90s": "glamour-lab-1985",
  "wrestling-superstar": "followspot-haze",
  "psychedelic-dimension": "aerochrome-false",
  "underwater-kingdom": "sunken-kingdom-fabric",
  "cartoon-channel-of-you": "die-cut-reaction-stickers",
};

const slugOf = (s: Pick<ShirtStyle, "id" | "origin">) => (s.origin === "starter" ? s.id.replace(/^starter-/, "") : "");
const picture = (key: string | undefined) => (key ? (GALLERY[key]?.[0]?.src ?? null) : null);

/** The example picture for a style that has nothing drawn in it yet, or null (show its inks). */
export function coverFor(s: Pick<ShirtStyle, "id" | "origin">): string | null {
  const slug = slugOf(s);
  return slug ? (picture(slug) ?? picture(NEAR[slug])) : null;
}

/** A picture for an answer that is only words ("Pop art"), so the four answers look alike. */
export function coverForWords(label: string): string | null {
  const t = label.toLowerCase();
  const hit = (
    [
      [/pop ?art|cartoon|sticker/, "die-cut-reaction-stickers"],
      [/comic|manga|anime|superhero/, "origin-night-hero-poster"],
      [/screen ?print|propaganda|poster art|retro graphic/, "landslide-campaign-poster"],
      [/bootleg|rap tee|collage|streetwear/, "sticker-bomb-demo-tape"],
      [/movie|film|cinema|blockbuster/, "summer-blockbuster-one-sheet"],
      [/noir|thriller|horror/, "the-antagonist-reveal-poster"],
      [/painting|oil|renaissance|portrait/, "palace-oil-portrait"],
      [/neon|cyber/, "rain-city-crime-series-poster"],
      [/vintage|western|old photo|heritage/, "dead-or-alive-wanted-sheet"],
      [/magazine|editorial|fashion/, "newsstand-takeover-cover"],
      [/surreal|dream/, "impossible-sleeve-universe"],
      [/fantasy|knight|warrior/, "realm-of-ash-and-banner-poster"],
    ] as [RegExp, string][]
  ).find(([re]) => re.test(t));
  return picture(hit?.[1]);
}

/** Exported for the test: a typo here would show as a missing picture. */
export const NEAR_COVERS = NEAR;
