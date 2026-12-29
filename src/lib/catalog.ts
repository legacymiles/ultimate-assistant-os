// ---------------------------------------------------------------------------
// Single source of truth for the hub.
// Add a new project = add an object to PROJECTS. Everything else is derived.
// ---------------------------------------------------------------------------

export type Category =
  | "AI"
  | "Image"
  | "Video"
  | "Music"
  | "Automation"
  | "Websites"
  | "Apps"
  | "Utilities";

export const CATEGORIES: Category[] = [
  "AI",
  "Image",
  "Video",
  "Music",
  "Automation",
  "Websites",
  "Apps",
  "Utilities",
];

/** Visual style used for each animated icon. */
export type IconStyle = "aurora" | "orbit" | "rings" | "mesh" | "pulse" | "waves";

/**
 * What the carousel (hub v2) shows on a panel's face when it comes to rest.
 *
 *   "live"  — an iframe of the project's own route. The app really runs on the
 *             panel: a 3D scene keeps orbiting, a video wall keeps playing.
 *   "video" — a looping muted clip. Drop the file in `public/hub/` and point
 *             `src` at it, e.g. { kind: "video", src: "/hub/kart.mp4" }.
 *   "site"  — an iframe of an external URL (only works where the other site
 *             permits framing; many refuse, so this is opt-in per project).
 *
 * Only ONE of these is ever mounted at a time — the focused panel, once it has
 * settled. See the carousel for why that is both the performance rule and the
 * intended feel.
 */
export type Preview =
  | { kind: "live" }
  | { kind: "video"; src: string; poster?: string }
  | { kind: "site"; url: string };

export interface CatalogProject {
  slug: string;
  title: string;
  tag?: string;
  category: Category;
  overview: string;
  status: "live" | "coming-soon";
  /** Internal route, e.g. `/apps/projects-timeline`. */
  appUrl?: string;
  /** External URL — when set, the detail page embeds it in an iframe. */
  externalUrl?: string;
  iconStyle: IconStyle;
  /** Two hues 0-360 used by the animated icon. */
  hue: [number, number];
  /**
   * Overrides what the carousel puts on this panel. Left unset, a live app
   * gets a running preview of itself — see `previewFor`.
   */
  preview?: Preview;
  /** Turns the carousel preview off for this project, whatever the default. */
  noPreview?: boolean;
}

