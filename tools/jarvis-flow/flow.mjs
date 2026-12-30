#!/usr/bin/env node
// ---------------------------------------------------------------------------
// jarvis-flow — draw with Nano Banana on the owner's Flow quota.
//
//   node flow.mjs signin            open a visible window to sign in, once
//   node flow.mjs status            is it signed in, and on which plan
//   node flow.mjs quota             what is left in each pool today
//   node flow.mjs draw "<prompt>"   draw a set: NB3 leads, 2.1 follows it
//
// Every command is safe to run with no account and no browser installed: they
// report what is missing in a sentence instead of throwing a stack trace, since
// the usual caller is a Claude Code session mid-build that must decide whether
// to wait or to carry on with Flux 2.
// ---------------------------------------------------------------------------

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { PLANS, poolFromName, summary } from "./flow-quota.mjs";
import { drawSet } from "./flow-run.mjs";
import { FLOW_URL, close, openContext, openFlow, signedIn, verifySignedIn } from "./flow-profile.mjs";
import { openComposer, rightsDialogOpen, startUpload } from "./flow-draw.mjs";
import { refToFile } from "./flow-refs.mjs";
import { LEDGER_PATH, PROFILE_DIR, clearSignin, loadLedger, needSignin, plan, rememberUploadsAllowed, uploadsAllowed } from "./flow-store.mjs";
import { notifySignedOut } from "./flow-notify.mjs";

const PLAN_LABEL = {
  [PLANS.NONE]: "no Google AI plan (20 NB3 · 400 NB2.1 a day)",
  [PLANS.PRO]: "Google AI Plus/Pro (150 NB3 · 1,000 NB2.1 a day)",
  [PLANS.ULTRA]: "Google AI Ultra (600 NB3 · 1,000 NB2.1 a day)",
};

function out(line = "") {
  process.stdout.write(`${line}\n`);
}

async function cmdStatus() {
  out(`Profile:  ${PROFILE_DIR}`);
  out(`Ledger:   ${LEDGER_PATH}`);
  out(`Plan:     ${PLAN_LABEL[plan()]}`);
  out("");
  let cx;
  try {
    cx = await openContext({ visible: false });
  } catch (err) {
    out(`Browser:  cannot start — ${err.message}`);
    return 1;
  }
  const inOk = await verifySignedIn(cx);
  out(`Browser:  running off-screen, on ${cx.pages()[0]?.url() ?? "(no tab)"}`);
  out(inOk ? "Signed in: yes" : "Signed in: NO — run `node flow.mjs signin` and sign in by hand.");
  if (inOk) {
    // A real check just said yes, so any standing "sign in again" note is stale.
    // Without this, `status` was the one detector that could only ever make
    // things worse: it raised the note when the session was dead and left it
    // raised when the session came back. Found on 2026-12-29 by signing in and
    // watching /health keep saying needsSignin -- which would have nagged the
    // owner again in six hours about a problem they had already fixed.
    clearSignin();
  } else {
    // A check that finds a dead session and keeps it to itself is how eight
    // hours of Flux pictures happened. Anything that LOOKS is also something
    // that TELLS -- this is the cheapest detector there is, so it is the one
    // most worth wiring to the owner.
    needSignin("Google has signed the Flow profile out, so Nano Banana is unavailable until you sign in again.");
    await notifySignedOut({ source: "a status check", onLine: out });
  }
  await close();
  return inOk ? 0 : 2;
}

async function cmdQuota() {
  const rows = summary(loadLedger(), plan(), Date.now());
  out(`Plan: ${PLAN_LABEL[plan()]}`);
  out("");
  for (const row of rows) out(`  ${row.text}`);
  out("");
  out("Pools reset 24h after the first generation in each, not at midnight.");
  return 0;
}

/**
 * Put Google's own sign-in screen on the owner's screen and wait for it.
 *
 * Shared by `signin` and by `draw --signin`, because a workflow that has just
 * found the session dead is exactly where the owner wants to be ASKED rather
 * than told to go and run something. Returns true once the session is really
 * back.
 */
async function signinWindow({ minutes = 15 } = {}) {
  out("Opening Flow in a window you can see.");
  out("");
  out("  1. Sign in with the SEPARATE Gmail — not your main account.");
  out("  2. Get as far as Flow's own screen, where you could type a prompt.");
  out("  3. Leave the window open; this checks every 5s and closes itself.");
  out("");
  let cx;
  let page;
  try {
    page = await openFlow({ visible: true });
    cx = page.context();
  } catch (err) {
    out(`Could not start a browser: ${err.message}`);
    return false;
  }

  const deadline = Date.now() + minutes * 60 * 1000;
  let was = null;
  while (Date.now() < deadline) {
    // Every tab, never just the first: Google's sign-in can finish in a tab it
    // opened, and the first real run sat on /about saying "Waiting" while the
    // owner was already signed in next door.
    const now = await signedIn(cx).catch(() => false);
    if (now !== was) {
      out(now ? "Signed in. Checking it sticks…" : `Waiting — tabs: ${cx.pages().map((p) => p.url()).join(", ")}`);
      was = now;
    }
    if (now) {
      // Confirm it is really the app and not a half-finished consent screen.
      await page.waitForTimeout(5000);
      if (await signedIn(cx).catch(() => false)) {
        out("");
        out("Done. The profile is signed in and every later run is off-screen.");
        await close();
        return true;
      }
      was = null;
    }
    await page.waitForTimeout(5000);
  }

  out(`Gave up after ${minutes} minutes. Run it again when you have a moment.`);
  await close();
  return false;
}

