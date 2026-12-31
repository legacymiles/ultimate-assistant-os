// ---------------------------------------------------------------------------
// Design Intelligence — the words every website build receives.
//
// One block, three modes, used by every builder in the hub:
//   build    — App Builder making something new
//   review   — Client Review edits: keep the site's look, raise nothing generic
//   redesign — Redesigner / App Builder redesign: audit the old site, then beat it
//
// What this block is NOT: a design. It never names a palette, a typeface or a
// layout. Those belong to the design skill the pipeline already names (the
// Redesigner V2 brief explains why — a token sheet written in between keeps the
// colours and throws the skill's opinions away). This is the PROCESS around the
// skill: understand, research, choose, find real components, give the page one
// standout, then prove it with a check the builder did not write.
//
// Pure: a string in, a string out, tested beside it.
// ---------------------------------------------------------------------------

import { REGISTRIES } from "./sources";

export type DesignMode = "build" | "review" | "redesign";

export interface DesignBriefOptions {
  mode: DesignMode;
  /** The design skill that owns every visual decision (from the pipeline or the picked look). */
  skill?: string;
  /** "website" for pages people visit, "app" for a product people use. Changes the standout advice. */
  surface?: "website" | "app";
  /** The live site being redesigned or edited — the design check's "before". */
  beforeUrl?: string;
  /** Routes that must carry a standout. Defaults to the home page. */
  importantPaths?: string[];
  /**
   * False inside a hub worktree, where node_modules is shared and installing is
   * forbidden: components are ported from their registry source instead.
   */
  canInstall?: boolean;
  /** How to get the site running for the check, when it is not obvious. */
  runHint?: string;
  /**
   * The named skill is the ONLY design voice (a Redesigner bake-off lane): the
   * block then names no other skill — no closing pass, no motion skill — so
   * the difference between lanes stays the skill and nothing else.
   */
  soleSkill?: boolean;
}

/** Packages the hub already has, so a ported component can use them without an install. */
export const HUB_PACKAGES = ["motion", "gsap", "lucide-react", "tailwind-merge", "three", "@react-three/fiber", "@react-three/drei"];

/** How a build runs the check, from any shell. The bridge sets JARVIS_DESIGN_CHECK on every thread. */
export const CHECK_COMMAND = 'node "$JARVIS_DESIGN_CHECK" <url>';
export const CHECK_COMMAND_PS = "node $env:JARVIS_DESIGN_CHECK <url>";

/** The tells that read as "basic", banned in every mode. */
export const BANNED = [
  "placeholder copy of any kind (lorem ipsum, \"Feature 1\", \"Your Company\", \"John Doe\", 555 numbers, \"coming soon\") and stand-in image services",
  "a centred hero that is one big heading, one sentence and two buttons",
  "the same grid of rounded, shadowed cards section after section",
  "default type at one weight (Inter/system on white) with Tailwind's stock blue button",
  // Glass is the house material (see HOUSE_LOOK) and a direction is still owed: the
  // two are not in conflict, and reading this line as "no glass" was the risk, so it
  // says which half is banned. Glass with no written direction fails both gates.
  "a purple-to-pink gradient; or glass, blur and a gradient standing IN PLACE OF a direction — the house material is glass, and it is never the direction: you still owe the direction in 4–6 lines, and a glass page with none of it fails here and at the design check",
  "motion on everything, or no motion at all; emoji doing an icon's job",
  "shadcn/Magic UI/Aceternity components left in their demo styling — an installed component is a starting point, never the finish",
  "anything small or hidden: an unlabelled icon, a feature inside a three-dot menu, a hover-only control, a 12px label, a 32px tap target (see the house standard below — each is a design-check fail, not a nicety)",
];

/**
 * The house standard — the owner's look floor, locked 2026-12-07, not the lead
 * skill's to override.
 *
 * It exists because "make it better", "that looks basic" and "redesign this website"
 * kept coming back. Every line is a pass/fail the design check measures, so none of
 * it is advice: `node "$JARVIS_DESIGN_CHECK" <url> --mode build` fails a build that
 * misses one. The lead skill still owns the direction, the palette and the motion
 * personality; a named skill (hallmark, awwwards, taste-skill, brutalist-skill…)
 * replaces the lead and may replace the glass material — it never replaces the scale
 * floor or the Obvious Features Law.
 */
