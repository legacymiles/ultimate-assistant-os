// ---------------------------------------------------------------------------
// What a starred app's promo poster is made of.
//
// No app in the catalog has a picture. Every one of them has two hue numbers
// and an `iconStyle`, because that is what `AnimatedIcon` has always drawn
// from — so that is what a poster is drawn from too. This matters more than it
// looks: the owner asked for a poster on "every starred widget added from now
// on", and a poster that needs a painted image cannot appear the instant
// somebody stars an app. Drawn art appears immediately, for an app that ships
// tomorrow as readily as for Cook Connect.
//
// Painted key art (Flux 2 Klein on the owner's own GPU, free — the
// `promo-poster` skill) is an upgrade on top, not the mechanism: put the two
// cuts in `public/posters/<slug>-{wide,tall}.webp`, name them in PAINTED
// below, and that app's card uses them instead. Nothing else changes, and
// every app without them keeps the drawn art.
// ---------------------------------------------------------------------------

import type { CatalogProject, IconStyle } from "@/lib/catalog";
import { DROPS, type DropId } from "./linkdrop/destinations";

/**
 * Which cut of a poster is wanted. A 16:7 billboard cropped down to a 2:3
 * spine keeps a seventh of the picture, so key art is painted twice — once
 * composed wide, once composed tall — rather than cropped.
 */
export type PosterShape = "wide" | "tall";

/** The two cuts of one app's painted key art. */
export interface Painted {
  wide: string;
  tall: string;
}

/** The art a poster draws. `image` wins over `motif` when it is set. */
export interface PosterArt {
  h1: number;
  h2: number;
  /** Which figure is drawn on the art. Mirrors the app's own icon style. */
  motif: IconStyle;
  /** Painted key art, when it has been made for this app at this shape. */
  image?: string;
}

/**
 * Apps whose poster has been painted — cinematic key art drawn free on the
 * owner's own card (Flux 2 Klein on WanGP), to the `promo-poster` skill.
 * An app that is not here keeps the drawn art, so a set can be painted one at
 * a time and a newly starred app is never left with a blank card.
 */
export const PAINTED: Readonly<Record<string, Painted>> = {
  "cook-connect": {
    wide: "/posters/cook-connect-wide.webp",
    tall: "/posters/cook-connect-tall.webp",
  },
  "viral-studio-content": {
    wide: "/posters/viral-studio-content-wide.webp",
    tall: "/posters/viral-studio-content-tall.webp",
  },
};

/** The two hues every project carries, and the figure to draw with them. */
export function posterArt(
  project: Pick<CatalogProject, "slug" | "hue" | "iconStyle">,
  shape: PosterShape = "wide",
): PosterArt {
  const [h1, h2] = project.hue;
  const image = PAINTED[project.slug]?.[shape];
  return {
    h1,
    h2,
    // An app added later with no style still gets a poster rather than a hole.
    motif: project.iconStyle ?? "rings",
    ...(image ? { image } : {}),
  };
}

/**
 * The billboard and the spines. The first starred app is the billboard —
 * "first" is the owner's own order, which they set by starring, so the one
 * they care about most is the one that goes big.
 */
export function splitPosters<T>(starred: readonly T[]): { lead: T | null; rest: T[] } {
  if (starred.length === 0) return { lead: null, rest: [] };
  return { lead: starred[0], rest: starred.slice(1) };
}

/** The drop destination for an app, when that app takes pasted links. */
export function dropFor(slug: string): DropId | null {
  return DROPS.find((d) => d.slug === slug)?.id ?? null;
}

/**
 * Where a link box belongs for one app. The owner's rule is that no app shows
 * up twice on the page, so exactly one of these is true at a time: an app with
 * a poster carries its box on it, and an app without one keeps it in its own
 * widget. Nothing is ever lost by starring or unstarring.
 *
 * `withPosters` is the apps that really have a poster on screen — NOT the raw
 * stars. An app can be starred and still have no poster (one in `WIDGET_SLUGS`
 * has no App plugins entry to resolve), and passing the stars instead stood a
 * widget's box down for a poster that was never drawn, taking the box off the
 * page altogether.
 */
export function dropLivesOnPoster(slug: string, withPosters: readonly string[]): boolean {
  return dropFor(slug) !== null && withPosters.includes(slug);
}
