// ---------------------------------------------------------------------------
// The draw loop itself -- the one copy of it.
//
// This was lifted out of flow.mjs when the HTTP endpoint arrived. The endpoint
// could have had its own loop; that is exactly how two implementations drift
// until a fix lands in one of them and the other quietly keeps the bug. The
// repo already learned this with chat (`npm run check:chats` exists because a
// second chat loop meant a second set of gates). So: one engine, two front
// doors -- the CLI prints its lines and writes files, the server collects the
// same lines and answers with data URLs.
//
// It does not print, does not write files, and does not close the browser.
// Every line it would have printed goes to `onLine`, so the wording stays in
// one place and both front doors say the same thing. Closing is the caller's
// call because the server keeps Chrome warm between requests and the CLI does
// not.
// ---------------------------------------------------------------------------

import { createHash } from "node:crypto";

import { POOL_LABEL, record, remaining } from "./flow-quota.mjs";
import { LANES, fallBackToLocal, planSet } from "./flow-set.mjs";
import { FLOW_REFS_WHY, loadRefs, refToFile } from "./flow-refs.mjs";
import { asDataUrl, drawWithWanGP, probe } from "./flow-wangp.mjs";
import {
  MODEL_RADIO,
  assetUrls,
  attachReference,
  attachUpload,
  downloadAsset,
  openComposer,
  projectUrlOf,
  setImageDefaults,
  submitPrompt,
  waitForNewAssets,
} from "./flow-draw.mjs";
import { openContext, verifySignedIn } from "./flow-profile.mjs";
import { notifySignedOut } from "./flow-notify.mjs";
import { clearSignin, loadLedger, needSignin, plan, saveLedger, uploadsAllowed } from "./flow-store.mjs";

/**
 * Draw a set.
 *
 * Returns every picture as bytes in memory. Nothing reaches the disk here --
 * the CLI saves them where the owner asked, the server hands them back. A
 * failure of one step never ends the set: it is logged and the rest carry on,
 * which is the whole reason a six-image ask can come back as six.
 */
