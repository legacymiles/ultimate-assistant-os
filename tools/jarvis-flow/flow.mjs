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

import { PLANS, POOLS, POOL_LABEL, record, remaining, summary } from "./flow-quota.mjs";
import { LANES, planSet } from "./flow-set.mjs";
import { asDataUrl, drawWithWanGP, probe } from "./flow-wangp.mjs";
import {
  MODEL_RADIO,
  assetUrls,
  attachReference,
  downloadAsset,
  openComposer,
  projectUrlOf,
  setImageDefaults,
  submitPrompt,
  waitForNewAsset,
} from "./flow-draw.mjs";
import { FLOW_URL, close, openContext, openFlow, signedIn, verifySignedIn } from "./flow-profile.mjs";
import { LEDGER_PATH, PROFILE_DIR, loadLedger, plan, saveLedger } from "./flow-store.mjs";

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

async function cmdSignin() {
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
    return 1;
  }

  const deadline = Date.now() + 15 * 60 * 1000;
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
        return 0;
      }
      was = null;
    }
    await page.waitForTimeout(5000);
  }

  out("Gave up after 15 minutes. Run it again when you have a moment.");
  await close();
  return 2;
}

function parseArgs(argv) {
  const opts = { count: 1, outDir: process.cwd(), prompt: "", pin: null, size: "1k" };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--count" || a === "-n") opts.count = Number(argv[++i]);
    else if (a === "--out" || a === "-o") opts.outDir = argv[++i];
    else if (a === "--model") opts.pin = { nb3: POOLS.NB3_1K, "2.1": POOLS.NB21, nb21: POOLS.NB21 }[String(argv[++i]).toLowerCase()] ?? null;
    else if (a === "--size") opts.size = argv[++i];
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

  const now = Date.now();
  let ledger = loadLedger();
  const { steps, notes } = planSet({ count: opts.count, plan: plan(), ledger, now, size: opts.size, pin: opts.pin });
  for (const n of notes) out(`note: ${n}`);

  mkdirSync(opts.outDir, { recursive: true });

  // Chrome is opened only when a step actually needs Flow.
  //
  // When both pools are dry every step is local, and this used to open a
  // browser anyway and bail with "Not signed in" -- refusing a set that needs
  // no sign-in at all. The fallback has to work on exactly the day Flow does
  // not, so it must not depend on Flow being reachable.
  let cx = null;
  let page = null;
  const ensureFlow = async () => {
    if (page) return { ok: true };
    try {
      cx = await openContext({ visible: false });
    } catch (err) {
      return { ok: false, code: 1, why: `Cannot start the browser: ${err.message}` };
    }
    if (!(await verifySignedIn(cx))) {
      return { ok: false, code: 2, why: "Not signed in. Run `node flow.mjs signin` first." };
    }
    page = cx.pages()[0] ?? (await cx.newPage());
    return { ok: true };
  };
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const saved = [];
  let projectUrl = ledger.projectUrl || null;
  let leadAsset = null;
  // The lead image as a data URL, so the WanGP lane can match the set too.
  let leadRef = null;

  for (const step of steps) {
    const n = step.index + 1;
    if (step.lane === LANES.WANGP) {
      const st = await probe();
      if (!st.up) {
        out(`${n}/${steps.length}  FAILED — ${step.why}, and ${st.why}`);
        continue;
      }
      out(`${n}/${steps.length}  Flux 2 Klein on your own card — ${step.why}`);
      if (!st.loaded) out("      (first local picture: the model loads first, about two minutes)");
      let img;
      try {
        img = await drawWithWanGP(
          { prompt: opts.prompt, refs: leadRef ? [leadRef] : [], size: opts.size },
          { onWait: (m) => out(`      ${m}`) },
        );
      } catch (err) {
        out(`      FAILED — ${err.message}`);
        continue;
      }
      const localFile = join(opts.outDir, `flow-${stamp}-${String(n).padStart(2, "0")}.${img.ext}`);
      writeFileSync(localFile, img.bytes);
      saved.push(localFile);
      // Nothing is charged: this did not touch Flow.
      if (!leadRef) leadRef = asDataUrl(img.bytes, img.contentType);
      out(`      saved ${localFile}   (free, on your own card — no quota used)`);
      continue;
    }

    const ready = await ensureFlow();
    if (!ready.ok) {
      out(ready.why);
      await close();
      return ready.code;
    }

    try {
      await openComposer(page, { projectUrl });
    } catch (err) {
      out(`${n}/${steps.length}  FAILED — Flow's composer never appeared: ${err.message.split("\n")[0]}`);
      continue;
    }

    let pool = step.pool;
    if (projectUrl) {
      const res = await setImageDefaults(page, { model: MODEL_RADIO[step.pool], outputs: 1 });
      if (!res.applied) {
        // Charge the pool that really drew it, not the one we wanted.
        out(`    (could not set the model: ${res.why} — Flow used the project's default)`);
      }
      if (res.closed === false) {
        out(`${n}/${steps.length}  FAILED — the settings panel would not close, so the composer stayed hidden.`);
        continue;
      }
    } else {
      out("    (first run: no project yet, so Flow's own default draws this one at x2)");
    }

    // The set's lead image, handed to every later prompt so 2.1 matches it.
    if (step.reference && leadAsset) {
      const ref = await attachReference(page, leadAsset);
      if (!ref.attached) out(`    (no reference attached: ${ref.why} — this one may not match the lead)`);
    }

    const before = await assetUrls(page);
    try {
      await submitPrompt(page, opts.prompt);
    } catch (err) {
      out(`${n}/${steps.length}  FAILED to submit — ${err.message}`);
      continue;
    }

    const url = await waitForNewAsset(page, before);
    if (!url) {
      out(`${n}/${steps.length}  FAILED — Flow produced no image in 4 minutes. Nothing charged to the ledger.`);
      continue;
    }

    if (!projectUrl) {
      projectUrl = projectUrlOf(page);
      if (projectUrl) {
        ledger = { ...ledger, projectUrl };
        out(`    (project created and remembered: ${projectUrl})`);
      }
    }

    if (!leadAsset) leadAsset = url;

    let file;
    try {
      const { bytes, contentType, ext } = await downloadAsset(page, url);
      file = join(opts.outDir, `flow-${stamp}-${String(n).padStart(2, "0")}.${ext}`);
      writeFileSync(file, bytes);
      if (!leadRef) leadRef = asDataUrl(bytes, contentType);
    } catch (err) {
      out(`${n}/${steps.length}  drew, but saving failed — ${err.message}`);
      continue;
    }

    // Only a success is charged. Flow does not count failures either.
    ledger = record(ledger, pool, Date.now());
    saveLedger(ledger);
    saved.push(file);
    const left = remaining(ledger, pool, plan(), Date.now());
    out(`${n}/${steps.length}  ${POOL_LABEL[pool]} — ${step.why}`);
    out(`      saved ${file}   (${left} left in that pool today)`);
  }

  out("");
  out(saved.length ? `${saved.length} of ${steps.length} drawn into ${opts.outDir}` : "Nothing was drawn.");
  await close();
  return saved.length ? 0 : 1;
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
    case "draw":
      return cmdDraw(process.argv.slice(3));
    default:
      out("jarvis-flow — draw with Nano Banana on your Flow quota.");
      out("");
      out("  node flow.mjs signin    sign in once, in a visible window");
      out("  node flow.mjs status    signed in? which plan? is the browser healthy?");
      out("  node flow.mjs quota     what is left in each pool today");
      out('  node flow.mjs draw "<prompt>" [--count N] [--out DIR] [--model nb3|2.1]');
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
