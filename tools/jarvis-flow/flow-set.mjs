// ---------------------------------------------------------------------------
// Which model draws which image of a set.
//
// The owner's rule, 2026-12-18: "only the first image is generated with nb3
// then then the second goes to nano 2.1."
//
// That is per SET, not per day, and it is the whole reason this is worth
// building. Nano Banana 3 is the scarce pool (20/day with no plan, 150/day on
// Pro) and the good one. Nano Banana 2.1 is the plentiful pool (400 / 1,000 a
// day). So the first image of a set is drawn on NB3 to establish the look, and
// is then ATTACHED AS A REFERENCE to every later image in the set, which are
// drawn on 2.1. A set of six costs one NB3 call instead of six, and the five
// cheap ones inherit the good one's look.
//
// Spending NB3 on all six would burn a third of a no-plan day on one set and
// still give six images that do not match each other, because nothing tied
// them together.
//
// THE LEAK THAT RULE DID NOT COVER, and the owner's correction (2026-12-24:
// "sessions are using gflow but they use nano 3 ... it needs to immediately
// switch to nano 2.1"): the ladder was per SET, and a session that draws one
// image at a time starts a new set every call, so every call led on NB3. Ten
// one-off draws spent ten of the twenty. Half a day's good pool, gone, with
// nobody doing anything wrong.
//
// So the lead is now rationed per DAY as well as per set: NB3 leads
// `NB3_LEADS_PER_DAY` times inside the ledger's own 24-hour window, and every
// set after that leads on 2.1. A caller that genuinely needs the good model
// says so -- `--model nb3` / `pin` skips the ladder entirely, which is the
// whole reason pinning exists. Deliberate beats accidental.
//
// This file is PURE. It plans; `flow.mjs` executes. Consumption is simulated
// through `quota.record` as it plans, so asking for more images than the pools
// can serve produces a plan that steps down part-way rather than a plan that
// fails half-executed.
// ---------------------------------------------------------------------------

import { PLANS, POOLS, available, record, remaining, usedToday } from "./flow-quota.mjs";

/** What Flow's own model picker calls each pool. `flow-draw` selects by this. */
export const FLOW_MODEL = {
  [POOLS.NB3_1K]: "Nano Banana 3",
  [POOLS.NB3_2K]: "Nano Banana 3",
  [POOLS.NB21]: "Nano Banana 2.1",
};

/**
 * How many sets a day may LEAD on Nano Banana 3 before the ladder holds it back.
 *
 * One, by the owner's rule. The pool is 20 a day; this is not about running out,
 * it is about not spending the good model on work nobody asked to be good.
 * Raising it is one number -- but raise it only if the owner says so.
 */
export const NB3_LEADS_PER_DAY = 1;

/** Where one image of the set gets drawn. */
export const LANES = /** @type {const} */ ({ FLOW: "flow", WANGP: "wangp" });

/**
 * Plan a set.
 *
 * @param {object} input
 * @param {number} input.count       how many images the caller wants
 * @param {string} input.plan        PLANS.NONE | PRO | ULTRA
 * @param {object} input.ledger      the quota ledger
 * @param {number} input.now         epoch ms
 * @param {"1k"|"2k"} [input.size]   native size for the lead image
 * @param {string}  [input.pin]      force every image onto one pool
 * @returns {{steps: object[], ledger: object, notes: string[]}}
 */
