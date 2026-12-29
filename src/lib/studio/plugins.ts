// ---------------------------------------------------------------------------
// The apps that have moved out of the hub and into Jarvis.
//
// Neither kind is a copy. The app still has exactly one definition, in the hub
// catalog (src/lib/catalog.ts), and still runs at its own route; what moves is
// where the owner goes looking for it. So this file is only the allowlists, and
// they are also the rule that keeps the two places from showing the same app
// twice: a slug listed here leaves the hub grid (`hubProjects`) and appears in
// Jarvis instead. Moving another finished app across is adding a slug.
//
// There are two ways in, and the difference is whether you leave Jarvis to use
// the app. A PLUGIN is a door out: its card on the App plugins page opens the
// whole app in its own tab, because it is a place you go and work for a while.
// A TOOLBOX app opens inside Jarvis, in the rail's Toolbox folder next to
// Skills and Tools, because it is something you reach for mid-thought and then
// carry on — and leaving the assistant to use it is the friction that stops you
// reaching for it at all.
// ---------------------------------------------------------------------------

import { PROJECTS, type CatalogProject } from "@/lib/catalog";
import { onTheWall } from "@/lib/studio-home/panels";

/**
 * The slugs allowed in, in the order they should appear.
 *
 * This is the allowlist for Jarvis as a whole, not for the App plugins page on
 * its own, which is why the studios are still in it. A studio has a panel on
 * the Studio tab instead of a card here, but it has still moved into Jarvis and
 * still has to stay off the hub's front grid — `inJarvis` reads this list, so
 * taking a studio out of it would put the tile back on the hub and give the one
 * app two front doors again. `studioPlugins` is where the Studio tab's own
 * studios are dropped.
 */
export const PLUGIN_SLUGS = [
  "onboarding",
  "website-studio",
  "3d-assets",
  "seedance-studio",
  "jarvis-audio-studio",
  "image-studio",
  "viral-studio-content",
  "gods-eye-view",
  "jarvis-remote",
  "game-studio",
  "ai-rankings",
  "cook-connect",
  "trading-studio",
  "baby-no-scroll",
  "dump-finder",
  "personas-studio",
  "money-agent-studio",
  "contradicting",
  "workflow-maker",
  "custom-video-swap",
  "video-director",
  "motion-lab",
  "buildflip-2",
  "search-infrastructure",
  "dtf-studio",
  "ai-live-studio",
  "h3-experiments",
  // The last of the hub grid (owner's call, 2026-11-25). The hub's front page
  // was a room nobody walked through: every app it still held was reached from
  // Jarvis anyway, so `/` now sends you here and these came across with it.
  // `jarvis` itself is deliberately NOT in this list — a card inside Jarvis
  // that opens Jarvis is a door to the room you are standing in.
  "profiles",
  "smart-shot-videos",
  "video-studio-arena",
  "3d-studio",
  "realtime-lucy",
  "realtime-agent",
  // "queue-247" left this list on 2026-12-23: it is now a section of
  // Self-Improving Apps, which has the card. MERGED_INTO below is the record.
  "friends-night-out",
  "std-safe",
  // The hub grid is gone, so an app that is not on this list has no door at
  // all - you can only reach it by typing the URL. That is exactly what
  // happened to the sourcing desk: it was in the catalog from the first
  // commit and still invisible, because the catalog is what an app IS and
  // this list is where it is REACHED FROM.
  "vendor-sourcing",
] as const;

/**
 * The apps that open INSIDE Jarvis, as tabs in the Toolbox folder.
 *
 * The rail draws these, with its own label and icon, in src/components/jarvis/
 * Jarvis.tsx — a tab needs a component to mount, which an allowlist of slugs
 * cannot supply. What lives here is the half the hub needs to know: that these
 * two are no longer tiles on the front page.
 */
