// ---------------------------------------------------------------------------
// Every place any app SAVES something, and whether Websites reads it.
//
// The types.ts scan in check-websites.mjs catches a new address field. It cannot
// see an app that keeps addresses somewhere else, which is how Trading Studio,
// AI Rankings and Profiles were each found by the owner instead of by the build.
//
// docs/apps records already list every saved key, table and server document of
// every app, and check:records keeps that list true. So the rule is simply:
// each one is named here. A new app, or a new store in an old one, fails the
// build until somebody says which side it is on.
// ---------------------------------------------------------------------------

/** Read by the library, and where. */
export const READ = {
  "ai-rankings:v2": "saved.ts (your own tools)",
  "src/lib/ai-rankings/boardServer.ts": "/api/websites (every model on the board)",
  "app-builder:v1": "saved.ts (live, code, redesign source)",
  "bible:v1": "saved.ts (suppliers)",
  "jarvis-bills:v1": "bills.ts",
  "jarvis:toolkit:v1": "saved.ts",
  "money-agents:v1": "money.ts",
  "money-deals:v1": "saved.ts (Deal Scout sources you added)",
  "profiles:v1": "saved.ts (every page, never secrets)",
  "src/lib/profiles/server/read.ts": "saved.ts",
  "recall:v1": "collect.ts (folders)",
  "social-personas:v1": "personas.ts",
  "src/lib/social-personas/types.ts": "personas.ts",
  "src/lib/client-review/store.ts": "/api/websites (client sites)",
  "src/lib/vendor-sourcing/server/store.ts": "/api/websites (suppliers and their product pages)",
  queue_apps: "/api/websites (connected apps)",
  jarvis_memories: "/api/websites (memory)",
  app_state: "the synced copy of the keys above",
};

