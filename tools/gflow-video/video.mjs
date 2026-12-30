#!/usr/bin/env node
// ---------------------------------------------------------------------------
// gflow video — free Veo 3.1 Lite / Omni Flash clips on Google Flow's daily
// credits, across as many Google accounts as you add.
//
//   node video.mjs add-account            sign a (separate!) Gmail in, by hand
//   node video.mjs accounts               every account, its credits, its profile
//   node video.mjs quota                  clips left today, offline and instant
//   node video.mjs status                 really check each account is signed in
//   node video.mjs popup                  open the accounts popup
//   node video.mjs make "<prompt>"        make clips; moves account to account
//   node video.mjs recon [account]        dump Flow's video screen, to fix selectors
//
// The twin of tools/jarvis-flow (gflow image). Its own accounts, its own
// profiles, its own ledger, its own port — so pictures and videos never spend
// each other's limits and never fight over a browser.
// ---------------------------------------------------------------------------

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { FREE_DAILY, MODELS, clipsLeft, summary } from "./video-quota.mjs";
import { makeClips } from "./video-run.mjs";
import { close, openContext, openFlow, readEmail, showSignin, signedIn, verifySignedIn } from "./video-profile.mjs";
import { rightsDialogOpen, startUpload } from "../jarvis-flow/flow-draw.mjs";
import { refToFile } from "../jarvis-flow/flow-refs.mjs";
import { openVideoComposer, recon } from "./video-draw.mjs";
import { BASE, PORT, openPopup } from "./video-notify.mjs";
import { HOME, ROSTER_PATH, addAccount, clearNeedAccount, loadAccounts, profileDir, removeAccount, updateAccount } from "./video-store.mjs";

const out = (s = "") => process.stdout.write(`${s}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** An account by id, email, label or 1-based number. */
function findAccount(key) {
  const list = loadAccounts();
  if (!key) return list[0] ?? null;
  const k = String(key).toLowerCase();
  const n = Number(key);
  if (Number.isInteger(n) && n >= 1 && n <= list.length) return list[n - 1];
  return list.find((a) => a.id === key || a.email.toLowerCase() === k || a.label.toLowerCase() === k) ?? null;
}

/**
 * Make sure the popup has a server to talk to.
 *
 * If `video-serve.mjs` is already running, use it. Otherwise run the same
 * server inside this process for as long as this command lives — so the popup
 * works from a Claude Code session with nothing else started.
 */
let embedded = null;
async function ensureServer() {
  try {
    const r = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(1500) });
    if (r.ok) return { how: "running" };
  } catch {
    /* not running */
  }
  try {
    const mod = await import("./video-serve.mjs");
    embedded = mod;
    await mod.startServer({ embedded: true });
    return { how: "embedded" };
  } catch (err) {
    return { how: "none", why: err?.message ?? String(err) };
  }
}

function printRoster() {
  const list = loadAccounts();
  if (!list.length) {
    out("No video accounts yet. Add one:  node video.mjs add-account");
    return;
  }
  for (const row of summary(list, Date.now())) out(`  ${row.text}`);
  out("");
  out(`  ${clipsLeft(list, Date.now())} Veo 3.1 Lite clip(s) left today across ${list.length} account(s).`);
}

/** Sign one account in: Google's real window, by hand, polled until it sticks. */
async function signinFlow(acct, { minutes = 15 } = {}) {
  out(`Opening Google's sign-in for ${acct.email || acct.label} in a window you can see.`);
  out("");
  out("  1. Sign in with a SEPARATE Gmail — never your main account.");
  out("  2. Get as far as Flow's own screen, where you could type a prompt.");
  out("  3. Leave the window; this notices by itself and closes it.");
  out("");
  try {
    await showSignin(acct.id);
  } catch (err) {
    out(`Could not open a browser: ${err.message}`);
    return false;
  }
  const deadline = Date.now() + minutes * 60_000;
  while (Date.now() < deadline) {
    if (await signedIn(acct.id).catch(() => false)) {
      await sleep(4000);
      if (await signedIn(acct.id).catch(() => false)) {
        const email = await readEmail(acct.id);
        updateAccount(acct.id, (a) => ({ ...a, email: email || a.email, session: { state: "in", at: Date.now() }, exhaustedUntil: null }));
        clearNeedAccount();
        out(`Signed in${email ? ` as ${email}` : ""}. ${FREE_DAILY} free video credits a day on this one.`);
        await close();
        return true;
      }
    }
    await sleep(4000);
  }
  out(`Gave up after ${minutes} minutes. Run it again when you have a moment.`);
  await close();
  return false;
}