/**
 * Apps that live ONLY as a Jarvis Dashboard widget — no App plugins card and
 * no hub tile. iPhone Notes and Text Inbox share the one "iPhone" widget
 * (owner's call, Oct 2026). Their routes stay for the widget's sheets, the
 * Text Inbox Home Screen app and its notifications.
 *
 * YouTube Videos and Find My Life came off the App plugins page the same way
 * (owner's call, Nov 2026): both were already drawn on the Dashboard, so a
 * card as well was the second door to a thing you glance at rather than go
 * and work in. They stay HERE rather than leaving the list, because dropping
 * a slug out of the allowlists altogether would put its tile back on the hub
 * grid and give the one app two front doors again. Their routes stay live for
 * the widget's expanded view, the Shortcuts ping and the onboarding sheet.
 */
export const WIDGET_SLUGS = ["iphone-notes", "text-inbox", "youtube-videos", "find-my-life"] as const;

export const TOOLBOX_SLUGS = ["prompt-architect", "projects-timeline"] as const;

/**
 * Apps that now live inside another app — "one home per kind of thing".
 *
 * Each still has its catalog entry (the detail page, the Projects Timeline
 * history and old links all read it), and its old route either redirects into
 * its new home with the right section open or — for the two Website Studio
 * absorbed — stays live because something else already opens it. What it loses
 * is a tile of its own: a merged slug leaves the hub grid AND the App plugins
 * page, because the home it moved into is already listed in one of them. The
 * value is the slug of that home, which may itself be merged: EMBER Reveal is
 * the Showcase inside Website Redesigner, inside App Builder, inside Website
 * Studio, and `homeOf` follows the chain to the end.
 */
export const MERGED_INTO: Record<string, string> = {
  "ea-world": "trading-studio",
  "ea-lab": "trading-studio",
  "ea-feature-list": "trading-studio",
  "multi-order-calculator": "trading-studio",
  "game-creator": "game-studio",
  "slippery-escape": "game-studio",
  "item-storm-arena": "game-studio",
  // The two apps Website Studio consolidated (Nov 2026). Unlike the merges
  // above, these keep live routes rather than redirecting into their new home:
  // /apps/app-builder is what Jarvis chat's `app_builder` tool pulls up in a
  // sheet and what an In Queue hand-off opens, and /apps/client-review?site=
  // <secret> is the link every client already holds — it serves the Studio's
  // client mode now. So the merge is about where the OWNER goes looking, which
  // is the Studio's panel on the Studio tab.
  "app-builder": "website-studio",
  "client-review": "website-studio",
  "website-redesigner": "website-studio",
  "fire-reveal": "website-redesigner",
  "kart-showcase": "website-redesigner",
  "financial-bible": "money-agent-studio",
  // The 24/7 Queue moved inside Self-Improving Apps (Dec 2026, the owner's
  // ask: "move the 24/7 in queue app inside of this project timeline app").
  // Same command center, now one of its five sections; /apps/queue-247
  // redirects to ?section=queue so every link already out there still lands.
  "queue-247": "projects-timeline",
};

/** Whether this app now lives inside another app, and so has no tile of its own. */
export function isMerged(slug: string): boolean {
  return Object.prototype.hasOwnProperty.call(MERGED_INTO, slug);
}

/** The top-level home a merged app lives in today (follows a chain), or null. */
export function homeOf(slug: string): string | null {
  let at = slug;
  for (let i = 0; i < 8 && isMerged(at); i++) at = MERGED_INTO[at];
  return at === slug ? null : at;
}

export interface StudioPlugin {
  slug: string;
  title: string;
  tag: string;
  /** The first sentence of the catalog overview — the full one is an essay. */
  blurb: string;
  href: string;
  hue: number;
  status: CatalogProject["status"];
  /** Why it earns a place next to the workflows. */
  why: string;
}

/** One line, and only the first: the catalog overviews run to paragraphs. */
function firstSentence(text: string): string {
  const cut = text.match(/^.*?[.!?](?=\s|$)/);
  return (cut ? cut[0] : text).trim();
}

