import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // A second dev server or a build sharing .next with a running one corrupts it
  // (EINVAL readlink, then blanket 500s). NEXT_DIST_DIR gives each its own.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Heavy Node-only parsers — keep them out of the webpack bundle.
  serverExternalPackages: ["pdf-parse", "mammoth"],
  // Without this, Next walks upward looking for a workspace root, finds the
  // node_modules/package.json in C:\Users\honey, and traces the WHOLE HOME
  // DIRECTORY into .next/standalone — including .claude\.credentials.json and
  // every backup copy of this project. Pin tracing to this folder.
  outputFileTracingRoot: projectRoot,
  // Self-hosted builds emit .next/standalone/server.js with only the traced
  // production dependencies, so the box needs no devDependencies at run
  // time. Opt-in, so the Vercel build path is untouched.
  output: process.env.NEXT_STANDALONE === "1" ? "standalone" : undefined,
};

export default nextConfig;