export const PROJECTS: CatalogProject[] = [
  {
    slug: "jarvis",
    title: "Jarvis",
    tag: "The assistant that can actually reach your computer",
    category: "AI",
    overview:
      "Your memory, folders, photos, lists, calendar and Record in one place. Every request, typed or spoken, becomes a block: exactly what " +
      "you said, a numbered ledger of every step it took, and what each step actually returned, rendered as " +
      "the thing it is — a table, a page, a screenshot, a command's real output. Nothing is flattened into " +
      "\"Done\" and nothing scrolls away; a block from an hour ago is still there and still re-runnable. " +
      "Voice is always on rather than a button you press: it waits for its name, hears the sentence after " +
      "it, and can be talked over mid-answer — with an echo test so it never replies to itself. " +
      "The part no web assistant has: a local agent on the PC, so it drives a real Chromium that keeps your " +
      "logins, runs shell commands, reads and writes files, lists and focuses windows, and sees the screen. " +
      "It reads freely and stops for a yes on the one class of step that cannot be undone. With the agent " +
      "off it still thinks, remembers and answers, and says plainly which capability is missing.",
    status: "live",
    appUrl: "/apps/jarvis",
    iconStyle: "pulse",
    hue: [225, 160],
  },
  {
    slug: "realtime-agent",
    title: "Realtime Agent",
    tag: "Every agent in one place, and not one of them can bill you",
    category: "AI",
    overview:
      "Three agents on one switchboard: the Three.js face that is always there, the photoreal LiveTalking face " +
      "running on this PC, and the API agent — Alex over Anam's API, sharper than either and up in seconds. Pick " +
      "one and talk to it; each card says what state it is actually in — a dot and a word, never a colour alone — " +
      "and what it needs before it can answer. " +
      "None of the three can spend money. The third one used to be a RunPod GPU rented by the hour, and the whole " +
      "screen was built around warning about it: a confirm gate quoting a rate, a running meter, a red Stop. It was " +
      "swapped for an API on a free plan that has no overage at all, so running the month's minutes out means it " +
      "stops rather than charges. What survives is the discipline, not the warnings: the session still ends when you " +
      "leave the page, when you switch agent and after a minute with nobody talking, and Anam caps it on its own " +
      "side as well, so a crashed tab cannot leave one open. The words are still the hub's own brain — the API " +
      "supplies a face and a voice, never the thinking.",
    status: "live",
    appUrl: "/apps/realtime-agent",
    iconStyle: "orbit",
    hue: [250, 35],
  },
  {
    slug: "std-safe",
    title: "Tap Safe",
    tag: "Provable results, honest about what they don't prove",
    category: "Apps",
    overview:
      "A tracker for the STD lab reports you already receive, and a way to show someone what you " +
      "were tested for, what came back, and how long ago the sample was taken. Upload the PDF from " +
      "STDcheck, Quest, Labcorp or MyChart and it is read server-side — lab, panel, collection date " +
      "and each of ten results — then handed to you on a review screen where nothing is saved until " +
      "you confirm every line. A phone photo goes to a vision model instead, and when there is no " +
      "key it says so and drops to manual entry rather than pretending. The word \"clean\" appears " +
      "nowhere in it. Status is derived per infection rather than per record, because someone may " +
      "have had HIV drawn two weeks ago and syphilis six months ago, and one overall date would hide " +
      "that; every row carries its own age, fresh under 30 days and stale past 90, and the ones " +
      "nobody tested for stay on screen in grey so a two-test panel can never look like a full " +
      "workup. Positives are first-class and carry treatment context — treated and cleared, " +
      "undetectable, on suppressive therapy — because an undetectable viral load is not " +
      "transmissible and flattening that into a red dot is both wrong and cruel. Sharing is a live " +
      "handshake: you read out a six-character code, they type it, you see a preview of exactly " +
      "what approving would show, and a yes opens it for 24 hours. Denials are silent, since a " +
      "refusal that announces itself is a disclosure of its own, and rotating your code cuts " +
      "everyone off at once. The report files are never shared — they carry a legal name and a date " +
      "of birth — and no result page is without the two things it cannot prove: that the document " +
      "is authentic, and that anything has happened since the sample was taken.",
    status: "live",
    appUrl: "/apps/std-safe",
    iconStyle: "rings",
    hue: [158, 199],
  },
  {
    slug: "friends-night-out",
    title: "Friends Night Out",
    tag: "Find the night nobody posted about",
    category: "Apps",
    overview:
      "An event finder built around the events you never hear about. Set a point on the map and a radius, " +
      "and it works two sides at once. One side is what's happening: concerts, festivals, church " +
      "gatherings, farmers markets and block parties, grouped into this weekend, this week, this month. " +
      "The other is what you can go do — the standing and seasonal stuff that has no date because it's " +
      "always there: ice rinks, climbing walls, stables, zip lines, kayak launches, drive-ins. Free, paid " +
      "and donation are colour-coded on every card, and \"price unknown\" stays its own honest grey rather " +
      "than being guessed at. The part that makes it worth having is the obscurity score: after results " +
      "from every source are merged, an event carried by one church bulletin's calendar outranks the " +
      "stadium tour that six sites already told you about, so hidden gems sort to the top instead of the " +
      "bottom. Sources are a ticket API, any RSS or iCal calendar you point it at, an AI sweep of your " +
      "area, and an inbox where a pasted Instagram link or a photographed flyer becomes a real event. " +
      "A date-night generator pairs an activity, an event and a food stop into a whole evening with a " +
      "price estimate. Local-first, and genuinely usable with no API keys at all.",
    status: "live",
    appUrl: "/apps/friends-night-out",
    iconStyle: "aurora",
    hue: [315, 190],
  },
  {
    slug: "viral-studio-content",
    title: "Viral Studio Content",
    tag: "Paste it, hover it, keep it",
    category: "Video",
    overview:
      "Four boards for the clips worth saving — Viral audio (sounds and songs), Fights, Dances and " +
      "Motion (surfing, hoops, rap performances and anything else that moves). They all work the same " +
      "way: paste a link from TikTok, Instagram, YouTube, X, Facebook or anywhere else and it lands in " +
      "the tab you're on, newest first, with the same video never added twice. Hover a tile and it " +
      "plays; one tap on the × deletes it, with Undo. Signed in, the video file itself is saved once " +
      "into your private storage so it plays instantly and survives the post being taken down; when a " +
      "network won't hand it over, the tile plays through that network's own player instead and says so. " +
      "Paste several links at once, press Ctrl+V anywhere, or drag a link onto the board. Replaced Dance Vault.",
    status: "live",
    appUrl: "/apps/viral-studio-content",
    iconStyle: "pulse",
    hue: [335, 190],
  },
  {
    slug: "ai-rankings",
    title: "AI Rankings",
    tag: "Public AI model leaderboard",
    category: "AI",
    overview:
      "A public leaderboard of AI models, one category at a time: LLMs, coding agents, text-to-speech, " +
      "realtime voice, speech-to-text, image, image editing, text-to-video, image-to-video, lipsync, " +
      "music, 3D, world models and the platforms that run them. Pick a category and you get two lists " +
      "side by side — Top ranked, with a score bar for each model, and Just dropped, newest release " +
      "first — plus one-tap filters for open source, runs locally, free to use and released in the last " +
      "7, 30 or 90 days. Every score can be traced: a public arena Elo or benchmark (Artificial " +
      "Analysis, LMArena, 3D Arena), measured from the category leader, averaged with the curator's own " +
      "1–10 rating, with the source and date on each model's sheet. Visitors browse; only the owner " +
      "edits. Staying current is the point, so a daily job reads Hugging Face's trending releases, drops " +
      "quantised copies and other people's fine-tunes, and files what is new in the owner's inbox to " +
      "approve in one click. Paste any link and the page fills itself in. Ships with 115 researched " +
      "models; category and filters live in the URL, so any view is a link you can share. " +
      "Alongside the curated board is Cost vs intelligence: every language model OpenRouter serves, " +
      "read live and stored nowhere, plotted by price per million tokens against the score you pick — " +
      "Artificial Analysis' intelligence, engineering and subject indices, or Design Arena Elo. Free " +
      "models are green and sit in a lane of their own at $0, open weights are drawn hollow, anything " +
      "listed in the last 30 days wears a ring, and a dashed line joins the models nothing beats on " +
      "both price and score. Click any dot for the date OpenRouter listed it, both raw prices, every " +
      "published benchmark and its arena placings. No API key, and nothing is ever plotted at a " +
      "guessed score: a model nobody has benchmarked is named under the graph, not placed on it. " +
      "And the ⚡ Performance lab (?view=perf) plots live LLMs by Artificial Analysis intelligence " +
      "against measured output speed and time-to-first-token, with OpenRouter prices re-read every " +
      "six hours so new models chart themselves.",
    status: "live",
    appUrl: "/apps/ai-rankings",
    iconStyle: "rings",
    hue: [275, 200],
  },
  {
    slug: "prompt-architect",
    title: "Prompt Architect",
    tag: "Idea → amazing prompt",
    category: "AI",
    overview:
      "Turn a vague, half-formed idea into an amazing, build-ready prompt. Describe what you want and " +
      "Prompt Architect runs a short adaptive interview — a first round of sharp questions, then a second " +
      "round that closes the gaps your answers open and lands a real, named quality bar to beat. It shapes " +
      "everything into an editable overview (one-liner, purpose, design direction, core vs supporting " +
      "features) and routes the idea's vibe to the right design skills, then writes an optimized prompt for " +
      "an agent like Claude Code — with a Builder-vs-Critic gauntlet baked in and a one-click 'Copy for " +
      "Gauntlet' handoff. A portable toggle strips personal references for a shareable prompt. AI-powered " +
      "with a full offline fallback.",
    status: "live",
    appUrl: "/apps/prompt-architect",
    iconStyle: "mesh",
    hue: [258, 190],
  },
  {
    slug: "website-redesigner",
    title: "Website Redesigner",
    tag: "URL → redesign + build prompt",
    category: "Websites",
    overview:
      "Paste any URL and get a fresh redesign that keeps what the site does. Website Redesigner fetches " +
      "and analyzes the real page, captures a functionality inventory to preserve, then proposes three " +
      "distinct redesign directions — restrained, expressive and experimental — each driven by a design " +
      "skill and named a real site to beat. Pick one and it writes a complete, paste-ready, " +
      "functionality-preserving build prompt for Claude Code. Works on any external URL, or your own site " +
      "(so the rebuild edits real source and only restyles). AI-powered with a full offline fallback.",
    status: "live",
    appUrl: "/apps/website-redesigner",
    iconStyle: "rings",
    hue: [280, 200],
  },
  {
    slug: "cook-connect",
    title: "Cook Connect",
    tag: "Cook together, then play each other",
    category: "Apps",
    overview:
      "A cookbook and a card table in one social app. Publish a cookbook, save the " +
      "ones worth keeping, and search a directory of cooks by name, handle or city — then challenge any " +
      "of them to spades or chess without leaving the page. A profile shows someone's cookbooks and " +
      "their game record side by side, because here they are the same person. Two leaderboards keep " +
      "score: players ranked on win rate, with a minimum-games qualifier so a 3–0 newcomer cannot top a " +
      "40–25 season, and cookbooks ranked by how many people have saved them. Every table carries text " +
      "chat and in-app WebRTC video, and computer players fill any empty seat so a game never waits for " +
      "a fourth. Recipes are drafted by AI from one sentence and then fully editable. Runs on its own " +
      "Supabase schema, or entirely in the browser with no keys — where two tabs can genuinely play " +
      "each other.",
    status: "live",
    appUrl: "/apps/cook-connect",
    iconStyle: "orbit",
    hue: [24, 145],
  },
  {
    slug: "jarvis-audio-studio",
    title: "Jarvis Audio Studio",
    tag: "Find it, file it, make it",
    category: "Music",
    overview:
      "Three music studios behind one switcher, because they were always three halves of the same "
      + "job: get the recording, understand it, make the next one. FIND searches a song, names the "
      + "exact recording first — album, year, length and thirty seconds of the real audio — and only "
      + "then hunts a file for it, scoring every candidate against what you confirmed rather than the "
      + "words you typed, so you stop ending up with a cover, a sped-up edit or a lyric video with a "
      + "nine-second intro. Files come from the Internet Archive, the Creative Commons catalogues "
      + "Openverse indexes, and roughly twenty sites through yt-dlp, grouped by what the licence "
      + "actually lets you do with them. CLASSIFY is the private catalogue: paste a name or a link and "
      + "it measures tempo and key off the preview in your own browser, files the song on a 1–10 "
      + "energy ladder into a genre and a sub-genre, and describes it in whichever voice you asked "
      + "for — plain English, producer, music theory, DJ, dancer — including a style prompt of that "
      + "exact recording an AI song generator can follow. Upload your own audio and a listening model "
      + "hears it rather than guessing from the filename. CREATE is the production side: write the "
      + "brief, watch it become a style line and a lyric sheet, and render a real 48 kHz song on YuE2 "
      + "— which plans before it plays, so the melody and chords come back as a score you can edit and "
      + "re-render instead of rerolling the dice. A voice you save once is cloned, isolated from the "
      + "music it arrived in, and kept in a library that never has to process that artist again. "
      + "Switching studio never leaves the app or drops what you were holding, and every one of them "
      + "works with no keys set: the catalogue, the measuring, the writing and the score editing all "
      + "run locally, and only rendering asks for a GPU — which it says plainly when it is not there.",
    status: "live",
    appUrl: "/apps/jarvis-audio-studio",
    iconStyle: "waves",
    hue: [268, 199],
  },
  {
    slug: "seedance-studio",
    title: "Music Video Studio",
    tag: "Audio-driven video engine",
    category: "Video",
    overview:
      "An audio-driven video engine: drop a song and the film is cut TO it, not laid over it. " +
      "The track is decoded in the browser and never uploaded — tempo, bar lines, sections, energy " +
      "and the exact moments it drops are all measured locally and free. A listening model " +
      "transcribes the words with their times (or paste your own lyrics and have them timed), and " +
      "then Jarvis's Studio chat — the same @-mentioned workflows, the same people out of your " +
      "Photos library, the same camera deck, the same uploads — plans the film as a SCORE: a shot " +
      "sheet where every cut is pinned to a second of the track, snapped to a measured bar line, " +
      "and landing on the drops. Lip-sync ranges say which seconds are sung to camera, and on those " +
      "cuts the words outrank the prompt: the performer is on camera, mouthing those exact words, " +
      "and the visual idea becomes the world around them. The board is editable after the plan and " +
      "after the render — move a cut, split it, lock it, toggle whether it sings, rewrite the woven " +
      "prompt, or render one cut on its own before committing the queue — with a second board " +
      "showing just the cuts that sing. The film renders free on the owner's own GPU, every clip " +
      "trimmed back to its planned slot so the picture cannot drift, and the song laid over it at " +
      "full level as the master. The original three-lane cutting room is still there behind a " +
      "toggle. Video prompts run end to end under the " +
      "track — add them with a +, drag to reorder, drag an edge to trim, and open any one to write " +
      "its prompt, attach reference images and set the Studio camera deck: Film setup (genre, era, " +
      "tempo), Camera, Movement as ordered #tokens, Style, Color palette and Lighting, all layered " +
      "over a reel-wide direction every block inherits. The first image becomes that block's artwork, " +
      "so the lane reads as a storyboard before anything is rendered. The song lane draws the real " +
      "waveform, decoded in the browser. The lip-sync lane holds plain ranges — no prompts, just drag " +
      "and trim them onto the seconds you want sung; whichever video prompts they land on turn amber " +
      "and lip-sync to the audio, while the rest play under the music. Wired to Seedance 2 through " +
      "the Vercel AI Gateway (real video when AI_GATEWAY_API_KEY is set), with graded stand-ins so " +
      "the cutting room is fully usable offline.",
    status: "live",
    appUrl: "/apps/seedance-studio",
    iconStyle: "pulse",
    hue: [190, 300],
  },
  {
    slug: "client-review",
    title: "Client Review",
    tag: "Send clients their site, collect edits, ship v2",
    category: "AI",
    overview:
      "Send each website client a private link: their site fills the screen with a draggable Chat Intake on top, " +
      "where they type as many edit requests as they like, point at the exact spot they mean, and press Send to Jarvis. " +
      "The batch lands with you to approve, reword or reject; Improve with AI turns it into a build brief (Claude first, " +
      "an uncensored model when a site's content is off-limits for Claude). Approving opens the next version in the " +
      "Projects Timeline, and posting its URL notifies the client by push.",
    status: "live",
    appUrl: "/apps/client-review",
    iconStyle: "aurora",
    hue: [262, 196],
  },
  {
    slug: "projects-timeline",
    title: "Self-Improving Apps",
    tag: "Your apps, and what should happen to each one next",
    category: "AI",
    overview:
      "Every app you have built, on one board, with the next move for each already worked out. It reads what it " +
      "already has — each app's record, every change ever shipped, the crash log, your build queue and the 24/7 " +
      "queue — and turns that into improvements worth making: things you wrote down and never built, crashes " +
      "nobody fixed, tables with no security policy, routes with no test, records that no longer describe the " +
      "app, apps that went quiet with work still open. It costs nothing to look, so it looks again every minute. " +
      "Each one arrives as a card showing exactly what was noticed and how sure it is, and you accept or deny it: " +
      "accept files the whole brief into that app's build queue for Claude Code to pick up, deny means it is never " +
      "offered again. You can type ideas of your own, in your own words, and they become cards the same way — then " +
      "Jarvis says what the idea needs alongside it. The 24/7 Queue lives inside it, and the full shipped history " +
      "of every app is still here as its History section.",
    status: "live",
    appUrl: "/apps/projects-timeline",
    iconStyle: "aurora",
    hue: [248, 280],
  },
  {
    slug: "gods-eye-view",
    title: "God's Eye View",
    tag: "A spy-satellite view of the real, live planet",
    category: "Apps",
    overview:
      "A spy-satellite simulator in the browser, where the data turns out to be real. A CesiumJS globe " +
      "behind a keyhole scope and a tactical HUD: coordinates, altitude, estimated GSD and NIIRS, sun " +
      "elevation, a REC clock. Toggle live layers from public, keyless sources: every aircraft OpenSky can " +
      "see (adsb.lol around you when OpenSky is throttled), military traffic from adsb.lol, thousands of " +
      "satellites propagated in the browser with SGP4 from CelesTrak, the last day of USGS earthquakes, " +
      "~25,000 live public traffic cameras (click one to enlarge it, hop to the next, or let it auto-hop), " +
      "space missions from the Launch Library, datacenters, dams, and with free keys NASA FIRMS fires, AIS ships and " +
      "TomTom street traffic, plus the world's submarine cables. Ride any aircraft in COCKPIT first person. Aircraft glide " +
      "between updates by dead reckoning. Click anything to lock on: a detection box, a telemetry card, a " +
      "trail, and a camera that follows it, orbit ring included for satellites. Re-skin the whole planet " +
      "through the original's GLSL sensor looks: CRT, NVG, FLIR (Ironbow or white-hot), Anime, Noir and " +
      "Snow, on keys 1-7. Drive it by typing or holding Space to talk: \"fly to Tokyo\", \"thermal\", " +
      "\"turn on satellites\", \"track the ISS\", \"reset globe\". Views share as links. Esri imagery works " +
      "with no keys; paste a Cesium ion token or Google Maps key in POWER UP for photorealistic 3D cities. " +
      "A port of bilawalsidhu/gods-eye-view (MIT).",
    status: "live",
    appUrl: "/apps/gods-eye-view",
    iconStyle: "orbit",
    hue: [186, 32],
  },
  {
    slug: "kart-showcase",
    title: "APEX/01 Kart Teardown",
    tag: "Interactive 3D showcase",
    category: "Websites",
    overview:
      "A cinematic, interactive 3D racing-kart teardown. Orbit the machine on a lit stage, hover a " +
      "section to explode it into individually labelled parts with names and specs, and click any part " +
      "to isolate it — then scroll down to drop into a first-person, scroll-driven ride through a neon " +
      "tunnel with a live speed/gear HUD. Built with React Three Fiber, GSAP and Lenis; honours reduced " +
      "motion and degrades gracefully without WebGL.",
    status: "live",
    appUrl: "/apps/kart-showcase",
    iconStyle: "orbit",
    hue: [16, 194],
  },
  {
    slug: "fire-reveal",
    title: "EMBER Reveal",
    tag: "WebGL image reveal",
    category: "Image",
    overview:
      "A WebGL mouse-trail image-reveal studio, built with a custom GLSL shader in the style of " +
      "Unicorn Studio's scanning effect. Two pixel-aligned images are stacked in one shader; moving " +
      "the cursor paints a persistent trail that scans the top image away to reveal what's hidden " +
      "underneath, with a thin chromatic-split distortion band at the boundary. The trail holds for " +
      "a beat after you stop, then eases closed. Upload your own two images and switch rim tints " +
      "(Ember, Inferno, Frost, Toxic) live. Runs as a single draw call at 60fps, honours reduced " +
      "motion with a drag-to-reveal crossfade, and degrades gracefully without WebGL.",
    status: "live",
    appUrl: "/apps/fire-reveal",
    iconStyle: "pulse",
    hue: [22, 40],
  },
  {
    slug: "h3-experiments",
    title: "H3 Prompt Lab",
    tag: "The self-improving MiniMax H3 prompting lab",
    category: "Video",
    overview:
      "One Master Prompt Guide for MiniMax H3 that gets better on its own. The guide holds the official " +
      "production-brief format, camera and length discipline, continuity methods and 43 genre modules — a " +
      "fight scene is not prompted like a sitcom. Experiments never replace it wholesale: each one changes a " +
      "few compiler techniques (lead with the cast, explicit set layout, plain big camera moves, timed cuts), " +
      "renders paired tests on the owner's own H3 in WanGP with the same seed as the master, measures every " +
      "clip with ffmpeg (cuts, frame similarity, freezes, exposure, camera motion) and has a vision judge " +
      "score what it sees, then credits each technique separately and ranks by the lower bound of its " +
      "interval so one lucky render proves nothing. Winning techniques are combined into a proposed change " +
      "with its evidence; nothing reaches the guide without approval, every version is kept and can be " +
      "rolled back, and the approved guide publishes as the one h3-prompt skill. Reverse-engineer any " +
      "reference video into a shot blueprint and recreate it with your own cast; keep character, " +
      "environment and production bibles; inspect continuity frame by frame. A PC worker renders and " +
      "measures around the clock while the laptop is on.",
    status: "live",
    appUrl: "/apps/h3-experiments",
    iconStyle: "waves",
    hue: [190, 280],
  },
  {
    slug: "image-studio",
    title: "Image Studio",
    tag: "Specialist image agents",
    category: "Image",
    overview:
      "A studio of specialist image agents, each an expert in one look. Nostalgia turns you into a " +
      "photo from any decade — 70s Polaroid, 90s disposable, VHS still. Glamour shoots sultry, " +
      "magazine-grade editorial portraits. Family Portrait arranges everyone you upload into the photo " +
      "you'd frame. Cartoon → Real brings any cartoon or anime character to life as a real person. GTA " +
      "Life drops you into your most unhinged moments: wrestling bears, yacht chaos, headlining a " +
      "stadium. Write a prompt, add reference photos and tag each one as a Person to keep or a Style to " +
      "borrow; the agent rewrites your idea into a detailed prompt you can edit, then generates up to " +
      "four variations. Everything lands in a gallery you can filter by agent, download, or refine into " +
      "the next round. Inspire, inside it, is a public inspiration library and prompt studio: browse a " +
      "masonry gallery of images with the exact prompt behind each one, read every prompt as glowing " +
      "Prompt DNA chips (subject, style, lighting, lens, mood…) that explain themselves on hover, save " +
      "single chips, whole prompts or images into a private library and named collections, upload any " +
      "picture to Reverse Prompt it into a recreation prompt, and build new prompts by clicking chips in " +
      "the Prompt Builder — which adds each deliverable's technical rules (print-safe tees, flat logos) " +
      "behind the scenes and generates free on your own GPU. Styleprint, its third application, turns a " +
      "picture into a reusable visual style: upload a reference and it reads fourteen characteristics out " +
      "of it — light, contrast, colour, camera, lens, composition, texture, technique, mood, flaws and the " +
      "signature detail — and writes them as a spec that works on any subject, never copying the " +
      "photograph. Refine it by talking to a Style Director that changes only the fields you meant and " +
      "shows you what moved, prove it on three unrelated subjects before you keep it, then approve it as " +
      "private or publish it to a discovery wall of other people's styles. Click any style to generate " +
      "with it, blend two to five of them on influence sliders that total 100% — with a provenance table " +
      "saying which parent won each characteristic and why — or remix one into your own, versioned, with " +
      "nothing ever overwritten.",
    status: "live",
    appUrl: "/apps/image-studio",
    iconStyle: "mesh",
    hue: [320, 20],
  },
  {
    slug: "smart-shot-videos",
    title: "Smart Shot Videos",
    tag: "Prompt → editable storyboard → H3 video",
    category: "Video",
    overview:
      "One prompt and your own photos become a full production sheet before a single frame of video " +
      "is rendered. Upload images and tag each as a character, a location, a product or a style; " +
      "describe the film; pick how many cuts. The planner writes the shoot and draws it: a character " +
      "reference sheet built from your photo (turnaround, portrait, wardrobe, palette), environment " +
      "set-design plates, a top-down floor plan with every cut's camera position, a side elevation " +
      "for the crane move, one storyboard frame per cut captioned with lens, duration, camera move and " +
      "framing, four lighting references, mood words and cinematography notes — the OpenArt Smart " +
      "Shot layout, on one sheet. Everything is editable in place and every panel can be redrawn. " +
      "When the board is right, each cut gets a MiniMax H3 brief in H3's real reference format " +
      "(subject definitions, retention analysis, a prose camera move with amplitude and speed, " +
      "soundscape and score) with the character sheet, the set plate and the storyboard frame " +
      "attached as references, and renders on your own H3 — RunPod, MiniMax hosted or the AI " +
      "Gateway. Play the cuts back to back, retake any one, download each clip.",
    status: "live",
    appUrl: "/apps/smart-shot-videos",
    iconStyle: "waves",
    hue: [200, 260],
  },
  {
    slug: "video-studio-arena",
    title: "Video Studio Arena",
    tag: "One prompt, five engines, one finished video",
    category: "Video",
    overview:
      "The studio every other video idea plugs into, so there is one place to make a video instead of " +
      "eight apps. Describe what you want — subject, length, style, audience, aspect, narration, music, " +
      "captions — and pick HOW it gets made: Remotion for motion graphics, diagrams and data; " +
      "HyperFrames for AI-directed programmatic scenes; Unreal Engine for 3D cinematics, characters and " +
      "Sequencer camera work; Blender for custom 3D, simulations and product films; H3 for cinematic " +
      "AI footage. Every engine is a plugin with its own skill, capability detection and execution " +
      "pipeline, so adding a sixth is a folder, not a rewrite. The AI writes an engine-agnostic " +
      "production plan you read and approve scene by scene, then rewrites every scene in the chosen " +
      "engine's own terms — you never have to know how any of these tools work. Rendering is real and " +
      "so is the status list: H3 runs on the server, the other four run on your PC through the studio " +
      "runner, and a missing install, MCP or key is named on the card rather than faked. Regenerate a " +
      "single scene, duplicate the project to try another engine and compare them side by side, and — " +
      "in AI Director mode — let it route each scene to whichever engine suits it and assemble the lot.",
    status: "live",
    appUrl: "/apps/video-studio-arena",
    iconStyle: "orbit",
    hue: [268, 330],
  },
  {
    slug: "website-studio",
    title: "Website Studio",
    tag: "Build it, redesign it, edit it live — one workspace",
    category: "Websites",
    overview:
      "One place for every website: describe what you want and it is built, paste an address and it is redesigned without losing a single thing " +
      "the site does, or open one you have already shipped and change it with the client who owns it. Underneath it is one super harness — Felix, " +
      "the prompt enhancer, two stages of mockups (the main design, then the supporting pages as a prototype you can actually walk), the design " +
      "skills you picked, Impeccable and a security check — and the first working site goes LIVE before Software Factory deepens it, so there is " +
      "something to open in minutes rather than at the end. Every website you have is in one library with its screenshot, and opening any of them " +
      "lands in the same workspace: the site full-screen, the assistant folded beside it, and every build, file change and version in one panel.",
    status: "live",
    appUrl: "/apps/website-studio",
    iconStyle: "mesh",
    hue: [250, 190],
  },
  {
    slug: "app-builder",
    title: "App Builder",
    tag: "Idea or screen recording → a commercial-grade app",
    category: "AI",
    overview:
      "Type an app idea — one line or a full brief — or drop a screen recording or screenshots of an app or workflow you want " +
      "recreated or changed. The super agent watches recordings frame by frame with their narration and takes them apart " +
      "(screens, flow, behaviour, data), asks what the app is for, then proposes a feature list built around that purpose. " +
      "Accept, deny or edit each feature by throwing it into or out of the Orbit, in the table, or by telling the agent in chat. " +
      "Build it sends the whole brief to In Queue for Claude Code on your PC or VPS, which runs video-analyzer and rea when there " +
      "is a recording, then felix, prompt-enhancer, the right design skill, software-factory and claude-security; or send each " +
      "feature to the board as a Felix card. Jarvis chat and Camera Autopilot route every new-app request here.",
    status: "live",
    appUrl: "/apps/app-builder",
    iconStyle: "orbit",
    hue: [245, 150],
  },
  {
    slug: "youtube-videos",
    title: "YouTube videos",
    tag: "Paste a video link now, watch it later",
    category: "AI",
    overview:
      "Paste any YouTube, Shorts, TikTok, Instagram, Facebook, X, Vimeo or Twitch link (or several at once, or paste anywhere on the page) " +
      "and it lands at the top of your watch-later list, with its title, channel and thumbnail filled in by themselves. The same video " +
      "pasted twice moves back to the top instead of saving twice, deletes can be undone, and YouTube and Vimeo play right inside the app. " +
      "For you suggests what to watch next from what you save (real YouTube videos with a YouTube key, otherwise searches Jarvis picks). " +
      "The hero is a 3D reel modeled in Blender that wears your saved thumbnails; every link you save flies into it. Also a widget on the Jarvis Dashboard.",
    status: "live",
    appUrl: "/apps/youtube-videos",
    iconStyle: "pulse",
    hue: [4, 195],
  },
  {
    slug: "profiles",
    title: "Profiles",
    tag: "Every person, business and job in your life — told to Jarvis, filed for you",
    category: "AI",
    overview:
      "A web of folders for your life: your son, your girlfriend, your businesses, your jobs. Each profile opens into its own world — " +
      "the profiles inside it (School, Equipment, Vendors), sections of details that only exist when there is something in them, " +
      "and a photo and video gallery. You only ever see the current level; click to go deeper. Jarvis is how information gets in: " +
      "tell it things in your own words or drop in photos, and it works out where each piece belongs, shows the changes, and saves " +
      "nothing until you tap Save — every save has an Undo. Ask and it answers first, then shows where it found it and flies you " +
      "there level by level. The chat is your Jarvis harness on your PC when it is on, the cloud model when it is not, and an " +
      "offline reader with neither. It collapses to a bar or an orb so you can browse by hand. Codes stay hidden until tapped.",
    status: "live",
    appUrl: "/apps/profiles",
    iconStyle: "orbit",
    hue: [158, 208],
  },
  {
    slug: "iphone-notes",
    title: "iPhone Notes",
    tag: "Your notes, read by Jarvis — you approve every one",
    category: "AI",
    overview:
      "An iPhone Shortcut sends the notes you wrote or changed lately, and Jarvis reads each one into what it would do: shopping onto " +
      "the family To-Buy list, a to-do, a calendar event, a birthday, something to remember, a change to one of your existing apps " +
      "filed under that app's own task list, a brand-new idea for In Queue, a job for the chat agent, or just keep it in Folders. " +
      "When a note could mean two quite different things, Jarvis asks you what you meant instead of guessing. Every proposal shows a " +
      "confidence score that teaches itself — it follows what you actually approve, so a kind of guess you keep declining drops even " +
      "when the AI is sure. Nothing runs until you tap Approve; edit it first, decline it, or tell Jarvis what the note really is, " +
      "and your note itself is never changed, moved or deleted. Sort by most or least sure, drag the Confidence Rail to filter, " +
      "search everything. Re-sending a note never makes a duplicate. Also a widget on the Jarvis Dashboard.",
    status: "live",
    appUrl: "/apps/iphone-notes",
    iconStyle: "pulse",
    hue: [190, 140],
  },
  {
    slug: "text-inbox",
    title: "Text Inbox",
    tag: "Your texts, answered in your voice — you approve every reply",
    category: "AI",
    overview:
      "An iPhone Shortcut automation sends each text from the people you pick, and Jarvis drafts a reply in your voice — your " +
      "own words about how you text, plus every reply you rewrite, so drafts sound more like you over time. Nothing is ever sent " +
      "until you approve it: edit the draft, ask for a redo (\"say no nicely\"), or decline. Approve on your iPhone and it sends " +
      "right away through your own Messages app; approve on your computer and your phone buzzes — one tap sends it. Apple only " +
      "lets the iPhone send a text as you, so the website never sends anything by itself. Also a widget on the Jarvis Dashboard.",
    status: "live",
    appUrl: "/apps/text-inbox",
    iconStyle: "pulse",
    hue: [160, 195],
  },
  {
    slug: "jarvis-remote",
    title: "Jarvis Remote",
    tag: "One remote for the things around you",
    category: "Utilities",
    overview:
      "Your lights, TVs, speakers, fans, thermostats and plugs on one remote, from your phone or laptop. Scan finds what's " +
      "nearby through your laptop helper (Roku, Sonos, Samsung TV, Philips Hue, WiZ, Kasa, Yeelight) and through brand accounts " +
      "that work with the laptop off (SwitchBot, including infrared remotes, Govee and LIFX). Every device can show a picture " +
      "so you never switch the wrong thing, or point your camera at it. Rooms, scenes, schedules at a time or sunset, plain-words " +
      "commands, household invites with per-room access, energy use, one-tap phone tiles, and a helper that names the add-on " +
      "for anything that can't connect.",
    status: "live",
    appUrl: "/apps/jarvis-remote",
    iconStyle: "rings",
    hue: [170, 260],
  },
  {
    slug: "find-my-life",
    title: "Find My Life",
    tag: "Every device and thing you own, on one radar",
    category: "AI",
    overview:
      "Your phone, laptop, Meta glasses, car, keys and wallet in one place, on a live radar with you in the middle. " +
      "Every thing sits at its real direction and distance (or on a dark street map), with a dense list of how fresh each location " +
      "is, battery and how far away. Apple's Find My and Google's Find Hub have no API, so each thing gets the best " +
      "source that really works, picked automatically: devices report themselves while Jarvis is open on them (and ring on command), an " +
      "iPhone Shortcut checks in in the background, cars connect through Smartcar for live location, fuel and locks, Bluetooth things " +
      "(glasses, earbuds, the car) get a last-seen pin the moment they disconnect from your phone, tagged things open their AirTag/Tile/" +
      "SmartTag app and show a pasted Share Item Location link, and anything can be pinned by hand. Compass mode turns the radar with " +
      "your phone so blips point at the real things around you. Also a widget on the Jarvis Dashboard and a step in onboarding.",
    status: "live",
    appUrl: "/apps/find-my-life",
    iconStyle: "rings",
    hue: [190, 150],
  },
  {
    slug: "vendor-sourcing",
    title: "Wholesale Vendor Sourcing",
    tag: "Factory-direct clothing suppliers, priced landed",
    category: "Apps",
    overview:
      "The buyer's desk for a clothing resale business. Every factory-direct supplier you find on Alibaba, 1688, AliExpress, Made-in-China " +
      "and Global Sources sits in one index with price, MOQ, GSM, fabric, shipping and reviews, ranked three ways - Cheapest, Best quality " +
      "and Best value - and every row says what the low price costs you. It works out the real landed cost per piece (freight, duty, fees " +
      "and the fixed order costs spread over the run) and the margin left at your retail price, scores how far each supplier has earned your " +
      "trust, labels a trading company as a middleman instead of hiding it, and tracks samples from requested to judged alongside what you " +
      "actually bought. Your own 1-10 rating outranks every marketplace star. The chat docked at the bottom runs the same eleven tools the " +
      "buttons do, so one sentence - \"Hangzhou Luoqi on Alibaba, 450gsm cotton fleece, $7.95, MOQ 200\" - saves the supplier, prices it and " +
      "re-ranks the board; with no AI key it still reads the plain sentences itself.",
    status: "live",
    appUrl: "/apps/vendor-sourcing",
    iconStyle: "waves",
    hue: [224, 38],
  },
  {
    slug: "3d-assets",
    title: "3D Assets",
    tag: "Real 3D machines, three at a time, on a drafting table",
    category: "Image",
    overview:
      "Every 3D build in one place. New machines arrive three at a time as concepts drawn free with gflow, or from a photo you drop or send " +
      "the chief engineer (the Jarvis chat on the table). Build it sends one to your PC: five views (plain, side, front, top, exploded), a " +
      "parts list with sizes in millimetres, a CAD build in Claude's 3D Builds and a Three.js model. The newest is taped down as a blueprint " +
      "you pull apart with a steel ruler; hold any print for a marking menu; every machine has a blueprint page with its parts table and a " +
      "copy-paste embed and GLB for your websites and games. Nothing paid: pictures on gflow/Flux, films on WanGP.",
    status: "live",
    appUrl: "/apps/3d-assets",
    iconStyle: "mesh",
    hue: [150, 48],
  },
  {
    slug: "contradicting",
    title: "Contradicting",
    tag: "Receipts for “I never said that”",
    category: "AI",
    overview:
      "A clip-on recorder (the Omi pendant, or the Omi app on your phone) streams what was said, and Contradicting keeps each " +
      "person's words with the exact time. When someone says “I never called you that”, it finds the line where they did and " +
      "answers on your phone: “Actually, at 3:47 PM 10-18-26 you did say…”, with a Replay of the back-and-forth that led up to it. " +
      "It catches the same words instantly and the same meaning in different words with Claude, flags promises and always/never " +
      "lines as key points, keeps Omi's summary of each conversation, and searches everything ever said. Consent-first and fair: " +
      "only people who agreed are recorded, withdrawing deletes what they said, unnamed voices are dropped after two days, and " +
      "everyone is checked the same way — you included.",
    status: "live",
    appUrl: "/apps/contradicting",
    iconStyle: "waves",
    hue: [36, 352],
  },
  {
    slug: "personas-studio",
    title: "Content Creator Studio",
    tag: "Run every creator persona — ideas, auto-posting, analytics",
    category: "AI",
    overview:
      "A content studio for people who run several creator personas at once — a rap channel, an explainer " +
      "page, a baby-growth diary. Each persona holds its profile overview, niche and voice, plus its TikTok, " +
      "Instagram, YouTube, Facebook and X accounts with their usernames and sign-ins (kept in the encrypted " +
      "Jarvis vault). Connect an account with the platform's own login and its videos sync in with views, " +
      "likes and comments, and every sync records each video's progress. Every morning each persona gets " +
      "fresh, shootable ideas built on what's working; press Plan it and the idea becomes a post in a " +
      "pipeline (idea → script → film → edit → ready) and a week calendar you drag posts onto. Scheduled " +
      "posts go out on their own through the official APIs — Instagram reels and Facebook Page videos " +
      "publish at the time, TikTok videos land in the creator's inbox to post with one tap — and anything " +
      "a platform can't take by API becomes a reminder that copies the caption and opens the app. " +
      "Analytics shows views per day, follower growth, every video's growth curve against the persona's own " +
      "normal (breakouts flagged), the best hours to post, and which formats earn the most. Works offline " +
      "with template ideas when no AI key is set.",
    status: "live",
    appUrl: "/apps/personas-studio",
    iconStyle: "orbit",
    hue: [330, 200],
  },
  {
    slug: "money-agent-studio",
    title: "Money Agent Studio",
    tag: "Agents that make videos that make money",
    category: "Video",
    overview:
      "Standing agents whose only job is income from video. A Clipper takes a podcast, stream or long " +
      "YouTube video and finds the moments people share — timestamped, scored, with the on-screen hook " +
      "and a ready caption — read from the video's own captions, a pasted transcript, or by an AI watching " +
      "it. A Faceless channel pitches topics for its niche, writes a retention-first script line by line " +
      "with what goes on screen, and has it made as a voiced explainer. A Campaign clipper works a paid " +
      "clipping campaign: the web is searched for live ones, its rate per 1,000 views, minimums, budget " +
      "and rules ride with every clip. Your PC makes the files through In Queue (link-to-video, ffmpeg, " +
      "burned captions, faceless-explainer), each one comes back to Approve, and nothing posts until you " +
      "say yes — then it lands in Content Creator Studio, ready or scheduled on the persona's own accounts. A " +
      "conveyor shows the whole pipeline from Idea to Posted; Earnings puts the money that arrived next " +
      "to what the views say it should be, per agent and per video, and all of it shows in Financial " +
      "Bible's Money Plays room. Its Radar tab is the market side: this week's news read for the most " +
      "lucrative plays (big IPOs, CPI/jobs/Fed releases, gold, crypto adoption) with why each could pay, " +
      "how it loses, how you'd actually get in and whether you're early or late; a release calendar; smart " +
      "companies by margin, dividend and growth; and a move bot that alerts on big moves and scores what " +
      "following its catches would have paid. Its Deal Scout tabs find things priced under what they " +
      "are worth: Property deals by zip (tax sales, tax deeds, land banks, pre-foreclosure, probate, " +
      "sheriff sales, bank-seized, motivated sellers, cash-flowing rentals, fix-and-flips — which is " +
      "cheapest, safest and needs the most capital) and Flip deals (government surplus, free stuff and " +
      "clearance priced against resale), with one pipeline to real profit, a county auction calendar, " +
      "watched searches and an editable list of every free source searched.",
    status: "live",
    appUrl: "/apps/money-agent-studio",
    iconStyle: "pulse",
    hue: [152, 44],
  },
  {
    slug: "ai-live-studio",
    title: "AI Live Studio",
    tag: "A real-time AI host for TikTok LIVE",
    category: "Video",
    overview:
      "Run a photoreal AI host on a TikTok LIVE stream and keep your hand on the room. The host reads the " +
      "chat and answers people by name, out loud, in a Phonon voice — gifts and follows first, @mentions " +
      "next, repeat questions dropped, and a line of its own whenever the room goes quiet. The face is your " +
      "chosen portrait, breathing and lit by the voice as it speaks; or LiveTalking's lip-synced wav2lip " +
      "stream when it runs on this PC (measured at 40-49 fps inference, a steady 25 fps stream, under 3 GB " +
      "of the 6 GB card). Nothing a viewer types is read aloud until it passes moderation: harassment, " +
      "links, phone numbers, spam and your own blocked words are held back and shown to you crossed out, " +
      "and the model's own replies are checked the same way. Any comment can be answered now, skipped, or " +
      "its sender muted; you can type a line for the host to say next, word for word; Pause and Mute are " +
      "one press each. Five personality presets and every slider — humour, energy, style, voice, speed, " +
      "how often it answers, how soon it fills a silence — change how the host really talks, mid-stream, " +
      "synced to every device. A scripted demo audience runs the whole pipeline before TikTok is " +
      "connected, and Stage only puts just the face and captions full screen for the stream to capture.",
    status: "live",
    appUrl: "/apps/ai-live-studio",
    iconStyle: "waves",
    hue: [26, 36],
  },
  {
    slug: "onboarding",
    title: "Onboarding",
    tag: "Tell me about you \u2014 and see where every answer lands",
    category: "Apps",
    overview:
      "The chat that gets your record right, and keeps it right. Not a one-time setup form \u2014 a page you come " +
      "back to whenever something changes. Say anything about yourself in your own words (your work, your " +
      "businesses, family, vehicles, addresses, websites, accounts, the way you like to be worked with) and it " +
      "asks the follow-up question instead of moving on. Every piece it picks up appears beside the " +
      "conversation on its own card, naming the exact profile AND the exact folder it would be written to, with " +
      "a beam drawn from the words that produced it. One answer can land in several places at once \u2014 a " +
      "business address belongs to the business profile and the Business folder \u2014 and you tick which. " +
      "Nothing is written until you press Save; then an Undo bar puts those exact entries back. It can also " +
      "correct what is already wrong, so a bad entry is replaced rather than left sitting beside the new one, " +
      "and every field is stamped with the date and this conversation as its source. Say a password and it " +
      "notes that the account exists and refuses the secret. Runs on the one Jarvis harness, so it uses Claude " +
      "on your PC when it is paired and the hub's own brain when it is not. Also a card in Jarvis \u203a App plugins.",
    status: "live",
    appUrl: "/apps/onboarding",
    iconStyle: "rings",
    hue: [186, 258],
  },
  {
    slug: "workflow-maker",
    title: "Workflow Maker",
    tag: "Show it any process — it builds the working tool",
    category: "Video",
    overview:
      "The owner's \"rea to workflow\". Drop a video or pictures of any process — how people make money " +
      "clipping videos, a fitness influencer's routine, an avatar agent, cooking ASMR, a step-by-step " +
      "tutorial, an app you like — and say what you want. Jarvis watches it frame by frame (the " +
      "video-analyzer and rea pass), raises it with felix and the scholar, and lays out the blueprint: " +
      "every input as an upload slot, every stage with the engine that does it and where it runs, the one " +
      "result, how we'll know it works, and the card exactly as it will sit on the Studio wall. Edit any of " +
      "it, press Build it, and Claude Code on your PC builds the real, working tool with the " +
      "rea-to-workflow skill, tests it and puts it live. Also a card in Jarvis › Studio.",
    status: "live",
    appUrl: "/apps/workflow-maker",
    iconStyle: "mesh",
    hue: [160, 200],
  },
  {
    slug: "custom-video-swap",
    title: "Custom Video Swap",
    tag: "New characters, a new world, the original motion",
    category: "Video",
    overview:
      "Recast any clip. Drop the driving video, a photo of each new character and the new background: each " +
      "person in the clip sits next to who they become with an arrow between, you tap them on the frame " +
      "where their faces are clearest, and the new world sits beside them. Make it sends the job — clip " +
      "included — to your PC, where Viggle swaps the characters (one frame edited, carried through every " +
      "frame), MiniMax H3 turns the background picture into a living plate, and Robust Video Matting lays " +
      "the people onto it, graded to its light. It comes back as a before | after you drag across. Free, " +
      "on your own GPU. Also a card in Jarvis › Studio.",
    status: "live",
    appUrl: "/apps/custom-video-swap",
    iconStyle: "pulse",
    hue: [220, 260],
  },
  {
    slug: "motion-lab",
    title: "Motion Lab",
    tag: "A song becomes a 3D world that lands on every note",
    category: "Video",
    overview:
      "Upload any song and Motion Lab builds a 3D film that lands on every note. " +
      "It listens for real — tempo and its changes, every kick, snare and hi-hat, the individual notes and the " +
      "chords under them, which instruments are playing, where the song builds, drops and goes quiet — then a " +
      "ball, dozens of instrument objects and the architecture around them hit exactly those moments. " +
      "Not a visualiser: impact times come from the " +
      "music and every launch is solved backwards from them, so 100% of the landings sit inside one video " +
      "frame of the note they belong to, measured and printed. Ten looks that blend, a camera director that " +
      "cuts on bar lines, per-instrument lighting and particles, and a world that changes with each section. " +
      "Tell it what you want in plain words and it changes only that — the rest of the film stays as it was. " +
      "Exports real MP4 up to 4K in any shape with your own audio muxed in sync, in the browser or on your PC.",
    status: "live",
    appUrl: "/apps/motion-lab",
    iconStyle: "waves",
    hue: [190, 265],
  },
  {
    slug: "video-director",
    title: "Video Director Chat",
    tag: "A specialist film director for every kind of video",
    category: "Video",
    overview:
      "Pick a workflow and a director made for that kind of video plans it with you in chat. " +
      "22 workflows across film, music, nostalgia styles and commercials, each its own versioned skill: system " +
      "prompt, method, cinematography and continuity rules, an H3 strategy and an 8-line scorecard. Each production " +
      "keeps its own chat, cast (import, upload, describe, replace everywhere), role-tagged references, storyboard " +
      "and clips, rendered free on your GPU after you say yes. The Skill Lab tests each skill on real H3 renders, " +
      "scores what a reviewer actually saw, revises it until it passes 7/10 within a budget, and keeps every attempt " +
      "in a Reverse Engineer folder. Describe a new kind of video in one sentence and it becomes a new specialist.",
    status: "live",
    appUrl: "/apps/video-director",
    iconStyle: "pulse",
    hue: [300, 330],
  },
  {
    slug: "game-creator",
    title: "Game Creator",
    tag: "Describe a game → Unreal Engine builds it",
    category: "Apps",
    overview:
      "Type an idea for a video game and Unreal Engine 5.8 on your own PC builds it. A builder on the " +
      "PC picks up each prompt and runs Claude Code with the Unreal game-builder skill: it writes a " +
      "one-page design, creates a Blueprint project from the right engine template, builds the " +
      "gameplay through Epic's in-editor MCP tools (Blueprint graphs, level actors, HUD widgets), " +
      "playtests it in the editor, takes screenshots from the player's eye, and packages a Windows " +
      "game. Every game lands in a gallery that updates live while it is being built — status, the " +
      "design document, the build log, what was built and what was left out, and the controls. A " +
      "finished game opens straight into Unreal or launches to play on the PC that built it.",
    status: "live",
    appUrl: "/apps/game-creator",
    iconStyle: "orbit",
    hue: [265, 330],
  },
  {
    slug: "reverse-engineer-studio",
    title: "Reverse Engineer Anything Studio",
    tag: "Screenshot, recording, link or ZIP in; a tested app out",
    category: "Apps",
    overview:
      "Drop in screenshots, a screen recording, a web address or a source ZIP, say what you want, and six " +
      "agents rebuild it as a working app on your own PC. ffmpeg cuts a recording at every screen change, a " +
      "local Chrome captures a site at three widths and measures its colours, fonts and network calls, a ZIP " +
      "is unpacked and never run, and REA maps a site's or project's routes. The Investigation agent grades " +
      "every finding confirmed, inferred or assumed with the frame or file behind it and asks before guessing " +
      "anything that matters. Then Architecture plans pages, tables, API routes and test scenarios, Coding " +
      "writes the real project, it launches in its own process with none of your keys, and Testing clicks " +
      "through it in a real browser and sends failures back for repair. Nothing is called verified unless it " +
      "launched and every check passed. This page opens the Studio when it is running on this PC and shows " +
      "the one command that starts it when it is not.",
    status: "live",
    appUrl: "/apps/reverse-engineer-studio",
    iconStyle: "mesh",
    hue: [78, 196],
    noPreview: true,
  },
  {
    slug: "dtf-studio",
    title: "DTF Studio",
    tag: "Design it on the real garment — the shop prints it",
    category: "Apps",
    overview:
      "A customer-facing apparel studio wired to the shop's real Lancelot M1630 Pro DTF printer. Pick a tee, oversized tee, hoodie, " +
      "crewneck, long sleeve, tank or tote shown as a real photo that is recoloured to the fabric you pick, folds and knit intact; upload " +
      "art or set type and it is pressed into the cloth as you drag, resize and rotate it. A Preview shows it worn, folded, hanging and " +
      "laid flat, ready to download. An AI designer reads " +
      "reference pictures and edits the actual layers when you press Apply. A print-readiness engine checks DPI at the real size, " +
      "transparency, background boxes, soft edges, hairlines, placement and the 290 mm safe width before anyone can pay. Orders land on " +
      "a production board (DTF Production): approve the artwork, make an artwork-only 300 DPI PNG for ColorboxRIP, gang several onto " +
      "one sheet, and send them to a Windows print station that files them by order number and tracks opened and printed — it never " +
      "prints by itself.",
    status: "live",
    appUrl: "/apps/dtf-studio",
    iconStyle: "orbit",
    hue: [190, 255],
  },
  {
    slug: "game-studio",
    title: "Game Studio",
    tag: "Make a game, finish the ones in progress",
    category: "Apps",
    overview:
      "Every game in one place. Catalog is the browsable wall of 4,697 PS4 and PS5 titles — search by name, studio, " +
      "publisher or title ID, narrow by platform, genre, year, region, download size, host and feature, as a cover grid " +
      "or a dense table, and open any one for its art, score, size and hosts. Create is Game Creator: describe a game " +
      "and Unreal Engine on your PC designs it, builds " +
      "the gameplay, playtests it, takes screenshots from the player's eye and packages it, all in a gallery that updates " +
      "live. Unfinished games is the shelf of games that play but are not done yet — Slippery Escape and Item Storm Arena " +
      "today — each playable right there in the list, one tap from full screen, with a Finish it button that hands the " +
      "rest of the work to Claude Code through your In Queue.",
    status: "live",
    appUrl: "/apps/game-studio",
    iconStyle: "orbit",
    hue: [285, 32],
  },
  {
    slug: "item-storm-arena",
    title: "Item Storm Arena",
    tag: "An interactive gravity playground",
    category: "Apps",
    overview:
      "A storm of living objects circles a floating arena, and your cursor is a gravity well. Drift near the storm and it " +
      "notices you; collect it, then click to launch everything at the kart — coins bank, crystals shield, paint splashes the " +
      "arena, an energy shell shatters the headline. Three secret sequences set off arena-wide events the page never " +
      "explains, and scrolling migrates the whole world through four biomes. React Three Fiber with bloom on a capable GPU, " +
      "a lighter arena on a weak one, and a calm still version with reduced motion or no WebGL. Not finished yet — it lives " +
      "in Game Studio › Unfinished games.",
    status: "live",
    appUrl: "/apps/item-storm-arena",
    iconStyle: "pulse",
    hue: [168, 320],
  },
  {
    slug: "3d-studio",
    title: "3D Studio Video Creator",
    tag: "Describe a video → an AI animation director makes it",
    category: "Video",
    overview:
      "An AI animation director that turns a simple prompt into a complete animated video. Pick a style, " +
      "length and format; the director interprets the idea, writes the story beats, casts characters, " +
      "scouts sets and storyboards every shot with a camera move, lighting and timing. For each piece of " +
      "motion it decides the right tool — Mixamo mocap clips for everyday humanoid movement, Cascadeur " +
      "for stunts, fights, creatures and physics-based motion, Blender for cameras, objects and effects — " +
      "and explains why. The storyboard plays instantly as a moving 3D animatic you can export, and one " +
      "click sends it to Blender on your own PC, where Claude Code builds, animates and renders the " +
      "finished film for you to watch and download.",
    status: "live",
    appUrl: "/apps/3d-studio",
    iconStyle: "mesh",
    hue: [190, 285],
  },
  {
    slug: "realtime-lucy",
    title: "Realtime Lucy",
    tag: "Your webcam, re-imagined live by a world model",
    category: "Video",
    overview:
      "A live video-to-video stream driven by LingBot-World 2.0's causal-fast world model, running on your " +
      "own GPU. The webcam goes out over WebRTC; on the PC the model's inference loop is turned inside out " +
      "so it never stops: every quarter second of camera video is VAE-encoded, noised into the distilled " +
      "four-step schedule, denoised against a rolling KV-cache memory of what the model already generated, " +
      "written into that memory, and decoded straight back into the return video track. Type a prompt to " +
      "change the look mid-stream, choose how much of the camera to keep, and hold WASD or the arrow keys " +
      "to drive the model's own camera-control conditioning. A live panel shows real numbers — generated " +
      "fps, glass-to-glass latency, per-stage timings and VRAM — because the whole point is that it is real " +
      "model inference, not a filter.",
    status: "live",
    appUrl: "/apps/realtime-lucy",
    iconStyle: "pulse",
    hue: [330, 20],
    noPreview: true,
  },
  {
    slug: "ea-world",
    title: "Expert Advisor World",
    tag: "The trading-bot vault",
    category: "Utilities",
    overview:
      "Several studios behind one front door, the way Jarvis Audio Studio is — Analyze, Vault and "
      + "Bench, each its own application, sharing a palette and a store, and each carrying an accent "
      + "hue so which one you are in is something you feel before you read it. A folder of .mq4 files "
      + "records what you own; this records what you LEARNED, which is the only thing that "
      + "compounds toward a better bot. It starts at Analyze: drop an EA in, or paste it straight out "
      + "of MetaEditor, and it is read on the spot, "
      + "in the browser, with nothing uploaded — because an EA is often the only copy of something "
      + "somebody paid for. Source is taken apart into the family it belongs to, a risk score with "
      + "every tell quoted at its line number, and the mechanics worth copying with the code pulled "
      + "out ready to keep; a Strategy Tester .htm report is parsed by EA Lab's own parser for the real "
      + "numbers, so the two apps cannot disagree about what a report says; and an .ex4 is told "
      + "plainly that nothing can read inside machine code. The Vault is four ledgers: the EAs with their source kept as readable text "
      + "and synced to every device; the mechanics worth stealing, each one a short overview plus the "
      + "smallest MQL4 that actually works on a live server, stop levels and error codes included, "
      + "because those are the lines forum posts leave out and the reason the forum version loses "
      + "money; the strategy families, filed by HOW THEY DIE rather than what they read, since "
      + "grouping by indicator files a doubling grid next to a fixed-stop breakout; and the ideas not "
      + "built yet, each with the stage it has reached. Every record carries two fields a file listing "
      + "cannot — where it came from, and how it fails — and a bot whose failure mode is blank says so "
      + "in amber. Then the part that makes collecting worth anything: the build bench. Draft features, "
      + "bots and ideas onto it and it compiles ONE build prompt, governing rules first and risk floor "
      + "second so the rules outrank the signal rather than filtering it, and it names the "
      + "CONTRADICTIONS before any code — draft a loss-doubling sizer next to a drawdown ceiling and it "
      + "says so, in words, with the reconciling move, because that rule gets implemented twice and "
      + "obeyed once. The twelve dictated feature specs are read live from the EA Feature List rather "
      + "than copied, so the two cannot drift. Pairs with EA Lab: this is where a bot is understood, "
      + "that is where it is measured.",
    status: "live",
    appUrl: "/apps/ea-world",
    iconStyle: "rings",
    hue: [45, 150],
  },
  {
    slug: "ea-lab",
    title: "EA Lab",
    tag: "Test your trading bots",
    category: "Utilities",
    overview:
      "A bench where a MetaTrader Expert Advisor stops being a claim and becomes a measurement. " +
      "Drop an .ex4 into the watched folder and it is registered, installed into an idle test " +
      "terminal, backtested headless, filed by strategy and rated — without the terminal being " +
      "touched by hand. It reads like a database because it is one: strategy tree down the left, a " +
      "dense sortable table in the middle, the full record on the right. Two columns do the work no " +
      "MetaTrader report does. The first is NAKED: peak UNHEDGED exposure, reconstructed from the " +
      "open book rather than from closed trades, which is the figure that actually ends accounts — " +
      "one hedge EA from the owner's own folder posts a 71.6% win rate and quietly reaches 231x its " +
      "base lot unhedged. The second is modelling quality, which rides with every number, because a " +
      "profit factor from a 25%-quality run and one from real ticks are not the same kind of fact " +
      "and the lab refuses to rank them together. Ratings are built on out-of-sample results only: " +
      "ranking on in-sample profit factor just sorts the folder by how thoroughly each EA memorised " +
      "the past. EAs are filed by HOW THEY FAIL — martingale, hedge-recovery, grid, scalper, trend, " +
      "mean-reversion — since grouping by indicator would file a doubling grid next to a " +
      "fixed-stop breakout for both reading an RSI. Testing runs on this PC through a local runner; " +
      "with it off the app opens, says so plainly, and shows everything it already knows.",
    status: "live",
    appUrl: "/apps/ea-lab",
    iconStyle: "mesh",
    hue: [150, 35],
  },
  {
    slug: "trading-studio",
    title: "Trading Studio",
    tag: "Every trading-bot tool, one front door",
    category: "Utilities",
    overview:
      "Six trading tools that used to be six apps, behind one switcher the way Jarvis Audio Studio holds its three — " +
      "each still the app it was, each with its own accent so where you are is felt before it is read. EA World is the " +
      "vault of what you learned about your bots and EA Lab is the bench that measures them; both run on this PC and open " +
      "here once their code is brought onto the website. Replay plays a bot against a real past New York session tick by " +
      "tick on real Dukascopy bid/ask, with a simulated MT4 broker that charges latency, slippage and commission. " +
      "Terminals starts and opens the three outside market terminals that run beside it. The Feature List holds every " +
      "dictated Expert Advisor spec, tagged and searchable and one click from your clipboard. And the Calculator prices a " +
      "whole basket of gold orders at once — where it breaks even, what it makes at any exit, and the exit that lands a " +
      "target profit. Old links to any of the six land in the right section.",
    status: "live",
    appUrl: "/apps/trading-studio",
    iconStyle: "rings",
    hue: [205, 45],
  },
  {
    slug: "financial-bible",
    title: "Financial Bible",
    tag: "The book of money plays",
    category: "Utilities",
    overview:
      "Several rooms behind one front door, and the first of them answers the question that kills most "
      + "ideas: not whether it is a good one, but what you actually DO on Saturday morning. Every idea "
      + "you have had is a card, and the card holds a build plan — phases, numbered steps, a cost range "
      + "on each one, the materials with quantities, who sells them near you, how long it takes and how "
      + "you know a step came out right. Then you argue with it. Ask for it cheaper, swap pine for oak, "
      + "ask whether a step even needs a permit where you live, and the answer comes back with the EDIT "
      + "attached: these four steps change, the total drops, accept or discard. Accept and it becomes "
      + "v2 with v1 still readable, because 'cheaper' and 'the good version' both have to survive. "
      + "Press Price this for real and a web-reading model goes and finds actual shops with actual "
      + "addresses and prices, and every line it checked starts saying VERIFIED with the page it came "
      + "from; everything it could not find keeps saying ESTIMATE, because that is the honest answer. "
      + "What it will not do is the thing every business-plan tool does: it never mentions an LLC, "
      + "insurance, branding or marketing. Those are nine buttons at the foot of the plan that generate "
      + "nothing until you press one. And anything legal — permits, resale certificates, selling food — "
      + "comes back as a question with somebody to ask, never as an answer, because no app knows the "
      + "rules where you live. The Funding room is a loan broker's desk reference built from the "
      + "owner's 6 Figure Funder course: type in a client's report numbers and one sheet says whether "
      + "they're fundable, roughly how much (2–3x their personal available credit) and which of ~90 "
      + "lenders fit, soft pulls first; every lender's bureau, minimums, velocity rules and tips sit in "
      + "a filterable table beside cheat sheets, plays, mistakes, call scripts and an index of all 226 "
      + "lessons. Deal Scout and Money Plays say what they will hold and admit they are not built yet.",
    status: "live",
    appUrl: "/apps/financial-bible",
    iconStyle: "rings",
    hue: [36, 168],
  },
  {
    slug: "baby-no-scroll",
    title: "Baby No Scroll",
    tag: "Hand over the screen, not the device",
    category: "Apps",
    overview:
      "A child lock for a screen you are about to put in a small pair of hands. Pick a YouTube "
      + "video or playlist, or one of eleven games, set a password, press Hand it over, and that one "
      + "thing fills the screen with everything else taken away: no scrolling, no bouncing, no pinch, "
      + "no pull-to-refresh, no long-press menus, no keyboard, no back gesture, and over a video no "
      + "YouTube controls, no channel link and no wall of other videos at the end. The way back out "
      + "is the parent's password: a dull steel key in a corner that must be pressed and held for "
      + "over a second (a baby slaps, a baby does not press and wait), then a number pad the app "
      + "draws itself, so the phone's own keyboard never opens. Three wrong tries and the pad makes "
      + "you wait, longer each time, and it closes itself if left alone. Parents who prefer no "
      + "password can switch back to the original lock, which opens only by being dragged the full "
      + "width of the screen and held on the latch. The games are built for a hand that cannot aim "
      + "and every touch is correct: a racing sky of glossy balloons whose pops climb a musical "
      + "scale, with gold balloons that set off fireworks and rainbow ones that split into a flock; a "
      + "Musical Playroom with a toy shelf of six instruments (piano, xylophone, drums, harp, bells, "
      + "bongos), one big instrument on screen at a time, all tuned so no mashing sounds wrong; "
      + "rainbow soap bubbles; fireworks that launch to wherever a finger lands; squishy jelly "
      + "friends with faces that wobble and bounce; a fish tank to feed; a toy-town road of beeping "
      + "vehicles; peekaboo animals hiding in a meadow; neon finger paint that sings as it moves; eggs "
      + "to crack open; and Silly faces, a Snapchat-style magic mirror where the front camera puts "
      + "puppy ears, a crown or a lion's mane on the face it sees (tracked with jeeliz FaceFilter), "
      + "a swipe changes the lens and an open mouth sets off its trick — the picture never leaves the "
      + "device, and with no camera a cartoon buddy wears the lenses instead. Everything is drawn on a canvas at 60fps and every sound is synthesised "
      + "in the browser, so there is nothing to download and it works on a plane. It is honest about "
      + "its ceiling: a web page cannot disable a home button, so the setup screen tells you to "
      + "install it and put Guided Access or Screen Pinning underneath it for a device you actually "
      + "walk away from.",
    status: "live",
    appUrl: "/apps/baby-no-scroll",
    iconStyle: "pulse",
    hue: [330, 45],
    // A carousel panel that asked for fullscreen and went inert is not a preview.
    noPreview: true,
  },
  {
    slug: "dump-finder",
    title: "Dump Finder",
    tag: "Where this load can go, and how far it is",
    category: "Utilities",
    overview:
      "A map for whoever is standing next to a loaded truck. It finds the phone, draws a ring of the "
      + "radius you pick, from 1 to 50 miles, and pins every asphalt plant and paving yard (where the "
      + "millings go), concrete and rubble yard, landfill, transfer station, recycling center and scrap "
      + "yard inside it, nearest first. Filter chips narrow it to the load on the truck, and each pin "
      + "carries a letter as well as a colour so it still reads in sunlight. Open a site for its phone, "
      + "hours, what it says it takes and a Directions link, plus a notes box for what no map knows: "
      + "whether they are taking millings this week, the price a ton, the gate hours. Sites come live "
      + "from OpenStreetMap with no key, a satellite view shows whether a plant has a pile and a way in "
      + "for a tri-axle, and any spot nobody has mapped can be dropped on the map and follows you to "
      + "every device. No location? Type a ZIP or a job-site address instead.",
    status: "live",
    appUrl: "/apps/dump-finder",
    iconStyle: "rings",
    hue: [40, 200],
    // A carousel panel that asks a stranger for their location is not a preview.
    noPreview: true,
  },
  {
    slug: "buildflip-2",
    title: "BuildFlip 2",
    tag: "Know if a build makes money before you buy a single board",
    category: "Apps",
    overview:
      "Paste the link to a build you saw — TikTok, Instagram, Pinterest — or just say what you want to "
      + "make, and about fifty seconds later you have the plan and the money. The plan is real: finished "
      + "dimensions you can drag, a numbered build with the tools and minutes each step takes, a cut list, "
      + "and the safety notes that belong to THIS build rather than a generic list. The money is the part "
      + "flippers get wrong: every board, screw, tube of glue and sheet of sandpaper priced at a current "
      + "listing with a buy link and a running total, and a resale band built only from COMPLETED sales — "
      + "asking prices are shown beside them and never counted. Out of that comes one number, your real "
      + "hourly rate, and a build-or-skip call that says which two figures decided it. Tap any number and "
      + "it tells you the page it came from, the day it was checked and how sure it is; anything from the "
      + "bundled demo catalog says so wherever it appears. Size the build up and the quantities re-count "
      + "themselves. At the store the list regroups by aisle with tap targets you can hit in gloves, and "
      + "logging what you actually paid puts your receipts next to the estimate — after three finished "
      + "builds of a type, the estimates correct themselves. Rank your ideas by profit per hour, put two "
      + "head to head, and send any plan out on a read-only link that keeps your receipts to yourself.",
    status: "live",
    appUrl: "/apps/buildflip-2",
    iconStyle: "mesh",
    hue: [38, 158],
  },
  {
    slug: "search-infrastructure",
    title: "Search Infrastructure",
    tag: "One search endpoint for every app and agent",
    category: "Utilities",
    overview:
      "The web search every other app in this hub calls, so none of them holds a provider or a key. "
      + "A request walks a chain: SearXNG on this machine first, SearXNG on the VPS next, Tavily last — so "
      + "searches are free and private while the laptop is on, keep working from the VPS when it isn't, and "
      + "only reach a paid provider when both self-hosted instances are unreachable. Three typed questions "
      + "come out of it — web, news and research — and every answer has the same five fields whichever "
      + "provider served it: title, URL, description, source and a publication date when the page gave one. "
      + "The part that makes it usable by an agent rather than a person is extraction: ask for it and the top "
      + "results come back with the pages actually read and reduced to text, which is the difference between "
      + "a list of links and something a model can answer from. Identical searches are cached, every caller "
      + "has a per-minute and per-day ceiling, and an endpoint that fails three times in a row is skipped for "
      + "a minute rather than being waited out on every request — which is what stops a sleeping laptop "
      + "adding eight seconds to everything. The console shows the chain as a rail with the path a request "
      + "actually took lit up, the hour-by-hour traffic split into live and cached calls, which app is "
      + "spending the quota, and the plain-English reason any instance is down — including the one everybody "
      + "hits, where SearXNG serves HTML until you add json to its formats list. Agents, crons and other "
      + "repos authenticate with a service key issued here, shown once and stored only as a hash; nothing "
      + "but the server ever holds a provider credential.",
    status: "live",
    appUrl: "/apps/search-infrastructure",
    iconStyle: "orbit",
    hue: [243, 187],
  },
  {
    slug: "queue-247",
    title: "24/7 Queue",
    tag: "The command center for every autonomous AI task",
    category: "AI",
    overview:
      "The central nervous system of the hub: tell Jarvis what you want in plain words and it becomes real "
      + "background work on your own server, still running with the laptop off and the browser closed. Jarvis "
      + "reads which app you mean, picks the agent, decides whether it is a one-off, a scheduled job, a "
      + "recurring task or a standing 24/7 workflow, splits big requests into parts that wait for each other, "
      + "and files them. A worker on the VPS claims each task from Postgres with a lock no second worker can "
      + "take, runs it one bounded step at a time, retries with backoff, and saves everything between steps — "
      + "so a restart, a reboot or a dropped connection only costs the step in flight. The board shows what "
      + "is running right now with real progress, what waits in the queue, what is scheduled, every 24/7 "
      + "workflow, what failed and what needs your yes; open any task for its full log, every run, its "
      + "results and a conversation with Jarvis about it. Agents built in: research that never reports the "
      + "same source twice, MT4 bot discovery that reads EA source for martingale, grid, repainting and "
      + "unsafe code and ranks what it finds, H3 video recreation that cuts an uploaded or linked video into "
      + "shots and writes new H3 prompts with your characters, monitors that alert only on change, and code "
      + "changes handed to Claude Code in its own worktree. Outside websites connect with a key and an API.",
    status: "live",
    appUrl: "/apps/queue-247",
    iconStyle: "pulse",
    hue: [168, 262],
  },
  {
    slug: "gods-army",
    title: "God's Army",
    tag: "Your team sees angels. Their team sees demons.",
    category: "Apps",
    overview:
      "An online arena shooter built for a client, around one mechanic nothing else has: a fighter is "
      + "rendered from the viewer's side. Your own squad reads as angelic — haloed, gold, lit from above — "
      + "and the same fighters read as demons to the other team, horned and burning, frame for frame. Pick "
      + "Jesus and your side sees Him with the two-edged sword; the other side sees Satan. "
      + "Twelve animal fighters, each with one signature ability — a Matrix time-slow that leaves everybody "
      + "but you crawling, a charge that flattens whatever it touches, a dive that surfaces behind you, a "
      + "bat that leaves the floor entirely. Seven maps with a gimmick each, including a closed MegaMart "
      + "where every death in an aisle brings the intercom on: clean up in aisle seven. "
      + "Eight modes, from 3v3 and Capture the Flag to Offer You Can't Refuse, where nobody respawns. Third-person, twin-stick on "
      + "a phone and mouse-and-keyboard on a laptop, with a deploy screen, a radar, floating damage, a kill "
      + "feed and an MVP podium. Bots fight for real, so a shared link is a match in two seconds; rooms over "
      + "Supabase Realtime put actual people in the same arena. A tie does not say Round Draw, it says "
      + "Plot Twist. Everything is earned by playing — no prices, no paywall — and a track you drop in plays "
      + "while you fight without ever leaving your device.",
    status: "live",
    appUrl: "/apps/gods-army",
    iconStyle: "orbit",
    hue: [45, 352],
    noPreview: true,
  },
];