const WHY: Record<string, string> = {
  "3d-assets":
    "Describe a machine or drop a photo and your PC does the rest: five matching views, a parts list with real "
    + "sizes, a CAD build, a Three.js model you can pull apart, and a looping film. Everything it makes stays "
    + "here, ready to put in a website or a game.",
  "h3-experiments":
    "The lab that teaches itself how to prompt MiniMax H3. One Master Prompt Guide - the only one, published "
    + "as the one h3-prompt skill - and experiments that change a few prompting techniques at a time, render "
    + "them against the guide on your own WanGP with the same seed, measure every clip with ffmpeg and have a "
    + "judge score what it sees. A technique only reaches the guide when the evidence clears the bar, and you "
    + "approve it. 43 genre modules, because a fight scene is not prompted like a sitcom.",
  "search-infrastructure":
    "The one plugin every other plugin uses without knowing it. Each of these searches the web at some "
    + "point — for a price, a campaign, a headline, a fact — and none of them holds a provider or a key: "
    + "they all call this, which tries your own SearXNG first and only reaches a paid provider when "
    + "nothing you run is up. Come here to see which instance is answering, what every app has been "
    + "spending, and to hand someone a key of their own.",
  "money-agent-studio":
    "Agents that make videos that make money: clip the best moments out of long videos, run faceless channels, and work paid "
    + "clipping campaigns. Your PC makes them, you approve every one, Content Creator Studio posts them, and the money shows in Financial Bible.",
  contradicting:
    "Receipts for “I never said that.” A clip-on Omi recorder streams the conversation in; when someone denies a line, the "
    + "exact words and time come back on your phone, with the lead-up one tap away. Consent-first and fair to both people.",
  "seedance-studio":
    "Studio the other way round. Every workflow here starts from a prompt and the audio arrives last; "
    + "this one starts from the track — it measures the tempo, the bar lines, the sections and the "
    + "drops, transcribes the words, and cuts the film TO them, with the lip-sync ranges outranking "
    + "the prompt on any shot that sings.",
  "jarvis-audio-studio":
    "The soundtrack half of Studio, all three parts of it. Confirm the exact recording a workflow is "
    + "cut to and pull a file of it with its licence recorded, so a finished piece never ships on "
    + "audio nobody can account for; read back what a track actually is — tempo, key, energy — when a "
    + "workflow needs to be cut to it; or write and render the song itself when nothing that exists "
    + "fits the film.",
  "image-studio":
    "Where a frame gets made before it moves. Its specialist agents keep a face across a whole set of "
    + "stills, so the first frame a video workflow is handed is already the person and the look you "
    + "meant, rather than something the video model guessed at.",
  "viral-studio-content":
    "The clips a video workflow is pointed at, kept in one place: viral sounds, fights, dances and "
    + "motion, each on its own board. Paste a link and it lands where you are; hover and it plays — so "
    + "the reference is real footage you picked, not a name a model guessed at.",
  "gods-eye-view":
    "Real satellite, aircraft and camera feeds to shoot from, or to grab a location plate no stock library has.",
  "game-studio":
    "Every game in one place. Create is Game Creator — describe a game and Unreal on this PC builds it, "
    + "playtests it and packages it — and Unfinished games is the shelf of games that play but are not "
    + "done, each playable right in the list with a Finish it button that hands the rest to Claude Code.",
  "trading-studio":
    "Every trading-bot tool behind one switcher: EA World for what you learned and EA Lab for what you "
    + "measured (both on this PC for now), Replay to watch a bot trade a real past session tick by tick, "
    + "the outside Terminals, the Feature List of every spec, and the gold basket Calculator.",
  "ai-rankings":
    "The written case for which model to reach for. Cost, whether it runs on your own machine, and "
    + "whether it needs a key you hold — with your own notes as the reason a tool keeps its rank.",
  "cook-connect":
    "Recipes written well enough to hand straight to a food-photography or ASMR workflow, and a table to "
    + "play somebody at while a render runs.",
  "ea-lab":
    "The one plugin that renders nothing and refuses things. Drop a trading bot into a watched folder "
    + "and it is backtested on this PC, filed by how it fails, and rated on results it has not seen "
    + "before — with peak unhedged exposure, the number that decides whether an account survives and "
    + "the one no MetaTrader report prints.",
  "ea-world":
    "The plugin that holds everything LEARNED rather than everything made. Trading bots, their source "
    + "as readable text, the mechanics worth stealing with the MQL4 that actually survives a live "
    + "server, and the families filed by how they die — then a bench that assembles any of it into one "
    + "build prompt and names the contradictions first, because a drawdown ceiling and a loss-doubling "
    + "sizer both get implemented and only one gets obeyed. EA Lab measures a bot; this is where it is "
    + "understood.",
  "financial-bible":
    "The plugin that turns an idea into Saturday morning. Everything else here makes something to "
    + "look at; this one costs it, sources it, puts it in order, and then argues with you about it — "
    + "cheaper, different material, is this even allowed here — handing back the edit as a diff with a "
    + "lower total rather than another wall of text. It refuses to talk about LLCs and marketing until "
    + "asked, which is why the plan gets read.",
  "baby-no-scroll":
    "The only plugin here that is used by handing the device away. Every other one of these is a place "
    + "to do work; this is the twenty minutes you get to do it in. One video or one game fills the "
    + "screen, everything else is taken away, and the way out is a padlock that has to be dragged the "
    + "whole width of the screen — a gesture question rather than a password one, because a password "
    + "typed one-handed in a dark room is the thing nobody does twice.",
  "dump-finder":
    "The one plugin that is used from a truck cab. Everything else here makes or keeps something; this "
    + "answers where a load of millings, concrete, trash or scrap can go within so many miles, nearest "
    + "first, with Directions one tap away, and keeps the price a ton and the gate hours you learned "
    + "on each site so the next load does not start with a phone call.",
  "personas-studio":
    "Where the content goes out. Every workflow here makes a video; this is where each one meets the "
    + "persona and the account it belongs to — planned on a calendar at the hour that persona's own "
    + "numbers say works, posted for you when the time comes, and then watched view by view so the "
    + "next morning's ideas start from what actually landed.",
};

