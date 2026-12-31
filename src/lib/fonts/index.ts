// ---------------------------------------------------------------------------
// Every webface this site uses, read off disk.
//
// These were `next/font/google` calls spread across eleven files. Google was
// then fetched *during every build*, which made the build fail about half the
// time with an error that never mentioned fonts:
//
//     An error occurred in `next/font`.
//     TypeError: Cannot read properties of null (reading '1')
//
// It named whichever app page happened to ask for a font first, so it read like
// a code error in a random app. Measured 2026-11-07: three failures and three
// passes on identical commits, in a pristine clone as readily as in a working
// checkout. A repo that builds half the time is a repo nobody else can build.
//
// So the files live in `public/fonts/` and `next/font/local` reads them. The build
// is offline and deterministic, and the pages look the same: same families,
// same weights, same `latin` subset, same CSS variable names.
//
// `public/fonts/` is where this repo already kept its first two self-hosted faces
// (commit "Jarvis: self-host the two build-time fonts"), so every face lives there
// now rather than in a second folder of its own.
//
// Adding a face: add it to `scripts/fetch-fonts.mjs`, run it, commit the woff2,
// then declare it here. Never fetch a font at build time again.
//
// One declaration per (face, CSS variable) pair, because several pages dress
// the same family in a different variable name. Webpack emits each woff2 once
// however many declarations point at it.
// ---------------------------------------------------------------------------

import localFont from "next/font/local";

// `next/font` reads these option objects statically at build time, so every
// value here must be a literal — a shared `const` for the fallback stack fails
// the build with "Font loader values must be explicitly written literals".
// That is why the same three stacks are spelled out over and over below.

// --- App Builder (/apps/app-builder) ---------------------------------------