async function cmdAddAccount(argv) {
  const i = argv.indexOf("--label");
  const label = i > -1 ? argv[i + 1] : "";
  const acct = addAccount({ label });
  out(`Added ${acct.label} (${acct.id}).`);
  const ok = await signinFlow(acct);
  if (!ok) out(`It stays on the list; sign it in later with:  node video.mjs signin ${acct.id}`);
  return ok ? 0 : 2;
}

async function cmdSignin(argv) {
  const acct = findAccount(argv[0]);
  if (!acct) {
    out("No such account. `node video.mjs accounts` lists them; `add-account` makes one.");
    return 1;
  }
  return (await signinFlow(acct)) ? 0 : 2;
}

async function cmdRemove(argv) {
  const acct = findAccount(argv[0]);
  if (!acct) {
    out("No such account.");
    return 1;
  }
  removeAccount(acct.id);
  out(`Removed ${acct.email || acct.label} from the roster. Its Chrome profile is kept at ${profileDir(acct.id)} — delete that folder yourself if you want it gone.`);
  return 0;
}

async function cmdAccounts() {
  out(`Roster: ${ROSTER_PATH}`);
  out("");
  for (const [n, a] of loadAccounts().entries()) out(`  ${n + 1}. ${a.email || a.label}  [${a.id}]  ${profileDir(a.id)}`);
  out("");
  printRoster();
  return 0;
}

async function cmdQuota() {
  printRoster();
  out("");
  out(`Each account gets ${FREE_DAILY} free credits a day, back 24 h after its first clip. Veo 3.1 Lite = 10 credits; Omni Flash = 1/s at 360p, 3/s at 720p.`);
  out("Pictures have their own limit (gflow image) — spending these leaves them untouched.");
  return 0;
}

async function cmdStatus() {
  const list = loadAccounts();
  if (!list.length) {
    out("No video accounts yet. Add one:  node video.mjs add-account");
    return 2;
  }
  let bad = 0;
  for (const a of list) {
    try {
      await openContext(a.id, { visible: false });
      const ok = await verifySignedIn(a.id);
      if (ok && !a.email) {
        const email = await readEmail(a.id);
        if (email) updateAccount(a.id, (x) => ({ ...x, email }));
      }
      out(`  ${a.email || a.label}: ${ok ? "signed in" : "SIGNED OUT — node video.mjs signin " + a.id}`);
      if (!ok) bad += 1;
    } catch (err) {
      out(`  ${a.email || a.label}: cannot check — ${err.message}`);
      bad += 1;
    } finally {
      await close();
    }
  }
  out("");
  printRoster();
  return bad ? 2 : 0;
}

async function cmdPopup() {
  const s = await ensureServer();
  if (s.how === "none") {
    out(`Could not start the popup helper: ${s.why}`);
    return 1;
  }
  const p = openPopup();
  out(p.opened ? `The accounts popup is on your screen (${p.how}): ${BASE}/popup` : `Open ${BASE}/popup in a browser on this PC.`);
  if (s.how === "embedded") {
    out("Keeping it alive for 20 minutes (Ctrl+C to stop). Run `node video-serve.mjs` to keep it up for good.");
    await sleep(20 * 60_000);
  }
  return 0;
}

