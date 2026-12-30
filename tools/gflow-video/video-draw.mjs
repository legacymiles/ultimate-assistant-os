// ---------------------------------------------------------------------------
// The ONLY file that knows what Flow's VIDEO screen looks like.
//
// Same split as gflow image: when Google redesigns Flow, this file is the one
// to fix and nothing else should need touching. Where the image and video
// screens are the same thing, the measured image helpers are imported rather
// than re-guessed: the prompt box, the generate button, the walkthrough shield,
// the settings panel that will not close, uploading a file.
//
// STATUS OF THE SELECTORS BELOW: measured on 2026-12-30 against the live app
// with a signed-in account, and proved by a real Veo 3.1 Lite clip made, found
// and downloaded (8 s, 1280x720, H.264 + AAC). `node video.mjs recon` dumps
// every control on the live screen so a future miss is fixed from evidence.
//
// Facts from the help pages that shape this:
//   - the model is chosen by "click the model name" (answer/16353334)
//   - frames: "+ Add start frame" and "+ Add end frame"
//   - settings carry "Number of outputs you want" — forced to 1 here, because
//     gflow image found Flow defaulting to x2, which doubles what a prompt costs
//   - a failed or refused generation costs nothing, so nothing is charged
//     until a finished video is actually in hand
// ---------------------------------------------------------------------------

import {
  attachUpload,
  clearWalkthrough,
  closeSettingsPanel,
  projectUrlOf,
  submitPrompt,
} from "../jarvis-flow/flow-draw.mjs";

export { projectUrlOf, submitPrompt };

export const FLOW_HOME = "https://flow.google.com/";

const PROMPT = '[contenteditable="true"]';

// ---------------------------------------------------------------------------
// Pure helpers — tested.
// ---------------------------------------------------------------------------

/**
 * What a message on Flow's screen means for the account.
 *
 *   credits  out of video credits — move to the next account
 *   peak     free accounts are turned away 2-5 PM UTC — no account change helps
 *            unless one is on a paid plan
 *   safety   the prompt was blocked — no account change helps either
 *   null     nothing we recognise
 */
