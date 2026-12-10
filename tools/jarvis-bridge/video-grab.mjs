// ---------------------------------------------------------------------------
// Getting the video file for a link this PC can see and a server cannot.
//
// Why this exists. The hub's own download routes are all plain `fetch`, because
// the deployed site is a Cloudflare Worker and a Worker runs no programs. That
// is fine for TikTok, X, YouTube and public Facebook posts. It is a dead end
// for anything a network only shows a signed-in person.
//
// Measured 2026-12-09 against the owner's failing link
// (facebook.com/share/r/1MatczN2ou — an 18+ post):
//
//   route                                         result
//   share link, desktop UA                        HTTP 400
//   share link, crawler UA                        302 → story.php, then 200
//   story.php / <profile>/videos/<id> / embed      200, 300-500 KB of app
//     player, desktop + crawler + mobile UAs       shell: title "Facebook",
//                                                  NO og:* tags, no video
//   mbasic + m.facebook.com                        "Log into Facebook"
//   plugins/video/oembed.json                      HTTP 400
//   yt-dlp, no cookies                             "Cannot parse data"
//
// A real browser, same link, same minute: "Log in to view this 18+ content".
// So there was never a keyless route to find — the post is gated, and every
// "try again later" the app showed was never going to come true.
//
// What works is a signed-in session, and this PC is where one can live. The
// cookies come from the bridge's OWN Chromium profile (browser.mjs), which the
// owner signs into once by hand in a window they can watch — never from their
// everyday Chrome, whose cookie store is theirs and is not read here.
//
// yt-dlp does the download because a video on these sites is usually DASH:
// separate audio and video streams that have to be muxed. Intercepting network
// responses in the browser hands back fragments, not a playable file.
// ---------------------------------------------------------------------------

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

import { cookiesTxtFor } from "./browser.mjs";

/** Pinned to the same release the hub's own ytdlp.ts uses. */
const RELEASE = process.env.YTDLP_VERSION || "2026.08.19";
const RELEASE_BASE = `https://github.com/yt-dlp/yt-dlp/releases/download/${RELEASE}`;
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const CACHE = path.join(HERE, "out", "yt-dlp");

/** 500 MB — the same ceiling the hub's upload accepts (stuck.ts UPLOAD_MAX_BYTES). */
export const MAX_BYTES = 500 * 1024 * 1024;

/**
 * The sites where a saved sign-in is the difference between a video and a
 * dead end, and the cookie domains each one needs.
 */
export const SITE_COOKIES = {
  facebook: [".facebook.com", "facebook.com", ".fb.watch"],
  instagram: [".instagram.com", "instagram.com"],
  youtube: [".youtube.com", "youtube.com", ".google.com"],
  tiktok: [".tiktok.com", "tiktok.com"],
  x: [".x.com", "x.com", ".twitter.com", "twitter.com"],
};

/** Which of those sites a link belongs to, or null for everything else. */
export function siteOf(url) {
  let host;
  try {
    host = new URL(String(url)).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (/(^|\.)(facebook\.com|fb\.watch|fb\.me)$/.test(host)) return "facebook";
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return "youtube";
  if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok";
  if (/(^|\.)(x\.com|twitter\.com)$/.test(host)) return "x";
  return null;
}

function run(file, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stdout: String(stdout), stderr: String(stderr) }));
      else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

async function works(file) {
  try {
    await run(file, ["--version"], 30_000);
    return true;
  } catch {
    return false;
  }
}

function assetName() {
  if (process.platform === "win32") return "yt-dlp.exe";
  if (process.platform === "darwin") return "yt-dlp_macos";
  if (process.platform === "linux") return process.arch === "arm64" ? "yt-dlp_linux_aarch64" : "yt-dlp_linux";
  return null;
}

/**
 * The pinned release, downloaded once into out/ and SHA-256 checked against
 * the release's own SHA2-256SUMS before it is ever run. A 40 MB binary off the
 * internet that nobody checksummed is not something to hand a shell.
 */