function parseMake(argv) {
  const o = { count: 1, model: "lite", seconds: null, res: null, aspect: "16:9", startFrame: null, endFrame: null, refs: [], outDir: process.cwd(), wait: true, waitMinutes: 15 };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--count" || a === "-n") o.count = Number(argv[++i]);
    else if (a === "--model") o.model = argv[++i];
    else if (a === "--seconds" || a === "--length") o.seconds = Number(argv[++i]);
    else if (a === "--res") o.res = argv[++i];
    else if (a === "--aspect") o.aspect = argv[++i];
    else if (a === "--portrait") o.aspect = "9:16";
    else if (a === "--start" || a === "--first") o.startFrame = argv[++i];
    else if (a === "--end" || a === "--last") o.endFrame = argv[++i];
    else if (a === "--ref") o.refs.push(argv[++i]);
    else if (a === "--out" || a === "-o") o.outDir = argv[++i];
    else if (a === "--no-wait") o.wait = false;
    else if (a === "--wait-minutes") o.waitMinutes = Number(argv[++i]) || 15;
    else rest.push(a);
  }
  // Unattended runners (24/7 agents) have nobody to press the popup.
  if (process.env.GFLOW_VIDEO_NO_WAIT === "1") o.wait = false;
  o.prompt = rest.join(" ").trim();
  return o;
}

async function cmdMake(argv) {
  const o = parseMake(argv);
  if (!o.prompt) {
    out('Nothing to make. Try: node video.mjs make "a paper boat drifting down a rainy street, low angle" --count 2 --out ./clips');
    return 1;
  }
  mkdirSync(o.outDir, { recursive: true });
  // The popup needs a server to talk to before it is ever needed.
  const srv = await ensureServer();
  if (srv.how === "none") out(`note: the accounts popup could not start (${srv.why}); if credits run out you will get the notification only.`);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const saved = [];
  const run = await makeClips(o, {
    onLine: out,
    wait: o.wait,
    waitMinutes: o.waitMinutes,
    onWaiting: (v) => embedded?.setWaiting?.(v),
    onClip: (v) => {
      const file = join(o.outDir, `gflow-video-${stamp}-${String(v.index).padStart(2, "0")}.${v.ext}`);
      try {
        writeFileSync(file, v.bytes);
      } catch (err) {
        return `made it, but saving failed — ${err.message}`;
      }
      saved.push(file);
      return `saved ${file}  (${v.account})`;
    },
  });
  await close();

  out("");
  out(saved.length ? `${saved.length} of ${run.asked} clip(s) made into ${o.outDir}` : "No clip was made.");
  if (run.needAccount) {
    out("");
    out("  ──────────────────────────────────────────────────────────────");
    out("  OUT OF VIDEO CREDITS on every gflow video account.");
    out("");
    out("  Tell the owner now. The popup offers \"Add another Google account\";");
    out("  or run:   node tools/gflow-video/video.mjs add-account");
    out("  Then rerun this command for the clips that are left.");
    out("  Pictures (gflow image) are NOT affected — separate limit.");
    out("  ──────────────────────────────────────────────────────────────");
    return saved.length ? 0 : 3;
  }
  if (run.peak) return saved.length ? 0 : 4;
  return saved.length ? 0 : 1;
}

/**
 * Google asks each account to agree to its upload terms the first time a
 * picture goes up. Only the owner can agree, so this opens a window they can
 * see, gets as far as the question, and waits. It never presses the button.
 */
async function cmdAllowUploads(argv) {
  const acct = findAccount(argv[0]);
  if (!acct) {
    out("No account yet. `node video.mjs add-account` first.");
    return 2;
  }
  try {
    await openContext(acct.id, { visible: true });
    if (!(await verifySignedIn(acct.id))) {
      out(`${acct.email || acct.label} is signed out — node video.mjs signin ${acct.id}`);
      return 2;
    }
    const page = await openFlow(acct.id, {});
    await openVideoComposer(page, { projectUrl: acct.projectUrl });
    const sample = refToFile("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");
    const chooser = await startUpload(page);
    await chooser.setFiles(sample);
    await page.waitForTimeout(3000);
    if (!(await rightsDialogOpen(page))) {
      out(`${acct.email || acct.label} can already upload pictures — nothing to agree to.`);
      return 0;
    }
    out("Flow is asking YOU to agree to its upload terms. Read them in the window and");
    out("press 'I agree' if you accept. I will not press it. Waiting up to 5 minutes...");
    const deadline = Date.now() + 5 * 60_000;
    while (Date.now() < deadline && (await rightsDialogOpen(page))) await page.waitForTimeout(2000);
    out((await rightsDialogOpen(page)) ? "Not agreed, so nothing changed." : "Done. Try the clip with the picture again.");
    return 0;
  } finally {
    await close();
  }
}

