// ---------------------------------------------------------------------------
// What a clip costs, and which Google account still has the credits for it.
//
// gflow video is gflow image's twin, and the one place they MUST differ is
// here. Images and videos are rationed by Google on two separate meters:
//
//   images  "All image generations and upscales in Google Flow currently cost
//            0 credits." — their own daily caps per model (flow-quota.mjs).
//   videos  credits. "you receive only 50 Google Flow credits per day" with no
//            plan; the daily refresh "is triggered by your first generation"
//            and unused credits "don't roll over."
//            (support.google.com/flow/answer/16526234, read 2026-12-30)
//
// So spending every video credit on an account leaves its pictures untouched,
// and drawing 400 pictures leaves its videos untouched. The owner asked for
// exactly that ("if the video quota is used up for the day then images can
// still be created ... vice versa"), and it is true because the two ledgers
// are separate files counting separate things — never one shared counter.
//
// 50 credits is FIVE Veo 3.1 Lite clips a day. That is why the account is not
// one account here but a LIST: when one runs dry the next one draws, and when
// every one is dry the owner is asked to add another (video-notify.mjs). The
// image twin never needed this; at 20 + 400 a day it rarely runs out.
//
// PURE. No browser, no disk, `now` always passed in — so a 24-hour window is a
// test case, not a day spent waiting.
// ---------------------------------------------------------------------------

/** Flow's free daily credits — with OR without a subscription. */
export const FREE_DAILY = 50;

/** The daily refresh: 24 hours after the first generation of the window. */
export const WINDOW_MS = 24 * 60 * 60 * 1000;

export const PLANS = /** @type {const} */ ({ NONE: "none", PLUS: "plus", PRO: "pro", ULTRA: "ultra" });

/**
 * The video models Flow offers, by what Google's own pages call them.
 *
 * `picker` is the text the model menu shows, which video-draw.mjs clicks on.
 * Prices from the "Learn about credit costs" table (same help page):
 *
 *   Veo 3.1 Lite  720p only, 4/6/8 s. 10 credits a clip (5 on Ultra).
 *   Omni Flash    360p: 1 credit a second; 720p: 3 a second. 3-10 s for
 *                 everyone, up to 15 s on a paid plan, with the 11th-15th
 *                 seconds at double rate.
 *
 * Lite is the default because a fixed 10 credits buys 8 s of 720p with sound;
 * the same 8 s on Omni at 720p is 24 credits.
 */
export const MODELS = {
  lite: {
    id: "lite",
    label: "Veo 3.1 Lite",
    picker: "Veo 3.1 - Lite",
    res: [720],
    lengths: [4, 6, 8],
    defaultSeconds: 8,
    defaultRes: 720,
  },
  omni: {
    id: "omni",
    label: "Omni Flash 1.2",
    picker: "Omni 1.2 Flash",
    res: [360, 720],
    lengths: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    defaultSeconds: 8,
    defaultRes: 720,
  },
};

/** The model a caller means, from whatever they typed. Unknown → Lite. */
export function modelFromName(name) {
  const k = String(name ?? "").trim().toLowerCase();
  if (!k) return MODELS.lite;
  if (/omni/.test(k)) return MODELS.omni;
  if (/lite|veo/.test(k)) return MODELS.lite;
  return MODELS.lite;
}

const isPaid = (plan) => plan === PLANS.PLUS || plan === PLANS.PRO || plan === PLANS.ULTRA;

/**
 * Snap a request onto what the model can actually make, saying what moved.
 *
 * A 10-second Lite clip does not exist; asking for one and silently getting 8
 * would be the "pick that was ignored" the owner has reported twice elsewhere.
 * So the clip is snapped AND the note says so.
 */