async function downloadRelease(asset) {
  const target = path.join(CACHE, RELEASE, asset);
  try {
    await fs.access(target);
    return target;
  } catch {
    // Not cached yet.
  }
  const sums = await fetch(`${RELEASE_BASE}/SHA2-256SUMS`, { signal: AbortSignal.timeout(30_000) });
  if (!sums.ok) throw new Error(`Couldn't read yt-dlp's checksums (${sums.status}).`);
  const expected = (await sums.text())
    .split("\n")
    .map((l) => l.trim().split(/\s+/))
    .find(([, name]) => name === asset)?.[0];
  if (!expected) throw new Error(`yt-dlp ${RELEASE} has no checksum for ${asset}.`);
  const res = await fetch(`${RELEASE_BASE}/${asset}`, { signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`Couldn't download yt-dlp (${res.status}).`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== expected) {
    throw new Error("The downloaded yt-dlp failed its checksum, so it was not run.");
  }
  await fs.mkdir(path.dirname(target), { recursive: true });
  const partial = `${target}.${process.pid}.part`;
  await fs.writeFile(partial, bytes, { mode: 0o755 });
  await fs.rename(partial, target).catch(() => fs.unlink(partial).catch(() => undefined));
  return target;
}

let resolving = null;

/** The yt-dlp to run: YTDLP_PATH, one on PATH, else the pinned release. */
export function ytDlpBinary() {
  if (!resolving) {
    resolving = (async () => {
      const explicit = process.env.YTDLP_PATH;
      if (explicit) {
        if (await works(explicit)) return explicit;
        throw new Error(`YTDLP_PATH is set to ${explicit}, but that doesn't run.`);
      }
      if (await works("yt-dlp")) return "yt-dlp";
      const asset = assetName();
      if (!asset) throw new Error(`No yt-dlp build for ${process.platform}/${process.arch}.`);
      return downloadRelease(asset);
    })();
    resolving.catch(() => (resolving = null));
  }
  return resolving;
}

/**
 * One file with H.264 in MP4 where the site offers it (what Facebook,
 * Instagram, TikTok and X serve), falling back to anything playable. Same
 * ladder as the hub's ytdlp.ts, so a PC download and a server download are the
 * same file.
 */
const FORMAT = [
  "b[ext=mp4][vcodec^=avc1][height<=1080]",
  "bv*[ext=mp4][vcodec^=avc1][height<=1080]+ba[ext=m4a]",
  "b[ext=mp4][height<=1080]",
  "bv*[height<=1080]+ba",
  "b[ext=mp4]",
  "b",
].join("/");

/** yt-dlp saying, in its own words, that the site wants a signed-in session. */
const LOGIN_HINT =
  /sign in|log ?in|login|cookies|confirm you.?re not a bot|private|age.?restricted|restricted video|not available|registered users|cannot parse data|no video formats|unable to extract/i;

/**
 * Why it failed, in words the owner can act on — and `needsLogin` when the
 * next step is signing in rather than trying again.
 */
export function explainFailure(stderr, message, haveCookies, site) {
  const line = String(stderr ?? "")
    .split("\n")
    .reverse()
    .find((l) => l.includes("ERROR")) ?? String(message ?? "");
  const clean = line
    .replace(/^.*?ERROR:\s*/, "")
    .replace(/\[[^\]]+\]\s*[\w-]+:\s*/, "")
    .replace(/;\s*please report this issue[\s\S]*$/i, "")
    .trim();
  const walled = LOGIN_HINT.test(clean);
  if (walled && !haveCookies) {
    const where = site ? site[0].toUpperCase() + site.slice(1) : "that site";
    return {
      needsLogin: true,
      error: `${where} only shows this to a signed-in account, and the Jarvis browser on this PC isn't signed in to it yet. Open it once, sign in, and try again.`,
    };
  }
  if (walled) {
    const where = site ? site[0].toUpperCase() + site.slice(1) : "That site";
    return {
      needsLogin: true,
      error: `${where} still wouldn't hand it over with the signed-in session on this PC. It may be deleted, or for a narrower audience than this account — or the account needs its age confirmed.`,
    };
  }
  return { needsLogin: false, error: (clean || "yt-dlp failed.").slice(0, 300) };
}