export const appBuilderDisplay = localFont({
  src: "../../../public/fonts/syne-variable.woff2",
  weight: "400 800",
  display: "swap",
  variable: "--font-syne",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const appBuilderMono = localFont({
  src: "../../../public/fonts/jetbrains-mono-variable.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-jbm",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});

// --- The Jarvis app pages: Contradicting, Find My Life, iPhone Notes, -------
//     Text Inbox, YouTube videos. One pair, shared by all five.

export const njDisplay = localFont({
  src: "../../../public/fonts/oxanium-variable.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-nj-display",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const njChat = localFont({
  src: "../../../public/fonts/schibsted-grotesk-variable.woff2",
  weight: "400 900",
  display: "swap",
  variable: "--font-nj-chat",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const njMono = localFont({
  src: "../../../public/fonts/jetbrains-mono-variable.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-nj-mono",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});

// --- Item Storm Arena (/apps/item-storm-arena) -----------------------------

export const isaDisplay = localFont({
  src: "../../../public/fonts/space-grotesk-variable.woff2",
  weight: "300 700",
  display: "swap",
  variable: "--font-isa-display",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const isaBody = localFont({
  src: "../../../public/fonts/inter-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-isa-body",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

// --- God's Eye View --------------------------------------------------------
// Used through `.className`, not a CSS variable. Chakra Petch has no variable
// version upstream, so its three weights are three files.

export const godsEyeDisplay = localFont({
  src: [
    { path: "../../../public/fonts/chakra-petch-500.woff2", weight: "500", style: "normal" },
    { path: "../../../public/fonts/chakra-petch-600.woff2", weight: "600", style: "normal" },
    { path: "../../../public/fonts/chakra-petch-700.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const godsEyeMono = localFont({
  src: "../../../public/fonts/jetbrains-mono-variable.woff2",
  weight: "100 800",
  display: "swap",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});

// --- God's Army (/apps/gods-army) ------------------------------------------
// Angular and technical for the HUD, a heavy face for the callouts, a mono for
// every number on screen.

export const gaDisplay = localFont({
  src: [
    { path: "../../../public/fonts/chakra-petch-500.woff2", weight: "500", style: "normal" },
    { path: "../../../public/fonts/chakra-petch-600.woff2", weight: "600", style: "normal" },
    { path: "../../../public/fonts/chakra-petch-700.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  variable: "--font-ga-display",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const gaHeavy = localFont({
  src: "../../../public/fonts/archivo-black-400.woff2",
  weight: "400",
  display: "swap",
  variable: "--font-ga-heavy",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const gaMono = localFont({
  src: "../../../public/fonts/geist-mono-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-ga-mono",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});

// --- APEX/01 Kart Teardown -------------------------------------------------
// Used through `.style.fontFamily`, piped into CSS custom properties.

export const kartDisplay = localFont({
  src: "../../../public/fonts/space-grotesk-variable.woff2",
  weight: "300 700",
  display: "swap",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const kartMono = localFont({
  src: "../../../public/fonts/jetbrains-mono-variable.woff2",
  weight: "100 800",
  display: "swap",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});

// --- Studio premium flows (Custom Video Swap, Workflow Maker) --------------

export const vsSans = localFont({
  src: "../../../public/fonts/geist-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-vs",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const vsMono = localFont({
  src: "../../../public/fonts/geist-mono-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-vs-mono",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});

// --- Video Director Chat (/apps/video-director) -----------------------------
// OpenArt Director's face: Bricolage Grotesque, display and UI.

export const vdSans = localFont({
  src: "../../../public/fonts/bricolage-grotesque-variable.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-vd",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

// --- BuildFlip 2 (/apps/buildflip-2) ---------------------------------------
// The stand-alone site asked `next/font/google` for Inter Tight + JetBrains
// Mono. Inter Tight is not one of the faces committed to public/fonts, and
// fetching a font at build time is the thing this module exists to stop, so
// the sans is the Inter already here — same family, drawn a touch wider. The
// app's own tracking (-0.028em on headings) carries the tight look.

export const bfSans = localFont({
  src: "../../../public/fonts/inter-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-bf-sans",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const bfMono = localFont({
  src: "../../../public/fonts/jetbrains-mono-variable.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-bf-mono",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});

// --- Website Redesigner ----------------------------------------------------
// Six faces, so a skin can change its voice and not just its colours.

export const rdxDisplay = localFont({
  src: "../../../public/fonts/archivo-black-400.woff2",
  weight: "400",
  display: "swap",
  variable: "--font-rdx-display",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const rdxBody = localFont({
  src: "../../../public/fonts/space-grotesk-variable.woff2",
  weight: "300 700",
  display: "swap",
  variable: "--font-rdx-body",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const rdxMono = localFont({
  src: "../../../public/fonts/jetbrains-mono-variable.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-rdx-mono",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});

export const rdxSerif = localFont({
  src: "../../../public/fonts/instrument-serif-400.woff2",
  weight: "400",
  display: "swap",
  variable: "--font-rdx-serif",
  fallback: ["Georgia", "Cambria", "Times New Roman", "serif"],
});

export const rdxSans = localFont({
  src: "../../../public/fonts/inter-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-rdx-sans",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const rdxSyne = localFont({
  src: "../../../public/fonts/syne-variable.woff2",
  weight: "400 800",
  display: "swap",
  variable: "--font-rdx-syne",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

// DTF Studio: Geist for the interface, Geist Mono for every measurement (cm,
// DPI, prices — the "instrument" voice), Instrument Serif for garment names.
export const dtfSans = localFont({
  src: "../../../public/fonts/geist-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-dtf-sans",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const dtfMono = localFont({
  src: "../../../public/fonts/geist-mono-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-dtf-mono",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});

export const dtfSerif = localFont({
  src: "../../../public/fonts/instrument-serif-400.woff2",
  weight: "400",
  display: "swap",
  variable: "--font-dtf-serif",
  fallback: ["Georgia", "Cambria", "Times New Roman", "serif"],
});

// Image Studio › Inspire: Syne for display (wide, futuristic), Geist for the
// interface, Geist Mono for prompt chips — the "specimen label" voice.
export const inspireDisplay = localFont({
  src: "../../../public/fonts/syne-variable.woff2",
  weight: "400 800",
  display: "swap",
  variable: "--font-insp-display",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const inspireSans = localFont({
  src: "../../../public/fonts/geist-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-insp-sans",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const inspireMono = localFont({
  src: "../../../public/fonts/geist-mono-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-insp-mono",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});

// H3 Prompt Lab (/apps/h3-experiments): the grading-suite look — Instrument
// Serif for titles and version numbers, Geist for UI, Geist Mono for
// timecodes, scores and knob values. Same files as above, the lab's own
// CSS variables.
export const h3Serif = localFont({
  src: "../../../public/fonts/instrument-serif-400.woff2",
  weight: "400",
  display: "swap",
  variable: "--font-h3-serif",
  fallback: ["Georgia", "Cambria", "Times New Roman", "serif"],
});

export const h3Sans = localFont({
  src: "../../../public/fonts/geist-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-h3-sans",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const h3Mono = localFont({
  src: "../../../public/fonts/geist-mono-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-h3-mono",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});

// Cook Connect's Cookbook side (/apps/cook-connect): the editorial food-magazine
// look picked 2026-12-02 — DM Serif Display (with its true italic) for
// headlines, DM Sans for everything you read and tap.
export const ccSerif = localFont({
  src: [
    { path: "../../../public/fonts/dm-serif-display-400.woff2", weight: "400", style: "normal" },
    { path: "../../../public/fonts/dm-serif-display-italic-400.woff2", weight: "400", style: "italic" },
  ],
  display: "swap",
  variable: "--font-cc-serif",
  fallback: ["Georgia", "Cambria", "Times New Roman", "serif"],
});

export const ccSans = localFont({
  src: "../../../public/fonts/dm-sans-variable.woff2",
  weight: "300 700",
  display: "swap",
  variable: "--font-cc-sans",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

// --- 3D Assets (/apps/3d-assets) --------------------------------------------
// The drafting table: Bricolage Grotesque condensed for the cut-vinyl display and
// every label, JetBrains Mono for every dimension. Both already in public/fonts.

export const tdaDisplay = localFont({
  src: "../../../public/fonts/bricolage-grotesque-variable.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-tda",
  fallback: ["Arial Narrow", "system-ui", "sans-serif"],
});

export const tdaMono = localFont({
  src: "../../../public/fonts/jetbrains-mono-variable.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-tda-mono",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
});

// --- Deal Scout (Money Agent Studio › Property / Deals) ----------------------
//     The Tower look: Inter Tight for reading and figures, Michroma for the
//     small wide readouts. Picked by the owner on 2026-12-27.

export const dealScoutSans = localFont({
  src: "../../../public/fonts/inter-tight-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-ds-sans",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const dealScoutWide = localFont({
  src: "../../../public/fonts/michroma-400.woff2",
  weight: "400",
  display: "swap",
  variable: "--font-ds-wide",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

// --- Wholesale Vendor Sourcing (/apps/vendor-sourcing) ----------------------
// The owner picked the Polished direction on 2026-12-27: a buyer's index on
// bleached linen. Instrument Serif carries every vendor name and every big
// figure; Inter carries the data columns, where `font-variant-numeric:
// tabular-nums lining-nums` is what makes a column of prices line up. The two
// never swap jobs. Both faces are already in public/fonts.

export const vsDisplay = localFont({
  src: "../../../public/fonts/instrument-serif-400.woff2",
  weight: "400",
  display: "swap",
  variable: "--font-vs-display",
  fallback: ["Georgia", "Times New Roman", "serif"],
});

export const vsText = localFont({
  src: "../../../public/fonts/inter-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-vs-text",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Helvetica Neue", "Arial", "sans-serif"],
});

// --- Images & Videos (/apps/images-videos) ----------------------------------
// The owner picked "The Kitchen Table" on 2026-12-30. Chango is for names and
// headlines only; Figtree does everything else.

export const ivDisplay = localFont({
  src: "../../../public/fonts/chango-400.woff2",
  weight: "400",
  display: "swap",
  variable: "--font-iv-display",
  fallback: ["Cooper Black", "Georgia", "serif"],
});

export const ivText = localFont({
  src: "../../../public/fonts/figtree-variable.woff2",
  weight: "300 900",
  display: "swap",
  variable: "--font-iv-text",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Helvetica Neue", "Arial", "sans-serif"],
});

// --- The public front page (bighomieai.com) --------------------------------
// Space Grotesk sets the claim and the category chapters — a display face with
// enough width at 76px to carry "One chat. Fifty apps I built myself." without
// looking like a default. Inter Tight is the reading face. JetBrains Mono is
// reserved for the things that are counts and keys rather than prose: the live
// app count beside the claim, the line naming the app that lit up, the footer's
// app list, the / hint. All three are already in public/fonts.

export const fpDisplay = localFont({
  src: "../../../public/fonts/space-grotesk-variable.woff2",
  weight: "300 700",
  display: "swap",
  variable: "--font-fp-display",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Helvetica Neue", "Arial", "sans-serif"],
});

export const fpText = localFont({
  src: "../../../public/fonts/inter-tight-variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-fp-text",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Helvetica Neue", "Arial", "sans-serif"],
});

export const fpMono = localFont({
  src: "../../../public/fonts/jetbrains-mono-variable.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-fp-mono",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
});

// --- Legacy Line, the business phone platform (/apps/business-phone) ---------

export const businessPhoneFont = localFont({
  src: "../../../public/fonts/host-grotesk-variable.woff2",
  weight: "300 800",
  display: "swap",
  variable: "--font-host",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});