export const HOUSE_SCALE = [
  "Large — the scale floor, never overridable, and measured:",
  "- Hero h1 clamp(3.25rem, 7vw, 7rem), weight 300–400, tracking -0.03em. Section h2 clamp(2rem, 4vw, 3.5rem). Body 17–19px at line-height 1.6.",
  "- Smallest text anywhere: 15px. Not captions, not table cells, not labels. FAIL below it.",
  "- Primary button ≥56px tall desktop / 52px phone, ≥180px wide, 17px label. Any tappable thing ≥44×44px with ≥8px to its neighbour. FAIL below either.",
  "- Section rhythm 128–200px desktop / 88–112px phone; ≥40% of a section is empty space; at most 6 things competing in one viewport.",
  "- Dense beats sparse INSIDE a data table or a record list — that is the owner's taste. Dense never means small: a dense table still has 15px type and 44px rows.",
  "Minimal: ONE accent hue, under 8% of the pixels, on the primary action and live state only. Three type sizes per screen, one family plus one mono. Nothing that carries neither information nor state.",
].join("\n");

/**
 * The house material: glass, and the futurism that is earned by motion.
 *
 * This half IS replaceable — by a skill the owner names, which takes over the
 * direction, the palette and the material. The scale floor above and the law below
 * are not replaceable by anything, which is why they are a separate block: a
 * Redesigner bake-off lane gets the floor and the law and chooses its own material,
 * so the only difference between lanes stays the skill.
 */
export const HOUSE_MATERIAL = [
  "Glass is the house MATERIAL (not the direction): a dark field around #06080c, panels on rgba(255,255,255,.045) with a 1px rgba(255,255,255,.10) top edge, backdrop-filter blur(24px) saturate(140%), radius 20px panels / 14px controls / 999px pills, text at .94 and .64 opacity (never below .58 on glass), 2–3% grain over the field. Copy these into the project's own token file under its own names.",
  "- Glass needs something behind it — one slow light, a mesh, real imagery, depth. A glass panel over a flat fill is the grey-plastic look and is a FAIL. Never stack more than two glass layers.",
  "- A skill the owner NAMES may replace this material and the palette with its own. It may never replace the scale floor above or the Obvious Features Law below.",
  "Futuristic is how it MOVES, never sci-fi clip art: springs not eases (180–260ms for state, 500–800ms for entrances, staggered 40–60ms), numbers that roll, headlines arriving per word, surfaces answering the pointer, focus as a light. Banned on sight: HUD brackets and corner ticks, scanlines, wireframe globes, the purple-to-pink gradient, cyber display fonts, glow on everything, a decorative terminal typing effect.",
].join("\n");

/** The whole house look: the floor that cannot move, then the material that a named skill may. */
export const HOUSE_LOOK = `${HOUSE_SCALE}\n${HOUSE_MATERIAL}`;

/**
 * The Obvious Features Law — the owner's words: "features should ALWAYS be easy for
 * users to understand" and "I hate that a lot of features are small and hidden and I
 * have to find them."
 *
 * The two markers are what make it checkable from outside the build: `data-rail` on
 * the page's Feature Rail and `data-primary` on its one primary action. The design
 * check fails any page of a build or a redesign that is missing either.
 */
export const FEATURES_LAW = [
  "The Obvious Features Law — the law broken most often, so it is the one checked hardest. Every line is a FAIL, not a nicety:",
  "1. A feature reachable only by hovering, by an unlabelled icon, inside a three-dot menu, or by a keyboard shortcut is NOT SHIPPED.",
  "2. Every page opens with a Feature Rail: a visible row (desktop) or stack (phone) of what this page can do — each item an icon PLUS a word label PLUS one short line saying what it does. Mark its root data-rail=\"<page>\". It is not the nav; it is the page introducing itself. Legal, privacy, terms and error pages are the only exemptions, and the check names the ones it let through.",
  "3. Icon-only controls are banned, with exactly three exceptions — close (×), back, and the ⌘K palette trigger — each with a visible tooltip AND an aria-label. Every other control carries a word a visitor can read; sr-only text is not a label, because the person looking at the screen cannot read it.",
  "4. Two clicks maximum from the page the user lands on to anything the app can do. A third click means it is hidden: restructure.",
  "5. Exactly ONE primary action per screen, marked data-primary, filled in the accent, ≥56px tall. Two primaries means neither is; none means nothing tells the visitor what to do first.",
  "6. Empty states teach: each names its feature, says in one line what it does, and carries the button that starts it. \"No items yet\" alone is a fail.",
  "7. Consequences in plain words on or beside any delete, send, publish or money button, before it is pressed.",
  "8. Every feature in the spec is visible in a screenshot. If you cannot point at it in the 390px and the 1440px capture, the user cannot find it either.",
].join("\n");