async function cmdSignin() {
  const ok = await signinWindow({ minutes: 15 });
  return ok ? 0 : 2;
}

function parseArgs(argv) {
  const opts = {
    count: 1,
    outDir: process.cwd(),
    prompt: "",
    pin: null,
    size: "1k",
    refs: [],
    // Substituting Flux 2 for Nano Banana is now something the caller has to
    // ASK for. The owner, 2026-12-29: *"we should let me know asap and fix it
    // instead of creating with flux"*. The environment variable is for the
    // unattended runners (24/7 agents) where there is nobody to tell.
    fluxOk: process.env.JARVIS_FLOW_FLUX_OK === "1",
    // ...and this is the other half of what they asked for: the workflow puts
    // the real Google window up and waits, instead of printing a command.
    signin: false,
    signinMinutes: 10,
  };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--count" || a === "-n") opts.count = Number(argv[++i]);
    else if (a === "--out" || a === "-o") opts.outDir = argv[++i];
    else if (a === "--model") opts.pin = poolFromName(argv[++i]);
    else if (a === "--size") opts.size = argv[++i];
    else if (a === "--ref") opts.refs.push(argv[++i]);
    else if (a === "--flux-ok" || a === "--flux") opts.fluxOk = true;
    else if (a === "--signin") opts.signin = true;
    else if (a === "--signin-minutes") opts.signinMinutes = Number(argv[++i]) || 10;
    else rest.push(a);
  }
  opts.prompt = rest.join(" ").trim();
  return opts;
}