/** What Flow's video screen really has on it, written to disk. Spends nothing. */
async function cmdRecon(argv) {
  const acct = findAccount(argv[0]);
  if (!acct) {
    out("No account to look with. `node video.mjs add-account` first.");
    return 2;
  }
  try {
    await openContext(acct.id, { visible: argv.includes("--visible") });
    if (!(await verifySignedIn(acct.id))) {
      out(`${acct.email || acct.label} is signed out — node video.mjs signin ${acct.id}`);
      return 2;
    }
    const page = await openFlow(acct.id, {});
    const home = await recon(page);
    let composer = null;
    let mode = "";
    try {
      ({ mode } = await openVideoComposer(page, { projectUrl: acct.projectUrl }));
      composer = await recon(page);
    } catch (err) {
      mode = `composer did not open: ${err.message.split("\n")[0]}`;
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const file = join(HOME, `recon-${stamp}.json`);
    writeFileSync(file, JSON.stringify({ account: acct.email || acct.label, mode, home, composer }, null, 2));
    await page.screenshot({ path: join(HOME, `recon-${stamp}.png`) }).catch(() => {});
    out(`Composer: ${mode}`);
    const interesting = (composer?.controls ?? home.controls).filter((c) => /veo|omni|video|frame|second|\d+s\b|720|360|16:9|9:16|x[1-4]\b|credit|generat/i.test(`${c.text} ${c.aria}`));
    for (const c of interesting.slice(0, 40)) out(`  ${c.tag}${c.role ? `[${c.role}]` : ""}  aria="${c.aria}"  text="${c.text}"  in <${c.host}>`);
    out("");
    out(`Full dump: ${file} (+ .png)`);
    return 0;
  } finally {
    await close();
  }
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  switch (cmd) {
    case "add-account":
      return cmdAddAccount(rest);
    case "signin":
      return cmdSignin(rest);
    case "remove-account":
      return cmdRemove(rest);
    case "accounts":
      return cmdAccounts();
    case "quota":
      return cmdQuota();
    case "status":
      return cmdStatus();
    case "popup":
      return cmdPopup();
    case "allow-uploads":
      return cmdAllowUploads(rest);
    case "make":
      return cmdMake(rest);
    case "recon":
      return cmdRecon(rest);
    default:
      out("gflow video — free Flow video clips, account after account.");
      out("");
      out("  node video.mjs add-account [--label NAME]   sign a separate Gmail in");
      out("  node video.mjs accounts | quota | status | popup");
      out("  node video.mjs signin <n|email|id>          sign one back in");
      out("  node video.mjs remove-account <n|email|id>");
      out('  node video.mjs make "<prompt>" [--count N] [--model lite|omni] [--seconds N] [--res 360|720]');
      out("                     [--portrait] [--start PIC] [--end PIC] [--ref PIC] [--out DIR] [--no-wait]");
      out("  node video.mjs allow-uploads <n|email|id>    agree once to Flow's upload terms (only if asked)");
      out("  node video.mjs recon [account] [--visible]  dump Flow's video screen");
      out("");
      out(`  Models: ${Object.values(MODELS).map((m) => `${m.label} (${m.lengths[0]}-${m.lengths.at(-1)} s)`).join(" · ")}`);
      out(`  Endpoint + popup: node video-serve.mjs  →  http://127.0.0.1:${PORT}/popup`);
      return cmd ? 1 : 0;
  }
}

main()
  .then(async (code) => {
    await close().catch(() => {});
    // An embedded popup server keeps the event loop alive, so leave on purpose.
    process.exit(code ?? 0);
  })
  .catch(async (err) => {
    out(`Failed: ${err?.message ?? err}`);
    await close().catch(() => {});
    process.exit(1);
  });
