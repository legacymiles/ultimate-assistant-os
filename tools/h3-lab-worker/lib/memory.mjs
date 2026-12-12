// ---------------------------------------------------------------------------
// Memory on this PC, and what it means for a MiniMax H3 render.
//
// Why this exists (measured 2026-12-10): every H3 render that failed that day
// died within seconds of Windows logging "low virtual memory" (System log,
// Resource-Exhaustion-Detector, event 2004). Not VRAM, not physical RAM: the
// COMMIT limit (RAM + page file, 55.7 GB here). WanGP holds ~10 GB of commit
// mid-render and more at decode, and the dev servers, `wrangler dev` and
// `next build` runs from other sessions take the rest. When an allocation
// fails, WanGP reports a bare MemoryError, whose message is '' — hence the
// "please check your terminal … ''" failures with nothing in the log.
//
// So: check commit before a render, refuse in plain words when there is not
// enough, and after a failure say whether Windows ran out of memory during it.
// ---------------------------------------------------------------------------

import { run } from "./proc.mjs";

const GB = 1024 ** 3;

/**
 * Commit (GB) a render of `frames` frames needs free when it starts, on top of
 * what is already used. Measured 2026-12-10 (832x480, 4 steps, profile 5): WanGP's
 * own commit peaked at 8.5 GB for 124 frames (5 s) and 11.1 GB for 243 frames
 * (10 s) → PEAK_BASE + frames * PER_FRAME. Both renders finished with 7.9-8.8 GB
 * of commit still free; every failure that day hit ~0. Overridable with
 * H3LAB_MIN_FREE_GB.
 */
export const PEAK_BASE_GB = 6;
export const PER_FRAME_GB = 0.021;
export const MARGIN_GB = 2;

/**
 * `heldGB` = what WanGP already holds (it is already out of the free figure),
 * so only the growth from there to its peak still has to fit.
 */
export function commitNeededGB(frames, override, heldGB = 0) {
  const o = Number(override);
  if (Number.isFinite(o) && o > 0) return o;
  const f = Number.isFinite(Number(frames)) && Number(frames) > 0 ? Number(frames) : 121;
  const held = Number.isFinite(Number(heldGB)) && Number(heldGB) > 0 ? Number(heldGB) : 0;
  const growth = Math.max(0, PEAK_BASE_GB + f * PER_FRAME_GB - held);
  return Math.round((growth + MARGIN_GB) * 10) / 10;
}

/** WanGP's own commit (GB) in a snapshot taken without exceptPid; 0 when it is not running. */
export function wangpHeldGB(snap) {
  return (snap?.top ?? []).filter((p) => /^WanGP/.test(p.what)).reduce((a, p) => a + p.gb, 0);
}

/** { commitFreeGB, commitTotalGB, ramFreeGB, ramTotalGB, top: [{ name, pid, gb, what }] } or null off Windows / on failure. */
export async function memorySnapshot({ exceptPid } = {}) {
  if (process.platform !== "win32") return null;
  const ps = [
    "$os = Get-CimInstance Win32_OperatingSystem",
    "'OS|' + $os.FreeVirtualMemory + '|' + $os.TotalVirtualMemorySize + '|' + $os.FreePhysicalMemory + '|' + $os.TotalVisibleMemorySize",
    "$cim = @{}; Get-CimInstance Win32_Process | ForEach-Object { $cim[[int]$_.ProcessId] = $_.CommandLine }",
    "Get-Process | Sort-Object PrivateMemorySize64 -Descending | Select-Object -First 8 | ForEach-Object { 'P|' + $_.Id + '|' + $_.ProcessName + '|' + $_.PrivateMemorySize64 + '|' + (($cim[$_.Id] + '') -replace '[\\r\\n|]', ' ') }",
  ].join("; ");
  const r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { timeoutMs: 30_000 });
  if (!r.ok) return null;
  return parseSnapshot(r.stdout.toString(), exceptPid);
}

/** Pure: the PowerShell lines above → a snapshot. Exported for tests. */
export function parseSnapshot(text, exceptPid) {
  let snap = null;
  const top = [];
  for (const line of String(text).split(/\r?\n/)) {
    const parts = line.trim().split("|");
    if (parts[0] === "OS" && parts.length >= 5) {
      const [freeV, totV, freeP, totP] = parts.slice(1, 5).map(Number); // KB
      snap = {
        commitFreeGB: round1((freeV * 1024) / GB),
        commitTotalGB: round1((totV * 1024) / GB),
        ramFreeGB: round1((freeP * 1024) / GB),
        ramTotalGB: round1((totP * 1024) / GB),
      };
    } else if (parts[0] === "P" && parts.length >= 4) {
      const pid = Number(parts[1]);
      if (exceptPid && pid === exceptPid) continue;
      top.push({ pid, name: parts[2], gb: round1(Number(parts[3]) / GB), what: describe(parts[2], parts.slice(4).join("|")) });
    }
  }
  return snap ? { ...snap, top } : null;
}

const round1 = (n) => Math.round(n * 10) / 10;