async function cmdDraw(argv) {
  const opts = parseArgs(argv);
  if (!opts.prompt) {
    out('Nothing to draw. Try: node flow.mjs draw "a red fox in snow" --count 4 --out ./art');
    return 1;
  }

  mkdirSync(opts.outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const saved = [];

  // The loop lives in flow-run.mjs; this front door only decides where the
  // bytes land and prints what the engine says.
  const run = async (fluxOk) =>
    drawSet(
      { prompt: opts.prompt, count: opts.count, size: opts.size, pin: opts.pin, refs: opts.refs },
      {
        fluxOk,
        onLine: out,
        onImage: (img) => {
          const file = join(opts.outDir, `flow-${stamp}-${String(img.index).padStart(2, "0")}.${img.ext}`);
          try {
            writeFileSync(file, img.bytes);
          } catch (err) {
            return `drew it, but saving failed — ${err.message}`;
          }
          saved.push(file);
          return img.left === null
            ? `saved ${file}   (free, on your own card — no quota used)`
            : `saved ${file}   (${img.left} left in that pool today)`;
        },
      },
    );

  let { images, steps, fatal, signedOut, substituted, refused } = await run(opts.fluxOk);

  // Signed out, and the caller did not agree to Flux: offer the window, right
  // here, and draw for real once they are back. `--signin` is what a workflow
  // passes when the owner is at the keyboard; without it the run stops and says
  // so loudly, which is the point -- a session that gets this is meant to tell
  // the owner in its very next message, not quietly ship Flux pictures.
  if (refused && signedOut && opts.signin) {
    out("");
    out("Putting Google's sign-in screen on your screen now.");
    out("");
    const back = await signinWindow({ minutes: opts.signinMinutes });
    if (back) {
      out("");
      out("Signed in — drawing the set on Nano Banana after all.");
      out("");
      ({ images, steps, fatal, signedOut, substituted, refused } = await run(opts.fluxOk));
    }
  }

  if (refused && signedOut) {
    out("");
    out("  ──────────────────────────────────────────────────────────────");
    out("  NANO BANANA IS SIGNED OUT. Nothing was drawn.");
    out("");
    out("  Google has signed the Flow profile out, so the only thing left");
    out("  is Flux 2 on your own card — which is NOT what was asked for.");
    out("");
    out("  Tell the owner now, then pick one:");
    out("    node flow.mjs signin                 open the real Google window");
    out("    node flow.mjs draw \"…\" --signin      open it and draw once back");
    out("    node flow.mjs draw \"…\" --flux-ok     draw it with Flux 2 anyway");
    out("  ──────────────────────────────────────────────────────────────");
    await close();
    // 3, not 2: `status` already uses 2 for "not signed in", and a caller needs
    // to tell "I looked and you are out" from "I had work to do and could not".
    return 3;
  }

  if (fatal && !images.length) {
    await close();
    return fatal.code;
  }

  out("");
  out(saved.length ? `${saved.length} of ${steps} drawn into ${opts.outDir}` : "Nothing was drawn.");
  if (substituted && saved.length) {
    // It fell back on purpose and the pictures did arrive. Still say it in the
    // last line, because the last line is the only one a long build log keeps.
    out("");
    out(
      signedOut
        ? "  NOTE: Nano Banana was SIGNED OUT — these came from Flux 2, not Nano Banana."
        : "  NOTE: Flow could not be reached — these came from Flux 2, not Nano Banana.",
    );
    out(signedOut ? "  Tell the owner, and run `node flow.mjs signin` to fix it." : "  Tell the owner they are not the Nano Banana pictures that were asked for.");
  }
  await close();
  return saved.length ? 0 : 1;
}

/**
 * Put the owner in front of Flow's upload agreement, in a window they can see.
 *
 * Flow will not accept an uploaded reference until someone has agreed to
 * "Rights to use this image" on that account. Accepting terms is the owner's
 * to do, never the automation's -- so this opens a VISIBLE window, gets as far
 * as the dialog, and then waits. It only records the agreement after Flow
 * itself has accepted an upload, so a dismissed dialog cannot be mistaken for
 * a yes.
 */
async function cmdAllowUploads() {
  if (uploadsAllowed()) {
    out("Uploads are already allowed on this profile — reference images work on Nano Banana.");
    return 0;
  }

  const cx = await openContext({ visible: true });
  try {
    if (!(await verifySignedIn(cx))) {
      out("Not signed in. Run `node flow.mjs signin` first.");
      return 2;
    }
    const page = cx.pages()[0] ?? (await cx.newPage());
    await openComposer(page, { projectUrl: loadLedger().projectUrl || null });

    // A real file has to be chosen before Flow shows the dialog at all.
    const sample = refToFile(
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    );
    const chooser = await startUpload(page);
    await chooser.setFiles(sample);
    await page.waitForTimeout(3000);

    if (await rightsDialogOpen(page)) {
      out("");
      out("  Flow is asking YOU to agree to its upload terms:");
      out("");
      out("    \"Rights to use this image — make sure you have the necessary rights");
      out("     to any content you upload... comply with Google's Prohibited Use Policy.\"");
      out("");
      out("  Read it in the window and click 'I agree' if you accept. I will not click it.");
      out("  Waiting up to 5 minutes...");
      out("");
    }

    const deadline = Date.now() + 5 * 60_000;
    let agreed = false;
    while (Date.now() < deadline) {
      await page.waitForTimeout(2000);
      if (await rightsDialogOpen(page)) continue;
      // The dialog is gone. That alone is not a yes -- it is also what Cancel
      // looks like. Flow accepting the upload is the proof, so wait for the
      // picture to turn up in the ingredients list.
      const landed = await page.evaluate(() => {
        const c = document.querySelector(".cdk-overlay-container");
        return [...(c?.querySelectorAll('[role="menuitem"], button') ?? [])].some((el) => el.querySelector("img"));
      });
      if (landed) { agreed = true; break; }
    }

    if (!agreed) {
      out("No upload went through, so nothing was recorded. Run this again when you are ready.");
      return 1;
    }

    rememberUploadsAllowed();
    out("Agreed — uploads are allowed on this profile now.");
    out("Reference images will be used on Nano Banana as well as Flux 2 from here on.");
    return 0;
  } finally {
    await close(cx);
  }
}

async function main() {
  const [cmd] = process.argv.slice(2);
  switch (cmd) {
    case "status":
      return cmdStatus();
    case "quota":
      return cmdQuota();
    case "signin":
      return cmdSignin();
    case "allow-uploads":
      return cmdAllowUploads();
    case "draw":
      return cmdDraw(process.argv.slice(3));
    default:
      out("jarvis-flow — draw with Nano Banana on your Flow quota.");
      out("");
      out("  node flow.mjs signin    sign in once, in a visible window");
      out("  node flow.mjs status    signed in? which plan? is the browser healthy?");
      out("  node flow.mjs quota     what is left in each pool today");
      out("  node flow.mjs allow-uploads   agree once, so --ref works on Nano Banana");
      out('  node flow.mjs draw "<prompt>" [--count N] [--out DIR] [--model nb3|2.1] [--ref PATH]');
      out("                          [--signin] open the Google window if it is signed out");
      out("                          [--flux-ok] draw with Flux 2 when Nano Banana is out");
      out("  node flow-notify.mjs test     prove the signed-out notification reaches you");
      out("");
      out("  A set leads on Nano Banana 3 and continues on 2.1, with the lead");
      out("  attached as a reference so the rest match it.");
      out("");
      out(`Flow: ${FLOW_URL}`);
      return cmd ? 1 : 0;
  }
}

main()
  .then(async (code) => {
    await close().catch(() => {});
    process.exit(code ?? 0);
  })
  .catch(async (err) => {
    out(`Failed: ${err?.message ?? err}`);
    await close().catch(() => {});
    process.exit(1);
  });