export function getProject(slug: string): CatalogProject | null {
  return PROJECTS.find((p) => p.slug === slug) ?? null;
}

/**
 * Routes that must never be framed as a preview.
 *
 * These are password-gated private workspaces. Framing one would either show a
 * stranger an unlock form on the front of the carousel (ugly and confusing) or,
 * for whoever IS signed in, put their own real data on a public-facing spinning
 * panel. Neither is wanted, so they keep the animated icon instead.
 */
const UNPREVIEWABLE = new Set([
  // The owner's own 3D library; it polls and holds their uploads.
  "3d-assets",
  // Their supplier prices, sample verdicts and what they paid - trade secrets.
  "vendor-sourcing",
  // The owner's home: framing it would show their devices and poll them.
  "jarvis-remote",
  // The owner's live task board; it polls the queue every few seconds.
  "queue-247",
  // The owner's prompting research; the page polls the lab and nudges its agent.
  "h3-experiments",
  "money-agent-studio",
  // Framing it would open a LiveTalking session and an audio graph on this PC.
  "ai-live-studio",
  "workflow-maker",
  "custom-video-swap",
  "video-director",
  // The owner's own music and films; opening it decodes audio and starts WebGL.
  "motion-lab",
  "dashboard",
  "find-my-life",
  "jarvis-remote",
  "profiles",
  "iphone-notes",
  "text-inbox",
  "contradicting",
  "youtube-videos",
  "app-builder",
  "client-review",
  "website-studio",
  "jarvis",
  "projects-timeline",
  "personas-studio",
  "ea-lab",
  "ea-world",
  "trading-studio",
  "financial-bible",
  // Someone's own build plans, their receipts and what they paid. Not something
  // to put on a spinning panel on the front page.
  "buildflip-2",
]);

/**
 * The preview a carousel panel should mount, or null for the animated icon.
 *
 * Deriving this rather than tagging each project means a new app added to the
 * catalog gets a living panel for free, which is the whole point of the
 * catalog being the single source of truth.
 */
export function previewFor(project: CatalogProject): Preview | null {
  if (project.noPreview || UNPREVIEWABLE.has(project.slug)) return null;
  if (project.preview) return project.preview;
  if (project.status !== "live") return null;
  return project.appUrl ? { kind: "live" } : null;
}

/** The URL a "live" or "site" preview loads. */
export function previewUrl(project: CatalogProject, preview: Preview): string | null {
  if (preview.kind === "live") return project.appUrl ?? null;
  if (preview.kind === "site") return preview.url;
  return null;
}