export function normaliseClip({ model = "lite", seconds, res, aspect = "16:9", plan = PLANS.NONE } = {}) {
  const m = typeof model === "string" ? modelFromName(model) : model ?? MODELS.lite;
  const notes = [];

  let lengths = m.lengths;
  if (m.id === "omni" && !isPaid(plan)) lengths = lengths.filter((s) => s <= 10);
  const want = Number(seconds) || m.defaultSeconds;
  // The longest length that is not longer than asked — never spend more than
  // was asked for — or the shortest there is when even that is too long.
  const s = [...lengths].reverse().find((x) => x <= want) ?? lengths[0];
  if (s !== want && seconds) {
    notes.push(
      m.id === "omni" && want > 10 && !isPaid(plan)
        ? `Omni Flash makes up to 10 s without a paid plan, so this clip is ${s} s.`
        : `${m.label} makes ${lengths.join("/")} s clips, so this one is ${s} s (you asked for ${want}).`,
    );
  }

  const wantRes = Number(String(res ?? "").replace(/p$/i, "")) || m.defaultRes;
  const r = m.res.includes(wantRes) ? wantRes : m.defaultRes;
  if (res && r !== wantRes) notes.push(`${m.label} makes ${m.res.join("p/")}p, so this clip is ${r}p.`);

  const a = aspect === "9:16" || aspect === "portrait" ? "9:16" : "16:9";

  return { model: m.id, label: m.label, picker: m.picker, seconds: s, res: r, aspect: a, cost: clipCost({ model: m.id, seconds: s, res: r, plan }), notes };
}

/** Credits one clip costs, from Google's own table. */
export function clipCost({ model = "lite", seconds = 8, res = 720, plan = PLANS.NONE } = {}) {
  if (model === "lite") return plan === PLANS.ULTRA ? 5 : 10;
  const per = Number(res) >= 720 ? 3 : 1;
  const s = Math.max(1, Math.round(Number(seconds) || 8));
  return per * Math.min(s, 10) + per * 2 * Math.max(0, s - 10);
}

// ---------------------------------------------------------------------------
// One account's meter.
//
// An account carries:
//   spends        [{ at, credits }] — every clip WE made on it
//   observed      { credits, at } | null — what Flow's own screen last said
//   exhaustedUntil  epoch ms | null — Flow itself refused for lack of credits
//   session       { state: "in"|"out"|"unknown", at }
// ---------------------------------------------------------------------------

/** The open 24-hour window's first spend, or null when none is open. */
export function windowStart(account, now) {
  const spends = (account?.spends ?? []).filter((s) => typeof s.at === "number").sort((a, b) => a.at - b.at);
  // Walk forward: a spend 24 h or more after the window opened starts a new one.
  let start = null;
  for (const s of spends) {
    if (start === null || s.at - start >= WINDOW_MS) start = s.at;
  }
  if (start === null || now - start >= WINDOW_MS) return null;
  return start;
}

/** When this account's credits come back, or null when nothing is spent. */
export function resetsAt(account, now) {
  const start = windowStart(account, now);
  const byLedger = start === null ? null : start + WINDOW_MS;
  const refused = account?.exhaustedUntil && account.exhaustedUntil > now ? account.exhaustedUntil : null;
  if (byLedger && refused) return Math.max(byLedger, refused);
  return byLedger ?? refused;
}

/**
 * Credits left on this account right now.
 *
 * Three sources, most trusted first:
 *   1. Flow said "not enough credits" → 0 until that clears. Flow is the
 *      authority; our ledger is a guide.
 *   2. Flow's screen showed a balance inside this window → that, minus what we
 *      have spent since. This is also how a paid plan's monthly credits are
 *      counted without our needing to know the billing date.
 *   3. Otherwise the free 50, minus our own spends in the window.
 */
export function creditsLeft(account, now) {
  if (account?.exhaustedUntil && account.exhaustedUntil > now) return 0;
  const start = windowStart(account, now);
  const spends = (account?.spends ?? []).filter((s) => start !== null && s.at >= start);
  const obs = account?.observed;
  if (obs && typeof obs.credits === "number" && typeof obs.at === "number" && now - obs.at < WINDOW_MS) {
    const after = (account?.spends ?? []).filter((s) => s.at > obs.at).reduce((n, s) => n + s.credits, 0);
    return Math.max(0, obs.credits - after);
  }
  const used = spends.reduce((n, s) => n + (Number(s.credits) || 0), 0);
  return Math.max(0, FREE_DAILY - used);
}

/** Count one SUCCESSFUL clip. Returns a new account; never mutates. */
export function spend(account, credits, now) {
  return { ...account, spends: [...(account?.spends ?? []), { at: now, credits }] };
}

/** Flow refused for lack of credits: nothing more from this one until it resets. */
export function markExhausted(account, now) {
  const start = windowStart(account, now);
  return { ...account, exhaustedUntil: start !== null ? start + WINDOW_MS : now + WINDOW_MS };
}