/** Four ways a site can look, picked by what it is for (owner, 2026-12-30). */
export const LEVELS =
  "Pick the level that fits: professional SaaS (software and tools: the product is the hero, calm, one accent), luxury editorial (premium brands, portfolios: photography, few words), futuristic cinematic (AI, tech, creators: light, depth, video or 3D) or experimental (sites that must stand out). Never turn a tool people work in into a toy or a prop (paper, wallets, islands): it reads as childish.";

const registryList = Object.keys(REGISTRIES).join(", ");

function standoutRule(surface: "website" | "app", paths: string[]): string {
  const what =
    surface === "app"
      ? "one moment of delight that serves the work — a command palette that feels instant, a live number that rolls, a drag that has weight, an empty state with personality"
      : "one memorable visual or interactive feature — the hero's mechanic, a scroll moment, a reveal, a piece of data made physical";
  return [
    `One-Standout Rule: EVERY page gets ${what}. One per page, executed perfectly, that fits the direction — not several competing gimmicks, and never effects added only to look modern. Start with ${paths.join(", ")}, then give every other screen its own.`,
    `This is every page, not just the home page (owner's rule, 2026-12-02): a site whose first screen was good and whose other fifteen were forgettable is exactly what this rule exists to stop. Legal and error pages are the only exemption, and the check names the ones it let through.`,
    `Mark the standout's root element with data-standout="<what it is in a few words>". The design check fails ANY page of a build or redesign without one. It must keep working (or degrade to a still, legible version) under prefers-reduced-motion and on a phone.`,
  ].join("\n");
}

/** How a build proves a component is really there. The design check reads the attribute. */
const MARK_COMPONENT =
  '- Mark each one\'s root element data-component="@react-bits/<Name>-TS-TW" (or @magicui/<item>, @aceternity/<item>, 21st.dev/<author>/<slug>, rareui/<name>). The design check looks the name up in the registry and fails a build or redesign whose important pages show none. Primitives (toasts, drawers, plain buttons) do not count, and never mark something you wrote yourself.';

function componentsSection(canInstall = true, soleSkill = false): string {
  const motion = soleSkill
    ? "- Motion: every animation must earn its place — check easing, duration and interruption on each one before you finish."
    : "- Motion craft: Emil Kowalski's skills (`emil-design-eng`, `review-animations`) — run `review-animations` on anything that moves.";
  if (!canInstall) {
    return [
      "Find real components before writing your own — but this folder may not install anything:",
      `- Search the registries (shadcn MCP, Magic UI MCP, or browse reactbits.dev, magicui.design, ui.aceternity.com, 21st.dev). Read the item's registry JSON (e.g. ${Object.values(REGISTRIES)[0].replace("{name}", "<item>")}) and port its source into this app's own folder, using only packages already installed here: ${HUB_PACKAGES.join(", ")}. If a component needs anything else, rebuild its effect with those, or choose another.`,
      MARK_COMPONENT,
      motion,
      "- Restyle every ported component to the direction; never leave its demo styling. Note each one in your report: component → source → licence (Aceternity: fine here, never redistributed as a template; Magic UI Pro and 21st.dev items need their own licence).",
    ].join("\n");
  }
  return [
    "Find real components before writing your own:",
    `- One install path: the shadcn CLI (v4). \`npx shadcn@latest init\`, then add the registries ${registryList} to components.json (\`registries\`: ${Object.entries(REGISTRIES)
      .map(([k, v]) => `"${k}": "${v}"`)
      .join(", ")}). Search with the shadcn MCP (\`npx shadcn@latest mcp\`) or the Magic UI MCP when connected; install with \`npx shadcn@latest add @magicui/<item>\` / \`@aceternity/<item>\`, or a 21st.dev component with \`npx shadcn@latest add "https://21st.dev/r/<author>/<slug>"\`.`,
    "- Primitives, never hand-rolled: Base UI or Radix (through shadcn), Sonner for toasts, `command` (cmdk) for a ⌘K palette, `drawer` (Vaul — unmaintained but stable) for phone sheets, `@number-flow/react` for any number that changes.",
    MARK_COMPONENT,
    motion,
    "- Then restyle every installed component to the direction, from the design skill's tokens. Pick components because the direction needs them; never build the page around a component because it exists.",
    "- Licences: Aceternity is free for client sites but never redistributable as a template; Magic UI Pro and 21st.dev items need their own licences; Unicorn Studio scenes only with a real Unicorn Studio account (its SDK keeps the watermark). Add a short Components table to the README and your report: component → source → licence.",
  ].join("\n");
}

