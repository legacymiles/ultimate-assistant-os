#!/usr/bin/env node
// ---------------------------------------------------------------------------
// jarvis-flow — draw with Nano Banana on the owner's Flow quota.
//
//   node flow.mjs signin            open a visible window to sign in, once
//   node flow.mjs status            is it signed in, and on which plan
//   node flow.mjs quota             what is left in each pool today
//   node flow.mjs draw "<prompt>"   draw a set  (added after UI calibration)
//
// Every command is safe to run with no account and no browser installed: they
// report what is missing in a sentence instead of throwing a stack trace, since
// the usual caller is a Claude Code session mid-build that must decide whether
// to wait or to carry on with Flux 2.
// ---------------------------------------------------------------------------

import { PLANS } from "./flow-quota.mjs";
import { summary } from "./flow-quota.mjs";
import { FLOW_URL, close, openFlow, signedIn } from "./flow-profile.mjs";
import { LEDGER_PATH, PROFILE_DIR, loadLedger, plan } from "./flow-store.mjs";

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
  let page;
  try {
    page = await openFlow({ visible: false });
  } catch (err) {
    out(`Browser:  cannot start — ${err.message}`);
    return 1;
  }
  const url = page.url();
  const inOk = await signedIn(page);
  out(`Browser:  running off-screen, on ${url}`);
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
  let page;
  try {
    page = await openFlow({ visible: true });
  } catch (err) {
    out(`Could not start a browser: ${err.message}`);
    return 1;
  }

  const deadline = Date.now() + 15 * 60 * 1000;
  let was = null;
  while (Date.now() < deadline) {
    const now = await signedIn(page).catch(() => false);
    if (now !== was) {
      out(now ? "Signed in. Checking it sticks…" : `Waiting — currently on ${page.url()}`);
      was = now;
    }
    if (now) {
      // Confirm it is really the app and not a half-finished consent screen.
      await page.waitForTimeout(5000);
      if (await signedIn(page).catch(() => false)) {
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
      out("`draw` is not wired yet — Flow's UI still needs calibrating against the live page.");
      out(`Run \`node flow.mjs signin\` first, then ask Claude Code to finish it.`);
      return 1;
    default:
      out("jarvis-flow — draw with Nano Banana on your Flow quota.");
      out("");
      out("  node flow.mjs signin    sign in once, in a visible window");
      out("  node flow.mjs status    signed in? which plan? is the browser healthy?");
      out("  node flow.mjs quota     what is left in each pool today");
      out("  node flow.mjs draw ...  draw a set (after calibration)");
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