/** Not read, grouped by why. Disagree with a reason? Move the name up and wire it. */
export const SKIPPED = {
  "Videos, posts and clips you saved: things to watch, not sites": [
    "youtube-videos:v1", "viral-studio:v1", "dances:v1", "video-director:reverse:v1",
    "src/lib/dances/daily.ts", "src/lib/video-director/server/store.ts",
    // Motion Lab: a song, its measurements and the 3D film built from it. The
    // only address it ever holds is where its own MP4 is stored.
    "motion-lab:v1", "src/lib/motion-lab/server/store.ts",
    // Motion Lab's Idea Bank: the worlds it has made (concept axes, song name,
    // a thumbnail). No addresses at all.
    "motion-lab:bank:v1",
    "motion-lab:demo-world:v1", "motion-lab:mix:v1", "motion-lab:tap-hint:v1",
    // Jarvis Router's last scan of the PC: model file names, sizes and disk
    // paths, so a phone can see them. No web addresses.
    "src/lib/new-jarvis/server/inventoryStore.ts",
    // Content Creator Studio's row-shaped half. A post's `url` is where that
    // video lives on TikTok or Instagram — a thing the persona published, not a
    // site the owner saved. The addresses the library DOES want from this app
    // are the persona's own account pages, and those stay in the board blob,
    // which social-personas/types.ts already classifies as a source.
    "persona_posts", "persona_drafts", "persona_draft_variants", "persona_assets", "persona_samples",
    // Downloads waiting for the owner's PC. The address is the post the video
    // is being fetched from, and the job is deleted a week after it finishes —
    // a thing to watch, not a site they saved.
    "src/lib/social-import/server/downloadQueueStore.ts",
    // 3D Assets: machines, their pictures, parts lists and GLBs. The only
    // addresses are its own file links and a CAD artifact link; "used in" is
    // free text the owner types, not a site to keep.
    "src/lib/three-d-assets/server/store.ts",
  ],
  "Search results and listings, not something you saved": [
    "dump-finder:v1", "friends-night-out:v1", "buildflip-2:prefs:v1", "search_cache", "search_usage",
  ],
  "Recipes: a source link belongs to the recipe": [
    "cookbooks", "recipes", "cookbook_saves", "cookbook_shares", "grocery_handoffs",
    "shopping_lists", "shopping_list_items", "cook-connect:personal:v1", "cook-connect:staples:v1",
  ],
  "Pictures, video, audio and design work": [
    "dtf-studio:bag:v1", "dtf-studio:draft:v1", "dtf_assets", "dtf_orders", "dtf_projects", "dtf_settings",
    // DTF Create: shirt styles (14 look traits + inks) and drawn designs with their
    // versions. Pictures are asset ids; there is no address field anywhere in them.
    "src/lib/dtf/server/create.ts",
    "inspire:builder:v1", "inspire_collections", "inspire_images", "inspire_library", "inspire_usage",
    "styleprint_drafts", "styleprint_favorites", "styleprint_follows", "styleprint_generations",
    "styleprint_refs", "styleprint_reports", "styleprint_usage", "styleprints",
    "mv-create:v1", "mv-handoff:v1", "mv-my-styles:v1", "mv-presets:v1", "seedance-chat:v1", "seedance-studio:v3",
    "music-classified:v1", "src/lib/dance-studio/server/library.ts",
    "src/lib/mp3-download/server/bridge.ts",
    "src/lib/studio/server/cardVersions.ts",
  ],
  "Projects Timeline: notes and files, no address field": [
    "projects-timeline:v1", "projects", "versions", "features", "files", "knowledge_entries",
    "src/lib/timeline/records.ts",
    // Self-Improving Apps keeps the owner's decisions, the ideas they typed and
    // the chat about them. The improvements themselves are recomputed from the
    // record and log files on every load, so nothing with an address is stored.
    "src/lib/self-improving/server/store.ts",
  ],
  "Money records: no web address": [
    "finance_accounts", "finance_alerts", "finance_bill_payments", "finance_bills",
    "finance_connections", "finance_settings", "finance_txns",
  ],
  "Games, profiles of players and social rows: no web address": [
    "baby-no-scroll:city:v1", "baby-no-scroll:kid:v1", "baby-no-scroll:music:v1",
    "baby-no-scroll:progress:v1", "baby-no-scroll:v1", "cook-connect:fx-level:v1",
    "game-play-design-styling:v1", "gods-army:v1", "gods_army_players", "chess_games", "spades_games",
    "match_players", "matches", "groups", "group_members", "follows", "messages", "profiles", "activity",
    "favorite_cities", "favorite_dishes", "favorite_restaurants", "featured_slots",
    "fno_areas", "fno_places", "fno_place_stats", "name",
    "src/lib/game-creator/store.ts", "src/lib/game-studio/server/store.ts",
  ],
  "A waiting room: what is kept moves into a store the library already reads": [
    // Forms chat intake. A detail the chat offers sits here only until the
    // owner presses Keep it or Not that. Keep it writes it into `profiles:v1`,
    // which the library DOES read, so an address typed into the chat reaches
    // the library the moment it is accepted; Not that forgets it. Wiring this
    // store in as well would list an address the owner has not accepted yet.
    "forms-intake:v1",
    // AI Rankings' AI News feed. Every address in here is a model page the
    // weekly round-up MENTIONED, cached with the video it came from, not
    // something the owner saved. The moment one is added to the board it is in
    // `boardServer.ts`, which the library already reads; the rest sit as "Your
    // call" and listing them would fill the library with links nobody kept.
    "src/lib/ai-rankings/channelServer.ts",
  ],
  "Settings, queues, keys and machine plumbing": [
<<<<<<< HEAD
    // Drive backup: which Google accounts are connected and the ledger of what
    // each drive holds (names + fingerprints). No web addresses.
    "drive-backup-accounts:v1",
=======
    // Images & Videos: "ask me later" ticks, ids of photos still being sorted, and
    // Drive space held for uploads in progress. No addresses.
    "iv-drive-later:v1", "iv-faces-asked:v1", "iv-sort-loose:v1", "iv-who-later:v1", "media_drive_holds",
>>>>>>> origin/main
    "ai-live-studio:v1", "ai-live-studio:perf:v1", "ea-world:v1", "h3lab:v1", "timeline-lab:model:v1",
    "jarvis-camera-watch:v1", "jarvis-ideas:v1", "jarvis-inbox-had:v1", "jarvis-launcher:v1",
    "jarvis-onboarding:v1", "jarvis-profile:v1", "jarvis-said:v1", "jarvis-share-up-skip:v1",
    "jarvis-watches:v1", "jarvis-widgets:v1", "skills", "search_api_keys", "api_failures",
    "src/app/api/jarvis/call/webhook/route.ts", "src/components/h3-lab/lab/sections/Connection.tsx",
    "src/components/h3-lab/lab/useLab.ts", "src/lib/h3-lab/api.ts", "src/lib/h3-lab/server/store.ts",
    "src/lib/client-review/push.ts",
    "src/lib/find-my-life/server/store.ts", "src/lib/iphone-notes/server/store.ts",
    "src/lib/text-inbox/server/store.ts", "src/lib/jarvis/record/inbox.ts",
    "src/lib/new-jarvis/server/agentsStore.ts", "src/lib/new-jarvis/server/requestsStore.ts",
    "src/lib/realtime-agent/server/faceStore.ts", "src/lib/realtime-agent/server/geminiStore.ts",
    "src/lib/realtime-agent/server/geminiUsage.ts", "src/lib/realtime-agent/server/keyStore.ts",
    "src/lib/realtime-agent/server/minutesStore.ts", "src/lib/realtime-agent/server/voiceStore.ts",
    "src/lib/site-errors/store.ts", "src/lib/social-personas/server/connectors.ts",
    // Self-Improving Apps: which improvements the owner accepted or denied, the
    // ideas they typed, and the chat. Its only links are this hub's own routes.
    "src/lib/self-improving/server/store.ts",
    // Holds one mark per account: when the blob-to-tables import last ran and
    // how many rows it wrote. Counts and a timestamp, no addresses.
    "src/lib/social-personas/server/importBlob.ts",
    "src/lib/social-personas/server/platformKeys.ts", "src/lib/social-personas/server/queue.ts",
    // Jarvis Remote: devices, rooms, keys and pictures. It keeps no web addresses.
    "src/lib/jarvis-remote/server/store.ts", "server_docs",
    // The Router's last scan of the owner's PC, kept so their phone can see it:
    // file names, sizes and paths on their own disk, never a web address.
    "src/lib/new-jarvis/server/inventoryStore.ts",
  ],
};

/** Names of every store the app records know about. */
export function storesIn(records) {
  const out = new Set();
  for (const app of Object.values(records)) {
    for (const field of ["savedKeys", "tables", "serverDocs"]) {
      for (const s of app.code?.[field] ?? []) out.add(typeof s === "string" ? s : s.what ?? s.name ?? s.table);
    }
  }
  return out;
}