/**
 * The video file for a link, downloaded on this PC with whatever session the
 * bridge's browser profile holds for that site.
 *
 * Returns the bytes base64-encoded, because this travels back to the page as
 * JSON over 127.0.0.1 and the page hands it to the hub's existing upload.
 */
export async function grabVideo({ url, profileDir, maxBytes = MAX_BYTES, timeoutMs = 300_000 } = {}) {
  const link = String(url ?? "").trim();
  if (!/^https?:\/\//i.test(link)) throw Object.assign(new Error("Give a full http(s) link to the post."), { status: 400 });
  const cap = Math.min(Number(maxBytes) || MAX_BYTES, MAX_BYTES);

  const bin = await ytDlpBinary();
  const site = siteOf(link);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "jarvis-grab-"));
  try {
    const args = [
      "--no-playlist",
      "--no-warnings",
      "--no-progress",
      "--no-mtime",
      "--socket-timeout", "20",
      "--retries", "2",
      "--max-filesize", String(cap),
      "--match-filter", "!is_live",
      // YouTube's player needs a JavaScript runtime; this process already is one.
      "--js-runtimes", `node:${process.execPath}`,
      "-f", FORMAT,
      "--merge-output-format", "mp4",
      "-o", path.join(dir, "video.%(ext)s"),
      "--print",
      "after_move:%(.{title,description,uploader,duration,thumbnail,width,height,ext,filepath,track,artist,view_count,like_count,timestamp})j",
    ];

    // The signed-in session, out of the bridge's own browser profile.
    let haveCookies = false;
    if (site) {
      const txt = await cookiesTxtFor({ profileDir, domains: SITE_COOKIES[site] }).catch(() => null);
      if (txt && /\t/.test(txt)) {
        const file = path.join(dir, "cookies.txt");
        await fs.writeFile(file, txt, { mode: 0o600 });
        args.push("--cookies", file);
        haveCookies = true;
      }
    }
    args.push(link);

    let stdout;
    try {
      ({ stdout } = await run(bin, args, timeoutMs));
    } catch (err) {
      if (err?.killed) throw Object.assign(new Error("yt-dlp took too long on that link."), { status: 504 });
      const { error, needsLogin } = explainFailure(err?.stderr, err?.message, haveCookies, site);
      throw Object.assign(new Error(error), { status: 422, needsLogin, site: site ?? undefined });
    }

    const info = JSON.parse(stdout.trim().split("\n").pop() || "{}");
    const file = String(info.filepath ?? "");
    if (!file) throw Object.assign(new Error(`yt-dlp produced no file — the video may be over ${Math.round(cap / 1024 / 1024)} MB.`), { status: 422 });
    const bytes = await fs.readFile(file);
    if (bytes.length > cap) throw Object.assign(new Error(`That video is ${Math.round(bytes.length / 1024 / 1024)} MB, over the ${Math.round(cap / 1024 / 1024)} MB limit.`), { status: 413 });
    const ext = String(info.ext ?? path.extname(file).slice(1)).toLowerCase();
    return {
      site: site ?? "web",
      signedIn: haveCookies,
      contentType: ext === "webm" ? "video/webm" : ext === "mov" ? "video/quicktime" : "video/mp4",
      ext: ext || "mp4",
      size: bytes.length,
      title: String(info.title ?? ""),
      caption: String(info.description ?? ""),
      author: String(info.uploader ?? ""),
      durationSec: Number(info.duration) || null,
      width: Number(info.width) || null,
      height: Number(info.height) || null,
      thumbnailUrl: typeof info.thumbnail === "string" ? info.thumbnail : null,
      video: bytes.toString("base64"),
    };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export const __test = { siteOf, explainFailure, FORMAT };