export function planSet({ count, plan = PLANS.NONE, ledger, now, size = "1k", pin } = {}) {
  const n = Math.max(1, Math.floor(Number(count) || 1));
  const notes = [];
  const steps = [];
  let led = ledger;

  const leadPool = size === "2k" ? POOLS.NB3_2K : POOLS.NB3_1K;

  // A pin overrides the ladder entirely — "draw all six on 2.1" is a reasonable
  // thing to want, and the ladder should not quietly refuse it.
  if (pin) {
    for (let i = 0; i < n; i += 1) {
      const can = available(pin, plan) && remaining(led, pin, plan, now) > 0;
      if (can) {
        steps.push(step(i, LANES.FLOW, pin, i > 0, `pinned to ${FLOW_MODEL[pin] ?? pin}`));
        led = record(led, pin, now);
      } else {
        steps.push(step(i, LANES.WANGP, null, false, `${FLOW_MODEL[pin] ?? pin} is spent, so Flux 2 drew this`));
      }
    }
    if (steps.some((s) => s.lane === LANES.WANGP)) notes.push(`The pinned pool ran out part-way through the set.`);
    return { steps, ledger: led, notes };
  }

  // --- the lead image: NB3 if the pool allows it, otherwise down the ladder.
  let leadRef = false;
  if (!available(leadPool, plan)) {
    notes.push(
      size === "2k"
        ? `Native 2K is not available on the ${plan} plan, so the set leads on 1K.`
        : `Nano Banana 3 is not available on the ${plan} plan.`,
    );
  }

  // Has Nano Banana 3 already led a set inside the open window? If so this set
  // leads on 2.1, however many NB3 images are technically left.
  const nb3Today = usedToday(led, POOLS.NB3_1K, now) + usedToday(led, POOLS.NB3_2K, now);
  const nb3Open = nb3Today < NB3_LEADS_PER_DAY;

  const leadOn = pickLead(led, plan, now, leadPool, nb3Open);
  if (leadOn === leadPool) {
    steps.push(step(0, LANES.FLOW, leadPool, false, "lead image — Nano Banana 3 sets the look"));
    led = record(led, leadPool, now);
    leadRef = true;
  } else if (leadOn === POOLS.NB3_1K) {
    // Asked for 2K, only 1K is left or offered. Still NB3, still the good model.
    steps.push(step(0, LANES.FLOW, POOLS.NB3_1K, false, "lead image — Nano Banana 3 at 1K"));
    led = record(led, POOLS.NB3_1K, now);
    leadRef = true;
    notes.push("Native 2K was unavailable, so the lead image was drawn at 1K.");
  } else if (leadOn === POOLS.NB21) {
    // Held back and spent look identical in the output unless you say which,
    // and they need opposite responses: one is "pin it if you meant it", the
    // other is "come back tomorrow".
    // Read the real cause rather than inferring it from the budget: pinning can
    // empty the pool without ever taking the lead path, so "spent" and "held
    // back" are both reachable and they need opposite responses — one is "pin
    // it if you meant it", the other is "come back tomorrow".
    const dry = remaining(led, POOLS.NB3_1K, plan, now) === 0;
    const why = dry
      ? "Nano Banana 3 is spent, so 2.1 leads instead"
      : "Nano Banana 3 already drew today, so 2.1 leads — pin it if this one needs the good model";
    steps.push(step(0, LANES.FLOW, POOLS.NB21, false, why));
    led = record(led, POOLS.NB21, now);
    leadRef = true;
    notes.push(
      dry
        ? "Nano Banana 3's daily pool is spent — the set leads on 2.1, so it will be a notch less sharp."
        : "Nano Banana 3 has already drawn today, so this set leads on 2.1 to keep the 20-a-day pool for work that needs it. " +
          "Ask for it by name (`--model nb3`, or `\"model\": \"nb3\"`) when an image really has to be the good one.",
    );
  } else {
    steps.push(step(0, LANES.WANGP, null, false, "both Flow pools are spent, so Flux 2 drew this"));
    notes.push("Both Flow pools are spent. The whole set fell back to Flux 2 on your PC — free, but not Nano Banana.");
  }

  // --- the rest of the set: 2.1, carrying the lead as a reference.
  for (let i = 1; i < n; i += 1) {
    if (remaining(led, POOLS.NB21, plan, now) > 0) {
      steps.push(
        step(i, LANES.FLOW, POOLS.NB21, leadRef, leadRef ? "2.1, matched to the lead image" : "2.1"),
      );
      led = record(led, POOLS.NB21, now);
    } else {
      steps.push(step(i, LANES.WANGP, null, false, "2.1's daily pool is spent, so Flux 2 drew this"));
    }
  }

  if (steps.slice(1).some((s) => s.lane === LANES.WANGP) && !notes.length) {
    notes.push("2.1's daily pool ran out part-way through the set; the remainder was drawn on your PC.");
  }

  return { steps, ledger: led, notes };
}

/** The best pool still open for the lead image, or null for none. */
function pickLead(ledger, plan, now, wanted, nb3Open = true) {
  const ladder = !nb3Open
    ? [POOLS.NB21]
    : wanted === POOLS.NB3_2K
      ? [POOLS.NB3_2K, POOLS.NB3_1K, POOLS.NB21]
      : [POOLS.NB3_1K, POOLS.NB21];
  for (const pool of ladder) {
    if (available(pool, plan) && remaining(ledger, pool, plan, now) > 0) return pool;
  }
  return null;
}

function step(index, lane, pool, reference, why) {
  return { index, lane, pool, model: pool ? FLOW_MODEL[pool] : "Flux 2 Klein", reference, why };
}

/** True when nothing in this plan reaches Flow at all. */
export function allFellBack(steps) {
  return steps.length > 0 && steps.every((s) => s.lane === LANES.WANGP);
}

/**
 * Turn every remaining Flow step into a local one.
 *
 * Being signed out of Google is not a different KIND of problem from a spent
 * pool: in both cases Flow cannot draw this image and Flux 2 can. The run loop
 * used to `break` on a signed-out session and hand the caller
 * "Not signed in. Run `node flow.mjs signin` first." — a shell instruction, to
 * a hub page that has no shell. A workflow died for a session it had no way to
 * renew, with a free local drawer sitting idle.
 *
 * So it steps down the same ladder a spent pool steps down, and the sign-in is
 * asked for ALONGSIDE the pictures instead of INSTEAD of them.
 *
 * @param {object[]} steps
 * @param {object} [opts]
 * @param {number} [opts.from]  first index to rewrite; earlier ones already drew
 * @param {string} [opts.why]   what the log line should say
 */
export function fallBackToLocal(steps, { from = 0, why = "Flow is signed out, so Flux 2 drew this" } = {}) {
  return steps.map((s, i) =>
    i >= from && s.lane === LANES.FLOW
      ? { ...s, lane: LANES.WANGP, pool: null, model: "Flux 2 Klein", reference: false, why }
      : s,
  );
}