export async function drawSet(
  { prompt, count = 1, size = "1k", pin = null, refs = [] },
  { onLine = () => {}, onImage = null, fluxOk = true } = {},
) {
  const line = (s) => onLine(s);
  const now = Date.now();
  let ledger = loadLedger();

  // Caller-supplied references. Loaded once, before anything is drawn, so a
  // typo in a path is reported immediately rather than after a minute of
  // rendering. Must come AFTER the ledger exists -- it is what records whether
  // the owner has agreed to Flow's upload terms.
  const { refs: given, bad: badRefs } = loadRefs(refs);
  for (const b of badRefs) line(`note: ignoring a reference — ${b}`);
  // Flow needs real files to upload; Flux takes the data URLs as they are.
  const canUpload = uploadsAllowed(ledger);
  const refFiles = given.length && canUpload ? given.map((r, i) => refToFile(r, i)).filter(Boolean) : [];
  if (given.length && !canUpload) {
    line(`note: ${given.length === 1 ? "your reference image" : `your ${given.length} reference images`} can only be used by the Flux 2 lane — ${FLOW_REFS_WHY}.`);
  }
  const { steps: planned, notes } = planSet({ count, plan: plan(), ledger, now, size, pin });
  // Rewritable: a session that turns out to be signed out re-routes whatever is
  // left of the set to the local drawer rather than ending it. See fallBackToLocal.
  let steps = planned;
  for (const n of notes) line(`note: ${n}`);

  let cx = null;
  let page = null;
  // Chrome is opened only when a step actually needs Flow. When both pools are
  // dry every step is local, and an all-local set must not be refused for
  // being signed out of something it never uses.
  const ensureFlow = async () => {
    if (page) return { ok: true };
    try {
      cx = await openContext({ visible: false });
    } catch (err) {
      return { ok: false, code: 1, why: `Cannot start the browser: ${err.message}` };
    }
    if (!(await verifySignedIn(cx))) {
      return { ok: false, code: 2, why: "Google has signed this profile out of Flow." };
    }
    // A real check just said yes, so any standing "sign in again" note is stale.
    clearSignin();
    page = cx.pages()[0] ?? (await cx.newPage());
    return { ok: true };
  };

  const images = [];
  let projectUrl = ledger.projectUrl || null;
  let leadAsset = null;
  // The lead image as a data URL, so the WanGP lane can match the set too.
  let leadRef = null;
  let fatal = null;
  // True when the run met an expired Google session. The caller turns this into
  // the sign-in popup; it is never the reason a draw "failed".
  let signinWanted = false;
  // True when Flow was signed out, as opposed to any other reason it dropped
  // out. The CLI turns this into an exit code; the endpoint into the popup.
  let signedOut = false;
  // True when a Nano Banana step was drawn by Flux 2 instead, whatever the
  // reason. The summary line reads off this, so no set ever comes back as if it
  // were the thing that was asked for when it is not.
  let substituted = false;
  // Why Flow dropped out, kept for the ONE case where it matters: nothing drew
  // at all, so the caller needs a reason rather than "Nothing was drawn." Both
  // `flow.mjs` and the endpoint read it only when `images` is empty, which is
  // what lets a set that fell back and succeeded carry no error at all.

  // ---- the sign-in is checked BEFORE a single pixel is drawn ---------------
  //
  // It used to be discovered at the step that needed it. On a set whose first
  // step was local that meant a two-minute Flux render went by before anybody
  // knew, and on a one-image Flow set the owner watched a spinner for the three
  // seconds it took Chrome to say "signed out" and then got a Flux picture with
  // no idea why. The owner, 2026-12-29: *"we should let me know asap"*. Asap is
  // here -- before the GPU is asked for anything.
  //
  // Only when the plan actually HAS a Flow step. An all-local set (both pools
  // spent, or --model pinned at Flux) must never be held up, let alone refused,
  // for being signed out of something it was never going to use.
  const wantsFlow = steps.some((s) => s.lane === LANES.FLOW);
  if (wantsFlow) {
    const ready = await ensureFlow();
    if (!ready.ok) {
      fatal = { code: ready.code, why: ready.why };
      const signedOutNow = ready.code === 2;
      if (signedOutNow) {
        needSignin("Google has signed the Flow profile out, so Nano Banana is unavailable until you sign in again.");
        signinWanted = true;
        signedOut = true;
        // Outward, on channels that do not need a page to be open. This is the
        // part that was missing: the note below has always been written, and on
        // the day the owner complained it had been written -- and unread -- for
        // eight hours.
        await notifySignedOut({ why: ready.why, source: "a draw that wanted Nano Banana", onLine: line });
      }
      line(signedOutNow ? `SIGNED OUT — ${ready.why}` : `Flow is unavailable — ${ready.why}`);
      // The caller gets to refuse the substitution. A Claude Code session has a
      // person right there to tell, so it stops and tells them; a hub page has
      // nobody to ask, so it falls back and the picture still arrives.
      //
      // ONLY for a sign-out. Refusing here because the browser would not start
      // was a bug this fix introduced and a test caught the same hour: a machine
      // with no Playwright would have drawn nothing at all, where before it drew
      // on Flux, and no amount of signing in would have changed that. The
      // substitution is still SAID in the summary -- it is the silence the owner
      // objected to, not the fallback.
      if (!fluxOk && signedOutNow) {
        line("Stopping rather than drawing this with Flux 2. Sign in, or pass --flux-ok to draw it anyway.");
        return { images: [], notes, steps: steps.length, fatal, signinWanted, signedOut, substituted, refused: true };
      }
      line("Drawing the whole set on your own card instead.");
      substituted = true;
      steps = fallBackToLocal(steps, {
        from: 0,
        why: signedOutNow ? "Flow is signed out, so Flux 2 drew this" : "Flow's browser would not start, so Flux 2 drew this",
      });
    }
  }

  // Indexed, because a signed-out session rewrites the steps that have not run.
  for (let at = 0; at < steps.length; at += 1) {
    const step = steps[at];
    const n = step.index + 1;

    if (step.lane === LANES.WANGP) {
      const st = await probe();
      if (!st.up) {
        line(`${n}/${steps.length}  FAILED — ${step.why}, and ${st.why}`);
        continue;
      }
      line(`${n}/${steps.length}  Flux 2 Klein on your own card — ${step.why}`);
      if (!st.loaded) line("      (first local picture: the model loads first, about two minutes)");
      let img;
      try {
        img = await drawWithWanGP({ prompt, refs: [...given, ...(leadRef ? [leadRef] : [])], size }, { onWait: (m) => line(`      ${m}`) });
      } catch (err) {
        line(`      FAILED — ${err.message}`);
        continue;
      }
      if (!leadRef) leadRef = asDataUrl(img.bytes, img.contentType);
      const local = {
        index: n,
        bytes: img.bytes,
        contentType: img.contentType,
        ext: img.ext,
        lane: LANES.WANGP,
        pool: null,
        label: "Flux 2 Klein on your own card",
        why: step.why,
        left: null,
      };
      images.push(local);
      // The caller may say where it put it; otherwise state the one thing
      // that matters about this lane -- it cost nothing.
      const localSaid = await onImage?.(local);
      line(`      ${localSaid || "free, on your own card — no quota used"}`);
      continue;
    }

    const ready = await ensureFlow();
    if (!ready.ok) {
      // A signed-out Google is a spent pool, not the end of the set. Everything
      // still to draw goes to the free local drawer, the owner is ASKED to sign
      // in alongside, and the workflow gets its pictures either way. Before this
      // the loop broke here and handed a hub page the words
      // "Run `node flow.mjs signin` first" — a shell instruction to something
      // with no shell. That is the error the owner was getting.
      fatal = { code: ready.code, why: ready.why };
      if (ready.code === 2) {
        needSignin("Google has signed the Flow profile out, so Nano Banana is unavailable until you sign in again.");
        signinWanted = true;
        signedOut = true;
        // The pre-flight check above says this is a session that expired DURING
        // the set -- rare, and exactly the moment the owner most needs telling,
        // because half the set already came from Nano Banana and the rest will
        // not match it.
        await notifySignedOut({ why: ready.why, source: "a set that was already running", onLine: line });
        if (!fluxOk) {
          line(`${n}/${steps.length}  SIGNED OUT — ${ready.why} Stopping here rather than finishing on Flux 2.`);
          break;
        }
        line(`${n}/${steps.length}  ${ready.why} Drawing the rest on your own card instead.`);
        substituted = true;
        steps = fallBackToLocal(steps, { from: at, why: "Flow is signed out, so Flux 2 drew this" });
        at -= 1; // run this same image again, now as a local step
        continue;
      }
      // The browser itself would not start (Playwright missing, no Chrome, a
      // profile another copy has locked). Found by running the signed-out test
      // on 2026-12-24: this ALSO ended the whole set and returned no picture,
      // with the free local drawer sitting there up and idle. It is the same
      // mistake as the signed-out one wearing a different hat -- Flow cannot
      // draw, Flux can -- so it steps down the same way. No sign-in is asked
      // for, because signing in would not fix a missing browser.
      line(`${n}/${steps.length}  ${ready.why} Drawing the rest on your own card instead.`);
      substituted = true;
      steps = fallBackToLocal(steps, { from: at, why: "Flow's browser would not start, so Flux 2 drew this" });
      at -= 1;
      continue;
    }

    try {
      await openComposer(page, { projectUrl, needProject: refFiles.length > 0 });
    } catch (err) {
      line(`${n}/${steps.length}  FAILED — Flow's composer never appeared: ${err.message.split("\n")[0]}`);
      continue;
    }

    // A project made for the references (or in place of a deleted one) is the
    // set's home from here on, and the model and x1 can be set in it at once.
    const openedIn = projectUrlOf(page);
    if (refFiles.length && openedIn && openedIn !== projectUrl) {
      projectUrl = openedIn;
      ledger = { ...ledger, projectUrl };
      saveLedger(ledger);
    }

    const pool = step.pool;
    if (projectUrl) {
      const res = await setImageDefaults(page, { model: MODEL_RADIO[step.pool], outputs: 1 });
      if (!res.applied) {
        // Charge the pool that really drew it, not the one we wanted.
        line(`      (could not set the model: ${res.why} — Flow used the project's default)`);
      }
      if (res.closed === false) {
        line(`${n}/${steps.length}  FAILED — the settings panel would not close, so the composer stayed hidden.`);
        continue;
      }
    } else {
      // Flow's settings panel only exists INSIDE a project, and a project only
      // exists once something has been generated. So the very first image of a
      // fresh profile is drawn on Flow's own defaults -- x2 outputs, whatever
      // model was last selected. It cannot be set beforehand; it is set from
      // the next image on, once the project exists. Both pictures are kept and
      // both are charged, so the ledger matches what Flow actually did.
      line("      (first run: no project yet, so Flow draws this one on its own defaults — x2, and the model is Flow's)");
    }

    // The caller's own references go on EVERY Flow image: they are what holds a
    // character or a product steady, and unlike the lead they are not implied
    // by anything already in the project.
    for (const file of refFiles) {
      const up = await attachUpload(page, file);
      line(`      ${up.attached ? "(your reference attached)" : `(your reference was not attached: ${up.why})`}`);
    }

    // The set's lead image, handed to every later prompt so 2.1 matches it.
    if (step.reference && leadAsset) {
      const ref = await attachReference(page, leadAsset);
      if (!ref.attached) line(`      (no reference attached: ${ref.why} — this one may not match the lead)`);
    }

    const before = await assetUrls(page);
    try {
      await submitPrompt(page, prompt);
    } catch (err) {
      line(`${n}/${steps.length}  FAILED to submit — ${err.message}`);
      continue;
    }

    const urls = await waitForNewAssets(page, before);
    if (!urls.length) {
      line(`${n}/${steps.length}  FAILED — Flow produced no image in 4 minutes. Nothing charged to the ledger.`);
      continue;
    }

    if (!projectUrl) {
      projectUrl = projectUrlOf(page);
      if (projectUrl) {
        ledger = { ...ledger, projectUrl };
        line(`      (project created and remembered — from here the model and x1 are ours to set)`);
      }
    }
    if (!leadAsset) leadAsset = urls[0];

    line(`${n}/${steps.length}  ${POOL_LABEL[pool]} — ${step.why}`);

    // ONE generation can show up as SEVERAL /asb/ URLs for the SAME picture --
    // Flow renders the asset in more than one place and the tokens differ, so
    // the URLs do not match even after the size suffix is stripped. Measured
    // 2026-12-23: a one-image generation gave two URLs whose bytes hashed
    // identically. Deduplicating by CONTENT is the only honest test; doing it
    // by URL saved the same picture twice and charged the pool twice for it.
    // A genuine multi-output generation still yields several distinct hashes,
    // and those are all kept and all charged, which is what makes this safe if
    // Flow's x2 default ever slips through.
    const seen = new Set();
    for (const url of urls) {
      let got;
      try {
        got = await downloadAsset(page, url);
      } catch (err) {
        line(`      one of them drew, but fetching it failed — ${err.message}`);
        continue;
      }
      const fingerprint = createHash("sha256").update(got.bytes).digest("hex");
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      if (!leadRef) leadRef = asDataUrl(got.bytes, got.contentType);

      // Only a success is charged. Flow does not count failures either.
      ledger = record(ledger, pool, Date.now());
      saveLedger(ledger);
      const left = remaining(ledger, pool, plan(), Date.now());
      const drawn = {
        index: images.length + 1,
        bytes: got.bytes,
        contentType: got.contentType,
        ext: got.ext,
        lane: LANES.FLOW,
        pool,
        label: POOL_LABEL[pool],
        why: step.why,
        left,
      };
      images.push(drawn);
      const said = await onImage?.(drawn);
      line(`      ${said || `${left} left in that pool today`}`);
    }
    if (seen.size > 1) {
      line(`      (Flow drew ${seen.size} different images for this prompt — all kept, all charged)`);
    }
  }

  return { images, notes, steps: steps.length, fatal, signinWanted, signedOut, substituted };
}