export function classifyRefusal(text) {
  const t = String(text ?? "").toLowerCase();
  if (!t) return null;
  if (/(not enough|have enough|out of|no more|insufficient|run out of|ran out of)\s+(ai\s+)?credits|credits?\s+(left|remaining)\s*:?\s*0\b|need more credits|daily (credit )?limit|reached your (daily )?limit/.test(t)) return "credits";
  if (/peak (hours|times|demand)|high demand|try again later|currently unavailable for (free|your)/.test(t)) return "peak";
  if (/(violat|policy|safety|couldn'?t generate|could not generate|blocked|not allowed|prohibited use)/.test(t)) return "safety";
  return null;
}

/** The credit balance Flow is showing, from page text, or null. */
export function readCreditsFrom(text) {
  const t = String(text ?? "");
  const m = /(\d[\d,]{0,6})\s*(?:ai\s+|google flow\s+)?credits?\b/i.exec(t) || /credits?\s*[:·]?\s*(\d[\d,]{0,6})\b/i.exec(t);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) && n >= 0 && n < 1_000_000 ? n : null;
}

/** Real MP4 bytes, not an HTML sign-in page saved as .mp4. */
export function isVideo(bytes) {
  if (!bytes || bytes.length < 12) return false;
  const b = Buffer.from(bytes);
  if (b.slice(4, 8).toString("latin1") === "ftyp") return true; // mp4 / mov
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return true; // webm
  return false;
}

/** `blob:` and media URLs differ only by a size/token suffix sometimes. */
export function videoKey(url) {
  return String(url).replace(/[?#].*$/, "");
}

// ---------------------------------------------------------------------------
// The live screen.
// ---------------------------------------------------------------------------

async function clickFirstText(page, patterns, { scope = "", timeout = 6000 } = {}) {
  for (const re of patterns) {
    const loc = page.locator(`${scope} button:visible, ${scope} [role="button"]:visible, ${scope} [role="menuitem"]:visible, ${scope} [role="option"]:visible, ${scope} [role="radio"]:visible, ${scope} [role="tab"]:visible, ${scope} mat-option:visible`.trim()).filter({ hasText: re }).first();
    if (await loc.count().catch(() => 0)) {
      await loc.click({ timeout }).catch(() => {});
      await page.waitForTimeout(1200);
      return true;
    }
  }
  return false;
}

async function dismissBanners(page) {
  const closes = page.locator('button[aria-label="Dismiss"]:visible, .upsell-card-close-button:visible');
  const n = Math.min(await closes.count().catch(() => 0), 5);
  for (let i = 0; i < n; i += 1) await closes.nth(0).click({ timeout: 2000 }).catch(() => {});
}

/**
 * The account's own Flow project, opened, with its composer ready.
 *
 * Measured 2026-12-30: video is made from a PROJECT's agent composer
 * ("Describe your goal"). Home's "Create Video" card works too but files every
 * clip in a new project; one project per account keeps the tiles in one place,
 * so a new tile is easy to tell from an old one. Creating a project is free.
 *
 * Returns { ok, projectUrl, created, mode }.
 */
export async function openVideoComposer(page, { projectUrl } = {}) {
  let created = false;
  if (projectUrl) {
    if (!page.url().startsWith(projectUrl)) await page.goto(projectUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForTimeout(6000);
  }
  // A deleted project bounces to home: make a fresh one.
  if (!/\/project\//.test(page.url())) {
    if (!page.url().startsWith(FLOW_HOME)) await page.goto(FLOW_HOME, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForTimeout(6000);
    await clearWalkthrough(page);
    await skipTour(page);
    await page.locator("button[role=tab]").filter({ hasText: /Projects/ }).first().click({ timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(2500);
    await page.locator("flow-projects-grid button").filter({ hasText: /New project/i }).first().click({ timeout: 10_000 });
    await page.waitForURL(/\/project\//, { timeout: 30_000 });
    await page.waitForTimeout(5000);
    created = true;
  }
  await clearWalkthrough(page);
  await skipTour(page);
  await dismissBanners(page);
  await page.locator(`${PROMPT}:visible`).first().waitFor({ state: "visible", timeout: 30_000 });
  return { ok: true, projectUrl: projectUrlOf(page), created, mode: created ? "new project" : "project" };
}

/** Flow's first-run tour ("1/3 Welcome to the new Flow…") sits outside the overlay the image helper clears. */
async function skipTour(page) {
  for (let i = 0; i < 4; i += 1) {
    const b = page.locator("button:visible").filter({ hasText: /^\s*(skip|got it|done|close tour)\s*$/i }).first();
    if (!(await b.count().catch(() => 0))) return;
    await b.click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(800);
  }
}

/**
 * Agent settings → never ask permission, then Video defaults → model, aspect, x1.
 *
 * Measured 2026-12-30 on the live project screen:
 *   button[aria-label="Agent settings"]  (inside flow-agent-panel)
 *   "When do you want the agent to ask for permission…"  Always | Never  (mat-button-toggle)
 *   flow-generation-defaults-rows button "Video defaults  Omni 1.2 Flash, 16:9, 1 output"
 *     → radios "Omni 1.2 Flash" / "Veo 3.1 - Lite", toggles "16:9" / "9:16", "x1".."x4"
 * There is no length or resolution control there: those go in the prompt.
 * Every step reports whether it really applied.
 */
export async function setVideoSettings(page, { picker, aspect = "16:9", outputs = 1 } = {}) {
  const did = { opened: false, never: false, model: false, aspect: false, outputs: false, summary: "", closed: false };
  const gear = page.locator('flow-agent-panel button[aria-label="Agent settings"], button[aria-label="Agent settings"]').first();
  if (!(await gear.count().catch(() => 0))) return did;
  await gear.click({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(2500);
  did.opened = true;

  const never = page.locator("mat-button-toggle button").filter({ hasText: /Never/ }).first();
  if (await never.count().catch(() => 0)) {
    await never.click({ timeout: 5000 }).catch(() => {});
    did.never = true;
    await page.waitForTimeout(800);
  }

  const row = page.locator("flow-generation-defaults-rows button").filter({ hasText: /Video defaults/i }).first();
  if (await row.count().catch(() => 0)) {
    await row.click({ timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(2500);
    if (picker) {
      const r = page.getByText(new RegExp(escapeRe(picker).replace(/\\ /g, "\\s*"), "i")).filter({ visible: true }).first();
      if (await r.count().catch(() => 0)) {
        await r.click({ timeout: 6000 }).catch(() => {});
        did.model = true;
        await page.waitForTimeout(900);
      }
    }
    const a = page.locator("mat-button-toggle button").filter({ hasText: new RegExp(escapeRe(aspect)) }).first();
    if (await a.count().catch(() => 0)) {
      await a.click({ timeout: 5000 }).catch(() => {});
      did.aspect = true;
    }
    const o = page.locator("mat-button-toggle button").filter({ hasText: new RegExp(`^\\s*x${outputs}\\s*$`) }).first();
    if (await o.count().catch(() => 0)) {
      await o.click({ timeout: 5000 }).catch(() => {});
      did.outputs = true;
    }
    await page.waitForTimeout(1000);
    const back = page.locator('flow-agent-panel button[aria-label="Back"]').first();
    if (await back.count().catch(() => 0)) {
      await back.click({ timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(1500);
    }
    did.summary = ((await page.locator("flow-generation-defaults-rows button").filter({ hasText: /Video defaults/i }).first().innerText().catch(() => "")) || "").replace(/\b(videocam|arrow_forward|chevron_right|[a-z]+_[a-z_]+)\b/g, "").replace(/\s+/g, " ").trim();
  }
  did.closed = await closeSettingsPanel(page);
  return did;
}

/**
 * What the agent is told. Flow's agent composer takes plain words, and has no
 * length or resolution control, so both ride in the sentence.
 */
export function videoPrompt({ prompt, seconds, res, startFrame, endFrame, refs = 0 }) {
  const bits = [`Make one short video${seconds ? ` (${seconds} seconds${res ? `, ${res}p` : ""})` : ""}: ${String(prompt).replace(/\s+/g, " ").trim()}`];
  if (startFrame && endFrame) bits.push("Use the first attached picture as the first frame and the second as the last frame.");
  else if (startFrame) bits.push("Use the attached picture as the first frame.");
  else if (endFrame) bits.push("Use the attached picture as the last frame.");
  if (refs) bits.push("Keep the people and things in the attached reference pictures looking the same.");
  bits.push("Generate it now without asking.");
  return bits.join(" ");
}

/**
 * Put a picture on the start (or end) frame.
 *
 * Google's page names the controls "+ Add start frame" / "+ Add end frame".
 * Clicking one either opens a file chooser directly or a small menu with an
 * Upload item — both are handled. Returns { attached, why }; never throws.
 */
export async function attachFrame(page, filePath, which = "start") {
  if (!filePath) return { attached: false, why: "no picture given" };
  const label = which === "end" ? /add end frame|end frame|last frame/i : /add start frame|start frame|first frame/i;
  const btn = page.locator("button:visible, [role='button']:visible").filter({ hasText: label }).first();
  const byAria = page.locator(`button[aria-label*="${which === "end" ? "end frame" : "start frame"}" i]`).first();
  const target = (await btn.count().catch(() => 0)) ? btn : (await byAria.count().catch(() => 0)) ? byAria : null;
  // The project's agent composer has no frame slots (measured 2026-12-30): the
  // picture goes in as an ingredient and the prompt says which frame it is.
  if (!target) {
    const r = await attachUpload(page, filePath);
    return r.attached ? { attached: true, viaIngredient: true, why: `${which} frame attached as a picture the prompt points at` } : r;
  }

  let chooser = null;
  try {
    [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 8000 }), target.click({ timeout: 6000 })]);
  } catch {
    // A menu opened instead. Pick its upload item.
    try {
      const up = page.locator(".cdk-overlay-container button, .cdk-overlay-container [role='menuitem']").filter({ hasText: /upload/i }).first();
      [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 15_000 }), up.click({ timeout: 6000 })]);
    } catch {
      await page.keyboard.press("Escape").catch(() => {});
      return { attached: false, why: `the ${which} frame control did not offer an upload` };
    }
  }
  await chooser.setFiles(filePath).catch(() => {});
  await page.waitForTimeout(4000);
  const rights = await page.evaluate(() => /Rights to use this image/i.test(document.querySelector(".cdk-overlay-container")?.innerText || "")).catch(() => false);
  if (rights) {
    await page.keyboard.press("Escape").catch(() => {});
    return { attached: false, why: "Flow is asking this account to agree to its upload terms — run `node video.mjs allow-uploads <account>` once" };
  }
  // Some layouts ask to crop/confirm.
  await clickFirstText(page, [/^\s*(done|use|crop|save|confirm|add)\s*$/i], { scope: ".cdk-overlay-container" });
  return { attached: true, why: `${which} frame set` };
}

/** A reference picture ("ingredient"), through the image twin's measured upload. */
export async function attachIngredient(page, filePath) {
  return attachUpload(page, filePath);
}

/**
 * Every FINISHED video tile in the project, by its poster.
 *
 * Measured 2026-12-30: a finished clip is a flow-video-tile whose
 * img.thumbnail points at flow.google.com/asb/… — there is no <video> on the
 * page until a tile is opened. A clip still rendering shows a percentage and
 * no poster, so it is not counted.
 */
export async function videoTiles(page) {
  return page
    .evaluate(() =>
      [...document.querySelectorAll("flow-video-tile img")]
        .map((i) => i.getAttribute("src") || "")
        .filter((u) => u.includes("/asb/")),
    )
    .catch(() => []);
}

/** Kept for old callers: the finished tiles. */
export const videoUrls = videoTiles;

/**
 * Open a tile and read the real file's address.
 *
 * Clicking the tile opens Flow's viewer, whose <video> src is the MP4 on
 * flow-content.google (a signed link, good for a while). Escape closes it.
 */
export async function videoFileOf(page, posterSrc) {
  const tile = page.locator(`flow-video-tile img[src="${posterSrc.replace(/"/g, '\\"')}"]`).first();
  await tile.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
  await tile.click({ timeout: 10_000 });
  const v = page.locator('video[src*="flow-content.google/video/"]').first();
  await v.waitFor({ state: "attached", timeout: 30_000 });
  const src = await v.getAttribute("src");
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForTimeout(1500);
  return src;
}

/** What the agent has said since `fromLength` characters of its panel. */
export async function agentSaid(page, fromLength = 0) {
  const all = await page.evaluate(() => document.querySelector("flow-agent-panel")?.innerText || "").catch(() => "");
  return { all, fresh: all.slice(fromLength) };
}

/** Everything Flow is saying in toasts, snackbars and dialogs right now. */
export async function flowMessages(page) {
  return page
    .evaluate(() => {
      const bits = [];
      for (const el of document.querySelectorAll(".cdk-overlay-container, [role='alert'], [role='status'], mat-snack-bar-container, .mdc-snackbar")) {
        const t = (el.innerText || "").trim();
        if (t) bits.push(t);
      }
      return bits.join("\n");
    })
    .catch(() => "");
}

/** The credit balance on screen, best effort. */
export async function readCredits(page) {
  const text = await page
    .evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll("button, [aria-label], [title]")) {
        const t = `${el.getAttribute("aria-label") || ""} ${el.getAttribute("title") || ""} ${el.innerText || ""}`;
        if (/credit/i.test(t)) out.push(t);
      }
      return out.join("\n");
    })
    .catch(() => "");
  return readCreditsFrom(text);
}

/**
 * Wait for a finished tile that was not there before, or for Flow to refuse.
 *
 * Videos take minutes: about six for Veo 3.1 Lite measured, ten allowed. A
 * refusal is read both from Flow's toasts and from what the agent says back.
 * If the agent asks for permission anyway, its Generate button is pressed.
 * Returns { posters, refusal, said }.
 */
export async function waitForNewVideos(page, before, { timeoutMs = 10 * 60_000, settleMs = 10_000, agentFrom = 0, onTick } = {}) {
  const had = new Set(before);
  const fresh = async () => (await videoTiles(page)).filter((u) => !had.has(u));
  const deadline = Date.now() + timeoutMs;
  const started = Date.now();
  let got = [];
  let lastTick = 0;
  while (Date.now() < deadline) {
    got = await fresh();
    if (got.length) break;
    const said = `${await flowMessages(page)}\n${(await agentSaid(page, agentFrom)).fresh}`;
    const refusal = classifyRefusal(said);
    if (refusal) return { posters: [], urls: [], refusal, said: said.trim().slice(-400) };
    const go = page.locator("flow-agent-panel button:visible").filter({ hasText: /^\s*(generate|continue|approve|go ahead|yes)\b/i }).first();
    if (await go.count().catch(() => 0)) await go.click({ timeout: 4000 }).catch(() => {});
    if (onTick && Date.now() - lastTick > 30_000) {
      lastTick = Date.now();
      onTick(Math.round((Date.now() - started) / 1000));
    }
    await page.waitForTimeout(5000);
  }
  if (!got.length) return { posters: [], urls: [], refusal: null, said: (await agentSaid(page, agentFrom)).fresh.trim().slice(-400) };
  const until = Date.now() + settleMs;
  while (Date.now() < until) {
    await page.waitForTimeout(3000);
    const again = await fresh();
    if (again.length > got.length) got = again;
  }
  return { posters: got, urls: got, refusal: null, said: "" };
}

/**
 * The video's bytes, through the PAGE so the profile's cookies go with it.
 *
 * A `blob:` URL only exists inside the tab, so that case is read in the page
 * and handed back as base64. Either way the bytes are checked to really be a
 * video — a redirect to a sign-in page must never be saved as an .mp4.
 */
export async function downloadVideo(page, url) {
  let bytes;
  let type = "";
  if (url.startsWith("blob:")) {
    const b64 = await page.evaluate(async (u) => {
      const r = await fetch(u);
      const buf = new Uint8Array(await r.arrayBuffer());
      let s = "";
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return { b64: btoa(s), type: r.headers.get("content-type") || "" };
    }, url);
    bytes = Buffer.from(b64.b64, "base64");
    type = b64.type;
  } else {
    const res = await page.request.get(url, { timeout: 120_000 });
    if (!res.ok()) throw new Error(`Flow returned ${res.status()} for the finished video.`);
    bytes = await res.body();
    type = res.headers()["content-type"] || "";
  }
  if (!isVideo(bytes)) throw new Error(`Flow returned ${type || "something"} that is not a video (${bytes.length} bytes).`);
  return { bytes, contentType: type.startsWith("video/") ? type : "video/mp4", ext: /webm/.test(type) ? "webm" : "mp4" };
}

/**
 * Every control on the live screen, for fixing a selector from evidence.
 *
 * Text, aria-label, role and the custom element it sits in — exactly what the
 * image twin's selectors were measured from. Spends nothing.
 */
export async function recon(page) {
  return page.evaluate(() => {
    const rows = [];
    for (const el of document.querySelectorAll("button, [role='button'], [role='menuitem'], [role='tab'], [role='radio'], [role='option'], a[href], [contenteditable='true'], video, input")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      let host = el.parentElement;
      while (host && !host.tagName.includes("-")) host = host.parentElement;
      rows.push({
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute("role") || "",
        aria: el.getAttribute("aria-label") || "",
        text: (el.innerText || el.getAttribute("value") || "").replace(/\s+/g, " ").trim().slice(0, 80),
        host: host?.tagName.toLowerCase() || "",
        src: el.tagName === "VIDEO" ? el.currentSrc || el.src : undefined,
      });
    }
    return { url: location.href, controls: rows };
  });
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