/** Drop spends older than any window that could still matter. */
export function pruneSpends(account, now) {
  return { ...account, spends: (account?.spends ?? []).filter((s) => now - s.at < 2 * WINDOW_MS) };
}

/**
 * Is this account worth trying at all? A signed-out one is skipped, not fatal.
 *
 * An account that has NEVER been signed in (added, then the sign-in window was
 * closed or would not open) is not usable either. Counting it was a real bug,
 * caught by pressing the popup's button on a machine with no browser: the
 * popup went from "out of credits" to "5 video clips left today" off an
 * account that could not make one.
 */
export function usable(account) {
  if (!account || account.disabled === true) return false;
  const s = account.session ?? {};
  if (s.state === "out") return false;
  return s.state === "in" || (typeof s.at === "number" && s.at > 0);
}

/** Added but never signed in. */
export function neverSignedIn(account) {
  const s = account?.session ?? {};
  return s.state !== "in" && s.state !== "out" && !(s.at > 0);
}

/**
 * The account that should make the next clip, or why none can.
 *
 * In the order they were added — the first account is drained before the
 * second is touched, so "which one did that clip come from" has a boring
 * answer, and the spare accounts stay fresh for the day the first one runs out.
 *
 * @returns {{ account: object|null, why: string, soonest: number|null }}
 */
export function pickAccount(accounts, cost, now) {
  const list = Array.isArray(accounts) ? accounts : [];
  if (!list.length) return { account: null, why: "none", soonest: null };
  for (const a of list) {
    if (usable(a) && creditsLeft(a, now) >= cost) return { account: a, why: "ok", soonest: null };
  }
  const resets = list.map((a) => resetsAt(a, now)).filter(Boolean);
  const soonest = resets.length ? Math.min(...resets) : null;
  const allOut = list.every((a) => !usable(a));
  return { account: null, why: allOut ? "signed-out" : "spent", soonest };
}

/**
 * Which account makes each clip of a batch, simulated before anything runs.
 *
 * A batch of eight on two fresh free accounts is five on the first, three on
 * the second — and a batch of twelve is ten plus "two more need another
 * account", known before the first credit is spent rather than discovered at
 * clip eleven.
 */
export function planBatch({ count = 1, cost = 10, accounts = [], now }) {
  let sim = (accounts ?? []).map((a) => ({ ...a }));
  const steps = [];
  for (let i = 0; i < Math.max(1, Math.floor(Number(count) || 1)); i += 1) {
    const pick = pickAccount(sim, cost, now);
    if (pick.account) {
      steps.push({ index: i, accountId: pick.account.id, cost });
      sim = sim.map((a) => (a.id === pick.account.id ? spend(a, cost, now) : a));
    } else {
      steps.push({ index: i, accountId: null, cost, why: pick.why });
    }
  }
  const short = steps.filter((s) => !s.accountId).length;
  return { steps, short };
}

/** Free accounts may be refused video 2-5 PM UTC. */
export function inPeakHours(now) {
  const h = new Date(now).getUTCHours();
  return h >= 14 && h < 17;
}

/** One readable line per account, for `video.mjs quota` and the popup. */
export function summary(accounts, now, { cost = 10 } = {}) {
  return (accounts ?? []).map((a, i) => {
    const left = creditsLeft(a, now);
    const at = resetsAt(a, now);
    const clips = Math.floor(left / cost);
    const name = a.email || a.label || `Account ${i + 1}`;
    const fresh = neverSignedIn(a);
    const state = a.session?.state === "out" ? "signed out" : a.session?.state === "in" ? "signed in" : "not checked yet";
    return {
      id: a.id,
      name,
      left,
      clips: usable(a) ? clips : 0,
      resetsAt: at,
      state: fresh ? "new" : a.session?.state ?? "unknown",
      text: fresh
        ? `${name}: not signed in yet — finish signing in to use its credits`
        : a.session?.state === "out"
          ? `${name}: signed out — sign it in again to use its credits`
          : `${name}: ${left} of ${FREE_DAILY}${left > FREE_DAILY ? "+" : ""} credits (${clips} clip${clips === 1 ? "" : "s"})${at ? ` — back ${new Date(at).toLocaleString()}` : ""} · ${state}`,
    };
  });
}

/** Total clips the whole roster can still make right now. */
export function clipsLeft(accounts, now, cost = 10) {
  return (accounts ?? []).filter(usable).reduce((n, a) => n + Math.floor(creditsLeft(a, now) / cost), 0);
}