function researchSection(mode: DesignMode): string {
  return [
    `Research before choosing${mode === "review" ? " (only when an edit adds something new to the site)" : ""}:`,
    "- Look at 3–5 real, current references for THIS category and audience: Awwwards collections, recent.design (formerly Godly), the Aura gallery, and the named quality bar. For real app screens Mobbin and Refero; for one part, unsection.com and footer.design; for components, also cult-ui.com and uiverse.io. Browse them; never scrape them and never copy a page — write down the one principle each teaches (how the hero works, how the type is set, the interaction people remember).",
    "- None of those three has an API or MCP. Do not claim to have used them programmatically.",
  ].join("\n");
}

function checkSection(mode: DesignMode, paths: string[], beforeUrl?: string, runHint?: string): string {
  const flags = `--mode ${mode} --important ${paths.join(",")}`;
  const everyPage = mode === "build" || mode === "redesign";
  return [
    "Prove it — the design check, which you did not write and cannot soften:",
    runHint ? `- ${runHint}` : "",
    `- Run \`${CHECK_COMMAND} ${flags}\` (PowerShell: \`${CHECK_COMMAND_PS} ${flags}\`) against the running site. It loads each page at 390 px and 1440 px in a real browser, saves screenshots, and fails on placeholder copy, sideways scroll, console errors, broken images, unreadable contrast, the default-AI-site look, a page of look-alike card grids, and a page with no standout${mode === "review" ? "" : ", and any page with no real sourced component"}.`,
    everyPage
      ? "- It also measures the house standard and FAILS on each: a control with no readable word on it (only close, back and ⌘K are exempt, with an aria-label), any text under 15px, any tappable thing under 44×44px or closer than 8px to its neighbour, a page with no `data-rail`, and a page whose `data-primary` count is not exactly 1. Its second line is the Feature Legibility count (`Feature legibility: PASS · 0 unlabelled icons · 0 text<15px · 0 small targets · 0 tight gaps · rails n/n · primaries n/n`) and the per-page numbers are in report.json under `featureLegibility`. Put that line in your report beside the first."
      : "- It counts the same house-standard numbers for this site (unlabelled controls, text under 15px, small targets and tight gaps) on its second line and gates on none of them here — but anything YOU add must still obey them.",
    everyPage
      ? `- It holds EVERY page it opens to the standout and component rules, not only the ones named in --important, and it looks at up to 14 pages, following links only inside the section it started in (aimed at /apps/foo it grades that app, never the rest of the hub). If a screen of yours is only reachable by a click rather than a link (one route, a ?v= switch, a tab), pass it with --paths or give it an address, or it is never graded.`
      : "",
    mode === "redesign" && beforeUrl
      ? `- Run it FIRST on the current site (${beforeUrl}) and keep that report as the baseline: it names what reads as generic today. The redesign must have zero fails and a higher score than the baseline.`
      : mode === "review" && beforeUrl
      ? `- Run it on the current version (${beforeUrl}) before you change anything, and again on your branch. Your edits may not add a single new fail.`
      : "",
    "- Open the screenshots and actually look at them. Fix every fail, then every warning you agree with, and run it again. Two rounds; if it still fails, say exactly what and why in your report.",
    "- Put the check's first line (PASS/FAIL · score) in your final report.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** The `<design_intelligence>` block for a build brief. */
export function designIntelligenceBlock(o: DesignBriefOptions): string {
  const surface = o.surface ?? "website";
  const paths = o.importantPaths?.length ? o.importantPaths : ["/"];
  const skill = o.skill ?? "the design skill in the pipeline";

  if (o.mode === "review") {
    return [
      "<design_intelligence>",
      "These are edits to a site a client already has. Its design is the brief: match its type, colour, spacing, radius and voice so every change looks native. No redesign, and no unrequested change.",
      "But never lower the bar: an edit that adds a section, a form or a component builds it in the site's own language with a real component (below), with real content — not a generic block dropped in.",
      // The house look is not imposed on a site that already has one — that would be
      // the redesign nobody asked for. The Obvious Features Law still governs what
      // you ADD, because a new feature nobody can find is not a finished edit.
      `Anything you ADD obeys the Obvious Features Law, in the site's own language — a word label on every new control, nothing new behind a hover or a three-dot menu, 15px type and 44px targets on what you add:\n${FEATURES_LAW}`,
      componentsSection(o.canInstall ?? true, o.soleSkill ?? false),
      researchSection("review"),
      `Banned in anything you add:\n${BANNED.map((b) => `- ${b}`).join("\n")}`,
      checkSection("review", paths, o.beforeUrl, o.runHint),
      "</design_intelligence>",
    ].join("\n\n");
  }

  const steps = [
    `1. Understand — what this is FOR, in the request's own words; who it is for; what it must make them feel. Name the well-known product it could be mistaken for and how it differs, then list what people expect of this kind of site and where each lives (a social app: feed, explore, an editable profile, activity, one Create button with AI inside). Write it before any code. ${LEVELS}${o.mode === "redesign" ? " For a redesign, also list what the current site does (the functionality inventory) and what reads as generic on it today." : ""}`,
    "2. Research — see below. Look at real sites of this kind before the first idea, not memory.",
    `3. Choose a direction — run ${skill} and commit to ONE distinctive direction it proposes for this project (type pairing, colour world within the house tokens, layout logic, motion personality). Say it in 4–6 lines. It must be specific to this project: if it would suit any other site, it is not a direction. The house standard below is the floor it works on, not a substitute for it.`,
    "4. Find and implement real components and effects — see below.",
    "5. Build it cohesive — one system of tokens, every screen and state (hover, focus, loading, empty, error) in the same language, real content throughout, motion that means something (GSAP for scroll scenes, Motion for React, Three.js for 3D, Spline or Rive only with a real scene file). Real pictures and video in every slot, never a blank coloured box: a slot with no art yet shows a finished still.",
    `6. Preview, inspect, test and refine — the design check below${o.soleSkill ? "" : ", then impeccable's closing pass"}.`,
  ];

  return [
    "<design_intelligence>",
    o.mode === "redesign"
      ? "This is a redesign. Every function the site has today must still work afterwards; only the design changes. The six steps below are mandatory, in order, before and during the build."
      : "Before and during the build, these six steps are mandatory, in order. You choose the design yourself — the owner should never have to supply ideas or ask for it to be better.",
    steps.join("\n"),
    // A bake-off lane gets the floor and the law and nothing else: its own skill owns
    // the material, or every lane would arrive wearing the same glass.
    `The house standard — the owner's floor, locked 2026-12-07, and not ${skill}'s to lower. Every line is a pass/fail the design check measures; the accent hue, the type pairing and the motion personality are still the design skill's to choose:\n${o.soleSkill ? HOUSE_SCALE : HOUSE_LOOK}`,
    FEATURES_LAW,
    researchSection(o.mode),
    componentsSection(o.canInstall ?? true, o.soleSkill ?? false),
    standoutRule(surface, paths),
    `Banned — each reads as basic, generic AI output:\n${BANNED.map((b) => `- ${b}`).join("\n")}`,
    checkSection(o.mode, paths, o.beforeUrl, o.runHint),
    "</design_intelligence>",
  ].join("\n\n");
}

/** One line for briefs that have no room (In Queue's 4000 characters). */
export function designIntelligenceLine(mode: DesignMode): string {
  return mode === "review"
    ? "Design Intelligence (review): match the site's own design; anything added uses a real component (@react-bits/@magicui/@aceternity) in the site's language, with a word label on every control and 15px type; no placeholder or generic blocks; run the design check before and after — no new fails."
    : `Design Intelligence (${mode}) + house-standard: research real references, one direction, real components (shadcn + @react-bits/@magicui/@aceternity); EVERY page gets a data-standout, a data-component, a data-rail and exactly one data-primary; nothing under 15px or 44px, no icon-only controls; design check 0 fails.`;
}
