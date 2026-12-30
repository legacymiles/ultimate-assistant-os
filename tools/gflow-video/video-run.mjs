// ---------------------------------------------------------------------------
// The make loop — the one copy of it, shared by the CLI and the endpoint.
//
// Same contract as gflow image's flow-run.mjs: it does not print and does not
// write files. Every line goes to `onLine`, every finished clip to `onClip` as
// bytes, so both front doors say the same words and store clips where they
// like.
//
// What is new is the ROSTER. Each clip is made by the first account that still
// has the credits for it. When Flow says an account is out, it is marked spent
// and the SAME clip is tried on the next one. A signed-out account is skipped,
// not fatal. And when no account is left, the loop does not end the batch: it
// raises the "add another account" popup and — when the caller says someone is
// there to answer it — waits for a new account to be signed in and carries on.
// ---------------------------------------------------------------------------

import { createHash } from "node:crypto";

import { loadRefs, refToFile } from "../jarvis-flow/flow-refs.mjs";
import { creditsLeft, inPeakHours, markExhausted, normaliseClip, pickAccount, planBatch, spend, FREE_DAILY } from "./video-quota.mjs";
import {
  attachPicture,
  downloadVideo,
  openVideoComposer,
  readCredits,
  agentSaid,
  setVideoSettings,
  submitPrompt,
  videoFileOf,
  videoPrompt,
  videoTiles,
  waitForNewVideos,
} from "./video-draw.mjs";
import { close, openContext, readEmail, verifySignedIn } from "./video-profile.mjs";
import { notifyAccountSignedOut, notifyNeedAccount } from "./video-notify.mjs";
import { accountNeeded, clearNeedAccount, loadAccounts, needAccount, updateAccount } from "./video-store.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Wait until some account is signed in AND has the credits for one clip.
 *
 * Polls the roster on disk, so it does not matter which process did the
 * signing in — the popup's endpoint, a `video.mjs add-account` in another
 * terminal, or this one.
 */
export async function waitForAccountWithCredits({ cost, minutes = 15, onLine = () => {} } = {}) {
  const deadline = Date.now() + minutes * 60_000;
  let said = 0;
  while (Date.now() < deadline) {
    const ready = loadAccounts().filter((a) => a.session?.state === "in");
    if (pickAccount(ready, cost, Date.now()).account) return true;
    if (Date.now() - said > 60_000) {
      said = Date.now();
      onLine(`      waiting for another account to be signed in — ${Math.round((deadline - Date.now()) / 60_000)} min left`);
    }
    await sleep(5000);
  }
  return false;
}

/** Open an account's browser, riding out a sign-in window another process is just closing. */
async function openWithRetry(id, onLine) {
  for (let i = 0; i < 6; i += 1) {
    try {
      return await openContext(id, { visible: false });
    } catch (err) {
      if (!/already open in another process/.test(err.message) || i === 5) throw err;
      if (i === 0) onLine("      (that account's window is still open elsewhere — waiting for it to close)");
      await sleep(5000);
    }
  }
  return null;
}

/**
 * Make a batch of clips.
 *
 * @param {object} job
 * @param {string} job.prompt
 * @param {number} [job.count]
 * @param {string} [job.model]       "lite" (default) | "omni"
 * @param {number} [job.seconds]
 * @param {number} [job.res]         360 | 720
 * @param {string} [job.aspect]      "16:9" | "9:16"
 * @param {string} [job.startFrame]  path or data URL — Frames to Video
 * @param {string} [job.endFrame]
 * @param {string[]} [job.refs]      reference pictures — Ingredients to Video
 * @param {object} io
 * @param {(s: string) => void} [io.onLine]
 * @param {(clip: object) => (string|void|Promise<string|void>)} [io.onClip]
 * @param {boolean} [io.wait]        someone is there to add an account — wait for it
 * @param {number}  [io.waitMinutes]
 * @param {boolean} [io.popup]       raise the popup when every account is out
 * @param {(waiting: boolean) => void} [io.onWaiting]  told while the job is parked on the popup,
 *                                   so an endpoint lets the popup open a sign-in window meanwhile
 */
