// Finding ffmpeg. The helper runs as a Windows service, and a service does not
// see what was installed for one person's login: winget puts ffmpeg on the
// owner's own PATH only, so every clip came back "couldn't be read" from the
// live site while the same code worked from a terminal. Its folder also has the
// version in its name, so a fixed path would break on the next update.
//
// Import this FIRST: the other files read FFMPEG_PATH as they load.
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

/** The folder ffmpeg and ffprobe are both in, or null. PATH wins; then the places installers use, newest version first. */
export function ffmpegDir(env = process.env, home = homedir(), has = existsSync, list = readdirSync) {
  const exe = (n) => (process.platform === "win32" ? `${n}.exe` : n);
  const both = (dir) => !!dir && has(join(dir, exe("ffmpeg"))) && has(join(dir, exe("ffprobe")));
  const inside = (dir, re) => {
    try {
      return list(dir).filter((n) => re.test(n)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map((n) => join(dir, n));
    } catch {
      return []; // no such folder: this installer was never used here
    }
  };
  const winget = join(home, "AppData", "Local", "Microsoft", "WinGet");
  const dirs = [
    ...String(env.PATH ?? env.Path ?? "").split(delimiter),
    ...inside(join(winget, "Packages"), /ffmpeg/i).flatMap((p) => inside(p, /^ffmpeg/i)).map((p) => join(p, "bin")),
    join(winget, "Links"),
    join(home, "scoop", "shims"),
    "C:\\ProgramData\\chocolatey\\bin",
    "C:\\ffmpeg\\bin",
    "C:\\Program Files\\ffmpeg\\bin",
  ];
  return dirs.find(both) ?? null;
}

/** Point everything the helper starts at it. A path set by hand is left alone. */
export function useFfmpeg(env = process.env, dir = ffmpegDir(env)) {
  if (!dir) return null;
  const exe = process.platform === "win32" ? ".exe" : "";
  env.FFMPEG_PATH ||= join(dir, `ffmpeg${exe}`);
  env.FFPROBE_PATH ||= join(dir, `ffprobe${exe}`);
  // yt-dlp and the Python side also call it by its bare name.
  const key = Object.keys(env).find((k) => k.toLowerCase() === "path") ?? "PATH";
  if (!String(env[key] ?? "").split(delimiter).includes(dir)) env[key] = [env[key], dir].filter(Boolean).join(delimiter);
  return dir;
}

useFfmpeg();