/**
 * The cards on the App plugins page.
 *
 * Three kinds of slug are dropped, all for the same reason — one app, one door.
 * A slug that has left the catalog would render a card that goes nowhere. One
 * that has merged into another app is reached through that app's card. And a
 * studio with a panel on the Studio tab is reached from the wall, which is a
 * picture of what the studio makes rather than a line of text, so a card here
 * as well would be the worse of two doors to the same place.
 */
export function studioPlugins(): StudioPlugin[] {
  return PLUGIN_SLUGS.flatMap((slug) => {
    const p = PROJECTS.find((x) => x.slug === slug);
    if (!p || isMerged(slug) || onTheWall(slug)) return [];
    return [
      {
        slug: p.slug,
        title: p.title,
        tag: p.tag ?? "",
        blurb: firstSentence(p.overview),
        href: p.appUrl ?? `/apps/${p.slug}`,
        hue: Array.isArray(p.hue) ? p.hue[0] : 220,
        status: p.status,
        why: WHY[slug] ?? "",
      },
    ];
  });
}

/** Whether this app is offered as a card on Jarvis's App plugins page. */
export function isPlugin(slug: string): boolean {
  return (PLUGIN_SLUGS as readonly string[]).includes(slug);
}

/** Whether this app opens inside Jarvis, as a tab in the Toolbox folder. */
export function isToolboxApp(slug: string): boolean {
  return (TOOLBOX_SLUGS as readonly string[]).includes(slug);
}

/** Whether this app has moved to Jarvis, either way, and has left the hub. */
export function inJarvis(slug: string): boolean {
  return isPlugin(slug) || isToolboxApp(slug) || (WIDGET_SLUGS as readonly string[]).includes(slug);
}

/**
 * What the hub itself shows. The catalog keeps every app — the detail pages,
 * the routes and the plugin cards all read from it — but an app that has moved
 * into Jarvis stops being a tile here, so the hub is the things that have not
 * moved rather than a second copy of the list.
 */
export function hubProjects(): CatalogProject[] {
  return PROJECTS.filter((p) => !inJarvis(p.slug) && !isMerged(p.slug));
}