export async function makeClips(job, { onLine = () => {}, onClip = null, wait = false, waitMinutes = 15, popup = true, onWaiting = () => {} } = {}) {
  const line = (s) => onLine(s);
  const clip = normaliseClip({ model: job.model, seconds: job.seconds, res: job.res, aspect: job.aspect });
  const count = Math.min(Math.max(Math.floor(Number(job.count) || 1), 1), 20);
  const notes = [...clip.notes];
  for (const n of clip.notes) line(`note: ${n}`);

  // Pictures first, so a typo in a path is said before a minute of rendering.
  const pics = (input) => {
    if (!input) return null;
    const { refs, bad } = loadRefs([input]);
    for (const b of bad) line(`note: ignoring a picture — ${b}`);
    return refs[0] ? refToFile(refs[0], 0) : null;
  };
  const startFile = pics(job.startFrame);
  const endFile = pics(job.endFrame);
  const { refs: refUrls, bad: badRefs } = loadRefs(job.refs ?? []);
  for (const b of badRefs) line(`note: ignoring a reference — ${b}`);
  const refFiles = refUrls.map((r, i) => refToFile(r, i)).filter(Boolean);
  if (endFile && clip.model === "omni") line("note: an end frame is a Veo 3.1 Lite feature; Omni Flash may ignore it.");

  const plan = planBatch({ count, cost: clip.cost, accounts: loadAccounts(), now: Date.now() });
  line(`${clip.label} · ${clip.seconds} s · ${clip.res}p · ${clip.aspect} — ${clip.cost} credits a clip, ${count} clip${count === 1 ? "" : "s"} asked for`);
  if (plan.short) {
    line(`note: the accounts on file can make ${count - plan.short} of these today; ${plan.short} will need another account.`);
  }
  if (inPeakHours(Date.now())) {
    line("note: it is 2-5 PM UTC, when Google may turn free accounts away from video. If Flow refuses, that is why — another free account will not help until it passes.");
  }

  const clips = [];
  let failures = 0;
  let needAccountRaised = false;
  let peak = false;
  /** Accounts this run has learned it cannot use: signed out, would not open. */
  const skip = new Set();
  /** How many accounts the current clip has been tried on. */
  let triesThisClip = 0;

  for (let i = 0; i < count; i += 1) {
    const n = i + 1;
    const accounts = loadAccounts().filter((a) => !skip.has(a.id));
    const pick = pickAccount(accounts, clip.cost, Date.now());

    if (!pick.account) {
      const none = loadAccounts().length === 0;
      const why = none
        ? "No Google account has been added to gflow video yet."
        : pick.why === "signed-out"
          ? "Every gflow video account is signed out."
          : `Every gflow video account is out of today's video credits${pick.soonest ? ` — the first comes back ${new Date(pick.soonest).toLocaleString()}` : ""}.`;
      needAccount(why);
      needAccountRaised = true;
      line(`${n}/${count}  ${why}`);
      await close();
      await notifyNeedAccount({ why, source: "a video job", onLine: line, popup });
      if (wait) {
        line(`      The popup is on your screen — add another Google account (or sign one back in) and this carries on by itself.`);
        onWaiting(true);
        const back = await waitForAccountWithCredits({ cost: clip.cost, minutes: waitMinutes, onLine: line });
        onWaiting(false);
        if (back) {
          clearNeedAccount();
          skip.clear();
          line("      An account with credits is ready — carrying on.");
          i -= 1;
          continue;
        }
        line(`      Nobody added an account in ${waitMinutes} minutes, so the batch stops here.`);
      }
      break;
    }

    const acct = pick.account;
    const name = acct.email || acct.label;
    if (accountNeeded()) clearNeedAccount();

    let cx;
    try {
      cx = await openWithRetry(acct.id, line);
    } catch (err) {
      line(`${n}/${count}  ${name}: ${err.message} Trying the next account.`);
      skip.add(acct.id);
      i -= 1;
      continue;
    }
    if (!(await verifySignedIn(acct.id))) {
      skip.add(acct.id);
      await notifyAccountSignedOut({ name, onLine: line });
      i -= 1;
      continue;
    }
    if (!acct.email) {
      const email = await readEmail(acct.id);
      if (email) updateAccount(acct.id, (a) => ({ ...a, email }));
    }
    const page = cx.pages()[0] ?? (await cx.newPage());

    let mode;
    try {
      const opened = await openVideoComposer(page, { projectUrl: acct.projectUrl });
      mode = opened.mode;
      if (opened.projectUrl && opened.projectUrl !== acct.projectUrl) updateAccount(acct.id, (a) => ({ ...a, projectUrl: opened.projectUrl }));
    } catch (err) {
      line(`${n}/${count}  FAILED — Flow's video composer never appeared: ${err.message.split("\n")[0]}. Run \`node video.mjs recon\` to see the screen.`);
      failures += 1;
      continue;
    }

    const set = await setVideoSettings(page, clip);
    const missed = ["model", "aspect", "outputs"].filter((k) => !set[k]);
    const shownSet = set.summary ? ` · ${set.summary.replace(/^Video defaults\s*/i, "")}` : "";
    line(`${n}/${count}  ${name} — ${mode}${shownSet}${missed.length ? ` (could not set: ${missed.join(", ")} — Flow's own setting was used)` : ""}`);
    if (set.closed === false) {
      line("      FAILED — the settings panel would not close, so the composer stayed hidden.");
      failures += 1;
      continue;
    }
    if (!set.oneOutput) {
      line(`      FAILED — Flow does not show "1 output" for video, so nothing was sent (two outputs would cost double). Run \`node video.mjs recon\` to see the screen.`);
      failures += 1;
      continue;
    }
    // Every picture asked for must be in the prompt box. A clip that ignores
    // them would still cost credits, so a miss stops it before it is sent.
    const wanted = [
      ...(startFile ? [["start frame", startFile]] : []),
      ...(endFile ? [["end frame", endFile]] : []),
      ...refFiles.map((f, k) => [`reference ${k + 1}`, f]),
    ];
    let missing = "";
    for (const [what, file] of wanted) {
      const res = await attachPicture(page, file);
      line(`      ${res.attached ? `(${what} attached)` : `(${what} NOT attached: ${res.why})`}`);
      if (!res.attached) {
        missing = what;
        break;
      }
    }
    if (missing) {
      line(`      FAILED — the ${missing} did not attach, so nothing was sent and no credits were used.`);
      failures += 1;
      continue;
    }

    const before = await videoTiles(page);
    const agentFrom = (await agentSaid(page)).all.length;
    try {
      await submitPrompt(page, videoPrompt({ prompt: job.prompt, seconds: clip.seconds, res: clip.res, startFrame: !!startFile, endFrame: !!endFile, refs: refFiles.length }));
    } catch (err) {
      line(`      FAILED to submit — ${err.message}`);
      failures += 1;
      continue;
    }

    const got = await waitForNewVideos(page, before, { agentFrom, onTick: (s) => line(`      rendering… ${s}s`) });

    if (got.refusal === "credits") {
      updateAccount(acct.id, (a) => markExhausted(a, Date.now()));
      triesThisClip += 1;
      // Marked spent, so the next pick skips it and lands on the next account —
      // or on the "add another account" popup when there is none.
      line(`      Flow says ${name} is out of video credits — moving to the next account.`);
      if (triesThisClip > loadAccounts().length) break;
      i -= 1;
      continue;
    }
    if (got.refusal === "peak") {
      peak = true;
      line(`      Flow is turning free accounts away right now (peak hours, about 2-5 PM UTC). Nothing was charged. Try again after it passes.`);
      break;
    }
    if (got.refusal === "safety") {
      line(`      FAILED — Flow would not make this prompt: ${got.said.split("\n")[0].slice(0, 160)}`);
      failures += 1;
      continue;
    }
    if (!got.urls.length) {
      line("      FAILED — no video appeared in 10 minutes. Nothing charged to the ledger.");
      failures += 1;
      continue;
    }
    triesThisClip = 0;

    const seen = new Set();
    for (const poster of got.posters) {
      let v;
      try {
        v = await downloadVideo(page, await videoFileOf(page, poster));
      } catch (err) {
        line(`      it rendered, but fetching it failed — ${err.message}`);
        continue;
      }
      const h = createHash("sha256").update(v.bytes).digest("hex");
      if (seen.has(h)) continue;
      seen.add(h);
      // Only a finished video is charged. Flow does not charge failures either.
      updateAccount(acct.id, (a) => spend(a, clip.cost, Date.now()));
      const shown = await readCredits(page);
      // A free account's real balance is never above 50; a bigger number on a
      // free account is an upsell ("get 1,000 credits"), not a balance.
      if (shown !== null && (shown <= FREE_DAILY || acct.plan)) {
        updateAccount(acct.id, (a) => ({ ...a, observed: { credits: shown, at: Date.now() } }));
      }
      const left = creditsLeft(loadAccounts().find((a) => a.id === acct.id), Date.now());
      const made = {
        index: clips.length + 1,
        bytes: v.bytes,
        contentType: v.contentType,
        ext: v.ext,
        model: clip.label,
        seconds: clip.seconds,
        res: clip.res,
        account: name,
        accountId: acct.id,
        cost: clip.cost,
        left,
      };
      clips.push(made);
      const said = await onClip?.(made);
      line(`      ${said || "made"}   (${left} credits left on ${name} today)`);
    }
    if (seen.size > 1) line(`      (Flow made ${seen.size} different videos for this prompt — all kept, all charged)`);
  }

  return { clips, notes, asked: count, failures, needAccount: needAccountRaised && clips.length < count, peak, clip };
}
