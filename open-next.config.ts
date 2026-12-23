// How the OpenNext adapter turns `next build` output into a Cloudflare Worker.
//
// Deliberately bare. The adapter's optional overrides are all about caching
// between viewers — an R2 incremental cache, a KV tag cache — and this site
// renders per-viewer behind a sign-in, so there is nothing shared to cache.
// Cross-device state lives in Supabase either way (src/lib/sync/appState.ts).
//
// If a genuinely public, static page is ever added, add the R2 incremental
// cache here and the matching binding in wrangler.jsonc:
//   https://opennext.js.org/cloudflare/caching
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

const config = defineCloudflareConfig();

export default {
  ...config,
  // Cloudflare's Workers Builds does NOT run `npm run cf:build`. Its build
  // command is `npx opennextjs-cloudflare build` (docs/hosting-cloudflare.md,
  // step 2), so `scripts/cf-strip-manifests.mjs` — the step that empties the
  // ~55 KB client-reference manifest Next writes beside every API route —
  // never ran there. Without it the Worker packages at ~70 MiB and Cloudflare
  // rejects the deploy: "Your Worker exceeded the uncompressed size limit of
  // 63.9 MiB [code: 10027]". That is why every pull request's Workers Builds
  // check failed while the build step itself said Success.
  //
  // The adapter shells this command out between `next build` and packaging,
  // which is the one seam the strip has to sit in, so running it here covers
  // every caller instead of only the npm script. `npm run cf:build` passes
  // --skipNextBuild, so this command is not used there and the strip still
  // runs as its own step in cf-build.mjs — the same work either way, never
  // twice in one build.
  buildCommand: "npm run build && node scripts/cf-strip-manifests.mjs",
};
