// The 3D Builds CAD tool, kept on this PC in out/.cad (gitignored: it belongs to
// its publisher, so it is never committed or shared). It is checked before use:
// a tool that changed since it was installed is not run.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CAD_HOME = process.env.CAD_HOME || path.join(HERE, "out", ".cad", "artifact-type");
const SHA = "0ffe5572d9d11f7cb4c75221cc3a7901c48e22c2097881efa61bea7dbb7df976";

export function cadCli(home = CAD_HOME) {
  const cli = path.join(home, "cli.mjs");
  if (!fs.existsSync(cli)) throw new Error("The CAD tool isn't installed on this PC. Ask Claude Code to set up the 3D builder again.");
  if (createHash("sha256").update(fs.readFileSync(cli)).digest("hex") !== SHA) throw new Error("The CAD tool on this PC has changed since it was installed, so it wasn't run. Ask Claude Code to set up the 3D builder again.");
  return cli;
}

export function runCad(args, { cli = cadCli(), minutes = 20 } = {}) {
  return new Promise((ok, fail) => {
    execFile(process.execPath, [cli, ...args], { timeout: minutes * 60_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (e, stdout, stderr) => {
      const errors = `${stdout}\n${stderr}`.split(/\r?\n/).filter((l) => /^(ERROR|FAULT)\b/.test(l));
      if (e || errors.length) return fail(new Error(`The CAD tool stopped: ${(errors[0] || stderr || e?.message || "").slice(0, 300)}`));
      ok(stdout);
    });
  });
}