/** A process in words a person recognises: "next dev (C:\dev\jarvis-plugins-studios)". */
export function describe(name, cmd = "") {
  const c = String(cmd);
  const where = /([A-Z]:\\[^"\s]*?)\\node_modules\\/i.exec(c)?.[1] ?? "";
  const at = where ? ` (${where})` : "";
  if (/wgp\.py/i.test(c)) return `WanGP${/--mcp\b/.test(c) ? " render server" : ""}`;
  if (/next[\\/]dist[\\/]bin[\\/]next"?\s+build|next"?\s+build/i.test(c)) return `next build${at}`;
  if (/jest-worker|processChild/i.test(c)) return `next build worker${at}`;
  if (/start-server\.js|next[\\/]dist[\\/]bin[\\/]next"?\s+dev/i.test(c)) return `next dev server${at}`;
  if (/wrangler.*\bdev\b/i.test(c)) return `wrangler dev${at}`;
  if (/wrangler.*\btail\b/i.test(c)) return `wrangler tail${at}`;
  if (/workerd/i.test(c) || /^workerd$/i.test(name)) return `workerd (wrangler dev)${at}`;
  if (/esbuild/i.test(name)) return `esbuild${at}`;
  if (/vitest/i.test(c)) return `vitest${at}`;
  return name;
}

/** "next dev server (C:\dev\x) 4.1 GB, …" — the top `n` other users of memory. */
export function topUsersLine(snap, n = 4) {
  return (snap?.top ?? [])
    .filter((p) => !/^WanGP/.test(p.what))
    .slice(0, n)
    .map((p) => `${p.what} [pid ${p.pid}] ${p.gb} GB`)
    .join(", ");
}

/**
 * Pure: is there room to render? Returns null when there is, otherwise the
 * plain-English refusal.
 */
export function refusal(snap, frames, override) {
  if (!snap) return null; // cannot tell; do not block on a measurement failure
  const need = commitNeededGB(frames, override, wangpHeldGB(snap));
  if (snap.commitFreeGB >= need) return null;
  const secs = Number(frames) > 0 ? ` (${Math.round((Number(frames) - 1) / 24)} s)` : "";
  const who = topUsersLine(snap);
  return (
    `Not enough free memory to render this clip safely: Windows has ${snap.commitFreeGB} GB of memory left to hand out ` +
    `(RAM + page file, of ${snap.commitTotalGB} GB), and a ${frames}-frame H3 render${secs} needs about ${need} GB more. ` +
    `Renders started like this die partway with an empty WanGP error. ` +
    (who ? `Biggest users right now: ${who}. ` : "") +
    "Close a dev server or wait for a build to finish, then retry."
  );
}

/**
 * Windows' own record of running out of commit: Resource-Exhaustion-Detector
 * event 2004 in the System log since `since`. [{ at: Date, text }] or [] / null.
 */
export async function lowMemoryEvents(since) {
  if (process.platform !== "win32") return null;
  const iso = new Date(since).toISOString();
  const ps =
    `Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Resource-Exhaustion-Detector'; Id=2004; StartTime=[datetime]'${iso}'} -ErrorAction SilentlyContinue | ` +
    "ForEach-Object { $_.TimeCreated.ToUniversalTime().ToString('o') + '|' + ($_.Message -replace '[\\r\\n]+', ' ') }";
  const r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { timeoutMs: 30_000 });
  if (!r.ok && !r.stdout.length) return [];
  return r.stdout
    .toString()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const bar = l.indexOf("|");
      return { at: new Date(l.slice(0, bar)), text: l.slice(bar + 1) };
    })
    .sort((a, b) => a.at - b.at); // Get-WinEvent lists newest first
}

/** Pure: "python.exe (3540) consumed 10255122432 bytes, …" → "python.exe 10.3 GB, node.exe 5.3 GB, …". */
export function eventCulprits(text) {
  const out = [];
  for (const m of String(text).matchAll(/(?:and )?([\w.-][\w .-]*?\.exe) \((\d+)\) consumed (\d+) bytes/g)) {
    out.push(`${m[1].trim()} [pid ${m[2]}] ${round1(Number(m[3]) / GB)} GB`);
  }
  return out.join(", ");
}

// ----- WanGP's console ---------------------------------------------------------

/**
 * Pure: the last Python traceback in a stretch of WanGP's console output, as
 * { exception, where, tail } — `exception` is the final "SomeError: message"
 * line (MemoryError alone when the message is empty), `where` the last
 * `File "…", line N, in fn` frame, `tail` the last lines of the traceback. null when
 * there is no traceback.
 */
export function lastTraceback(text) {
  const lines = String(text).replace(/\r(?!\n)/g, "\n").split(/\r?\n/);
  let start = -1;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (/^\s*Traceback \(most recent call last\):/.test(lines[i])) {
      start = i;
      break;
    }
  }
  if (start < 0) return null;
  const block = [];
  for (let i = start; i < lines.length; i += 1) {
    const l = lines[i];
    if (i > start && /^\S/.test(l)) {
      block.push(l);
      // An exception line ends the traceback unless chained ("During handling…").
      if (!/^(During handling|The above exception)/.test(l) && !/^Traceback/.test(l)) break;
    } else {
      block.push(l);
    }
  }
  const frames = block.filter((l) => /^\s*File "/.test(l));
  const exception = [...block].reverse().find((l) => /^[A-Za-z_][\w.]*(Error|Exception|Interrupt|Exit)\b/.test(l.trim()))?.trim() ?? block[block.length - 1]?.trim() ?? "";
  return {
    exception,
    where: frames.length ? frames[frames.length - 1].trim() : "",
    tail: block.slice(-8).join("\n"),
  };
}

/** Pure: does this failure look like running out of RAM/commit rather than a bad prompt? */
export function looksLikeMemory(message, tb) {
  const s = `${message ?? ""}\n${tb?.exception ?? ""}`;
  return (
    /MemoryError|not enough memory|DefaultCPUAllocator|out of memory|paging file is too small|error return without exception set|Cannot allocate memory|unsufficient RAM/i.test(s) ||
    /encountered an error.*''\s*"?$/i.test(String(message ?? "").trim())
  );
}
