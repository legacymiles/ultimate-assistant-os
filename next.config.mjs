import { execSync } from "node:child_process";

// Which deploy this is, so the error log can say "this crash is NEW since the
// last deploy" and name the commit that brought it (owner, 2026-12-24: "things
// need to be identified and fixed quickly"). The commit is the useful answer;
// the build time is the fallback, and it changes per deploy too, which is all
// the regression check actually needs. Never allowed to fail a build.
function releaseId() {
  try {
    const sha = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    if (/^[0-9a-f]{7,40}$/.test(sha)) return sha;
  } catch {
    // No git in the build image, or not a checkout — the timestamp below is fine.
  }
  return `t${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_RELEASE: releaseId() },
  // Self-hosting (Coolify, or the laptop): bundles the server and only the
  // node_modules it traces into .next/standalone, so the image needs no
  // node_modules of its own. Vercel ignores it, so this is safe on both.
  output: "standalone",
  // Pin the trace root to this folder. Without it Next walks up looking for
  // lockfiles and picks the highest one it finds — a stray
  // C:\Users\honey\package-lock.json made it choose the home directory, so
  // standalone/server.js came out buried under .next/standalone/AppData/... and
  // `node server.js` had nothing to run. The layout must not depend on where
  // the build happens.
  outputFileTracingRoot: import.meta.dirname,
  // A second dev server or a build sharing .next with a running one corrupts it
  // (EINVAL readlink, then blanket 500s). NEXT_DIST_DIR gives each its own.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Heavy Node-only parsers — keep them out of the webpack bundle.
  serverExternalPackages: ["pdf-parse", "mammoth", "ffmpeg-static"],
  // Music Creator converts saved songs to MP3 with ffmpeg; the binary is not
  // imported, only spawned, so it must be traced into that route explicitly.
  outputFileTracingIncludes: {
    "/api/music-creator/library": ["./node_modules/ffmpeg-static/ffmpeg*"],
    // Jarvis reads the owner's master folder at request time, so those files
    // have to travel with the deployment — nothing imports them, so tracing
    // cannot infer it.
    "/api/jarvis/**": ["./CLAUDE.md", "./aios/**/*.md", "./src/lib/studio/skills/*.md"],
    // The registry's checks and test prompts read the same skill files.
    "/api/video-hub/**": ["./src/lib/studio/skills/*.md"],
    // The Skills Library and In Queue list the committed skills by reading the
    // folders at request time: the owner's mirror in skills/ and the
    // super-board pack in .claude/skills/.
    "/api/skills/scan": ["./skills/*/SKILL.md", "./.claude/skills/*/SKILL.md"],
    "/api/new-jarvis/queue": ["./skills/**/*.md"],
    // The Record extension is zipped up and handed to the browser at request
    // time, so its source has to travel with the deployment too.
    "/api/jarvis/record/extension": ["./extension/jarvis-record/*"],
  },
  // Pod Play Connect is a prebuilt Vite SPA in public/pod-play-connect (rebuild:
  // POD_BASE=/pod-play-connect/ vite build in its repo). Real files are served
  // first; every other path under it falls back to its index.html.
  // Apps merged into a studio home whose old page cannot live in this repo:
  // src/app/apps/ea-world/page.tsx and src/app/apps/ea-lab/ hold uncommitted
  // work on the owner's PC, and a file at either path would block his pull.
  // Exact paths only — /apps/ea-world/replay and /terminals are pages of their
  // own (redirect pages) and must not be swallowed by a wildcard. Temporary,
  // so a browser forgets them the day EA World's real page is committed.
  async redirects() {
    return [
      { source: "/apps/ea-world", destination: "/apps/trading-studio?section=world", permanent: false },
      { source: "/apps/ea-lab", destination: "/apps/trading-studio?section=lab", permanent: false },
    ];
  },
  async rewrites() {
    return [
      { source: "/pod-play-connect", destination: "/pod-play-connect/index.html" },
      { source: "/pod-play-connect/:path*", destination: "/pod-play-connect/index.html" },
    ];
  },
};

export default nextConfig;

// Gives `next dev` the same Cloudflare bindings the deployed Worker has, so a
// binding that is missing shows up here instead of after a deploy. Only runs
// in development; it is a no-op in the build. See docs/hosting-cloudflare.md.
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
initOpenNextCloudflareForDev();
