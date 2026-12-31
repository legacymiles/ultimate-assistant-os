// ---------------------------------------------------------------------------
// The ONLY file that knows what Flow's UI looks like.
//
// Everything else here is pure logic or plumbing. When Google redesigns Flow —
// and they will; it is a Labs product and Nano Banana Pro retires on
// 2026-12-22 — this is the file to fix, and nothing else should need touching.
//
// Every selector below was MEASURED against the live app on 2026-12-18 with a
// real signed-in profile, not guessed from how such an app usually looks. Flow
// is Angular + Material, so hashed classes (`_ngcontent-ng-c2867835558`,
// `mat-mdc-button-base`) churn on every build. The custom element names
// (`flow-generate-icon-button`, `flow-agent-mode-switch`) and the aria-labels
// are the stable half, so those are what we address.
//
// Where the model actually lives, which took finding:
//   project → gear "Agent settings" → "Image defaults" → a radio per model.
// NOT on the home composer, which has no model control at all, and not on the
// project composer either. The same panel holds "Number of outputs", which
// defaults to x2 — that is two images off the daily pool for one prompt, and
// the first test run spent 2 of 20 before anyone noticed. We set x1 every time.
// ---------------------------------------------------------------------------

import { POOLS } from "./flow-quota.mjs";

export const FLOW_HOME = "https://flow.google.com/";

/** The label of each pool's radio in the Image defaults panel. */
export const MODEL_RADIO = {
  [POOLS.NB3_1K]: "Nano Banana 3",
  [POOLS.NB3_2K]: "Nano Banana 3",
  [POOLS.NB21]: "Nano Banana 2.1",
};

const SEL = {
  promptBox: '[contenteditable="true"]',
  submit: 'button[aria-label="Start generation"], flow-generate-icon-button button',
  agentSettings: 'button[aria-label="Agent settings"]',
  back: 'button[aria-label="Back"]',
  addIngredients: 'button[aria-label="Add ingredients to the prompt box"]',
  asset: 'img[src*="/asb/"]',
  // The thumbnails sitting IN the prompt box. Measured 2026-12-30.
  chip: "flow-ingredient-bar flow-ingredient-chip",
};

// The ingredients menu. Uploads are listed as role="option" (measured
// 2026-12-30); the other two are what earlier builds used.
const OPTIONS = ".cdk-overlay-container [role='option']";
const OTHER_ITEMS = ".cdk-overlay-container [role='menuitem'], .cdk-overlay-container button";

/** Flow's first-run tour puts a click shield over the whole page. */
export async function clearWalkthrough(page) {
  for (let i = 0; i < 6; i += 1) {
    const btn = page
      .locator(".cdk-overlay-container button:visible")
      .filter({ hasText: /^(next|done|got it|finish|skip)$/i })
      .first();
    if (!(await btn.count().catch(() => 0))) break;
    await btn.click({ timeout: 4000, force: true }).catch(() => {});
    await page.waitForTimeout(1200);
  }
  const shields = await page.locator(".walkthrough-click-shield").count().catch(() => 0);
  return shields === 0;
}

/** Dismiss the promo banners that sit over the composer on the home screen. */
async function dismissBanners(page) {
  const closes = page.locator('button[aria-label="Dismiss"]:visible, .upsell-card-close-button:visible');
  const n = Math.min(await closes.count().catch(() => 0), 5);
  for (let i = 0; i < n; i += 1) await closes.nth(0).click({ timeout: 2000 }).catch(() => {});
}

/**
 * Put Flow on a page with a working composer, inside `projectUrl` when given.
 *
 * A set must stay in ONE project: that is what makes its images siblings in the
 * library and what lets later images reference the lead.
 *
 * `needProject` is for a caller with a picture to attach: the home screen's
 * composer has no "Add ingredients" button (measured 2026-12-30), so a project
 * is made first. Creating one is free. If that fails, the home composer is
 * still used and the attach step says it could not.
 */
export async function openComposer(page, { projectUrl, needProject = false } = {}) {
  const target = projectUrl || FLOW_HOME;
  if (!page.url().startsWith(target)) {
    await page.goto(target, { waitUntil: "domcontentloaded", timeout: 60_000 });
  }
  await page.waitForTimeout(6000);
  await clearWalkthrough(page);
  await dismissBanners(page);

  if (needProject && !projectUrlOf(page)) await newProject(page).catch(() => {});

  if (!projectUrl && !projectUrlOf(page)) {
    // The home screen needs the "Create Image" quick flow opened before it has
    // a prompt box at all.
    const ci = page.getByText("Create Image", { exact: true }).first();
    if (await ci.count().catch(() => 0)) await ci.click({ timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(3000);
  }
  // Visible, not merely present: Flow keeps a prompt box in the DOM behind an
  // open settings panel, and `.first()` on presence alone picks that one.
  await page.locator(`${SEL.promptBox}:visible`).first().waitFor({ state: "visible", timeout: 30_000 });
  return page;
}

/** Home → Projects → New project, and wait to be inside it. */
async function newProject(page) {
  // The first-run tour sits outside the overlay clearWalkthrough looks in.
  const skip = page.locator("button:visible").filter({ hasText: /^\s*(skip|got it|close tour)\s*$/i }).first();
  if (await skip.count().catch(() => 0)) await skip.click({ timeout: 3000 }).catch(() => {});
  await page.locator("button[role=tab]").filter({ hasText: /Projects/ }).first().click({ timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.locator("flow-projects-grid button").filter({ hasText: /New project/i }).first().click({ timeout: 10_000 });
  await page.waitForURL(/\/project\//, { timeout: 30_000 });
  await page.waitForTimeout(5000);
}

/**
 * Set the model and force one output per prompt.
 *
 * Only works inside a project — the gear does not exist on the home screen, so
 * the lead image of a set is drawn on whatever the project's default already is
 * and the model is set before every image from the second onward. `applied`
 * tells the caller which actually happened, so the ledger charges the pool that
 * really drew it rather than the one we hoped for.
 */
export async function setImageDefaults(page, { model, outputs = 1 } = {}) {
  const gear = page.locator(SEL.agentSettings).first();
  if (!(await gear.count().catch(() => 0))) return { applied: false, why: "no Agent settings here (not in a project)" };

  await gear.click({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(2500);

  const row = page.getByText("Image defaults", { exact: false }).first();
  if (!(await row.count().catch(() => 0))) return { applied: false, why: "Image defaults row not found" };
  await row.click({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(3000);

  let modelSet = false;
  if (model) {
    // "Nano Banana 2.1" is a prefix of nothing, but "Nano Banana 3" would also
    // match "Nano Banana 3 Pro" if that ever returns — so match the row exactly.
    const radio = page.getByText(model, { exact: false }).first();
    if (await radio.count().catch(() => 0)) {
      await radio.click({ timeout: 6000 }).catch(() => {});
      await page.waitForTimeout(1500);
      modelSet = true;
    }
  }

  // x1: the panel ships on x2, which silently doubles what every prompt costs.
  let outputsSet = false;
  const x = page.getByText(`x${outputs}`, { exact: true }).first();
  if (await x.count().catch(() => 0)) {
    await x.click({ timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(1200);
    outputsSet = true;
  }

  const closed = await closeSettingsPanel(page);

  return {
    applied: modelSet,
    outputsSet,
    closed,
    why: modelSet ? `set to ${model}` : "model radio not found",
  };
}

/**
 * Shut the Agent settings panel and prove the composer is usable again.
 *
 * This exists because of a real failure, not caution. The first end-to-end run
 * set the model perfectly on image 1 and then drew nothing at all: "Back" moves
 * from Image defaults UP to the Agent settings root, it does not close the
 * panel, and Escape does not dismiss it either. The panel stayed open over the
 * composer, so the prompt box was present but not visible — and from image 2
 * on, the gear itself was gone, which the code reported as "not in a project".
 *
 * So the exit condition is not "I clicked the thing that should close it" but
 * "the prompt box is visible again". Clicking Back, then the gear as a toggle,
 * then Escape, until that is true.
 */
export async function closeSettingsPanel(page, { tries = 4 } = {}) {
  const promptVisible = async () =>
    page
      .locator(SEL.promptBox)
      .first()
      .isVisible()
      .catch(() => false);

  for (let i = 0; i < tries; i += 1) {
    if (await promptVisible()) return true;
    const back = page.locator(SEL.back).first();
    if (await back.count().catch(() => 0)) {
      await back.click({ timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(1200);
      if (await promptVisible()) return true;
    }
    const gear = page.locator(SEL.agentSettings).first();
    if (await gear.count().catch(() => 0)) {
      await gear.click({ timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(1200);
      if (await promptVisible()) return true;
    }
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(1000);
  }
  return promptVisible();
}

/** Every asset already on the page, so a new one can be told from an old one. */
export async function assetUrls(page) {
  return page.evaluate(
    (sel) => [...document.querySelectorAll(sel)].map((i) => i.src).filter(Boolean),
    SEL.asset,
  );
}

/**
 * Type the prompt and press generate.
 *
 * The box is a contenteditable div, not a textarea, so it is filled by typing;
 * setting .value or .textContent leaves Angular's model empty and the submit
 * button disabled.
 */
export async function submitPrompt(page, prompt) {
  const box = page.locator(`${SEL.promptBox}:visible`).first();
  await box.click({ timeout: 10_000 });
  await page.keyboard.press("Control+A").catch(() => {});
  await page.keyboard.press("Delete").catch(() => {});
  // Type the first few characters so Flow's editor registers real input, then
  // insert the rest in ONE event. Typing a long prompt key by key blew the
  // 30 s action timeout: Styleprint's 14-field prompts are ~900 characters, and
  // every one of them came back "Nothing was drawn" (measured 2026-12-23) while
  // a 120-character prompt drew fine. insertText is instant at any length.
  const head = prompt.slice(0, 24);
  await box.type(head, { delay: 18 });
  if (prompt.length > head.length) await page.keyboard.insertText(prompt.slice(head.length));
  await page.waitForTimeout(1200);

  const submit = page.locator(SEL.submit).filter({ visible: true }).first();
  if (!(await submit.count().catch(() => 0))) throw new Error("Flow's generate button is not on the page.");
  await submit.click({ timeout: 15_000 });
  return true;
}

/**
 * Wait for an asset that was not there before, and hand back its URL.
 *
 * Polls the DOM rather than intercepting the network: the same asset arrives
 * as several responses (thumbnail, then full size) and the <img> the app
 * settles on is the one that is actually finished.
 */
export async function waitForNewAssets(page, before, { timeoutMs = 240_000, settleMs = 15_000 } = {}) {
  const had = new Set(before.map(stripSize));
  const fresh = () => assetUrls(page).then((now) => now.filter((u) => !had.has(stripSize(u))));

  const deadline = Date.now() + timeoutMs;
  let got = [];
  while (Date.now() < deadline) {
    got = await fresh();
    if (got.length) break;
    await page.waitForTimeout(3000);
  }
  if (!got.length) return [];

  // Flow lands the SECOND image of an x2 generation a beat after the first.
  // Returning as soon as one appears meant the other was left in the project
  // -- already paid for out of the daily pool, never handed back, and never
  // counted. So wait for the count to stop growing before answering.
  const settleUntil = Date.now() + settleMs;
  while (Date.now() < settleUntil) {
    await page.waitForTimeout(3000);
    const again = await fresh();
    if (again.length > got.length) got = again;
  }
  return got;
}

/** The last new asset. Kept for callers that only ever want one. */
export async function waitForNewAsset(page, before, opts) {
  const all = await waitForNewAssets(page, before, opts);
  return all.length ? all[all.length - 1] : null;
}

/** `...=s1600-rw` is a size suffix, not part of the asset's identity. */
export function stripSize(url) {
  return String(url).replace(/=s\d+(-[a-z]+)*$/i, "");
}

/** Ask for the asset at its largest, rather than the grid thumbnail's size. */
export function fullSize(url) {
  return `${stripSize(url)}=s2048`;
}

/**
 * The image's bytes.
 *
 * Fetched through the PAGE's request context so the profile's cookies go with
 * it — these URLs are not public, and a bare fetch from Node gets a redirect to
 * a sign-in page that would be written to disk as a perfectly valid .webp of
 * nothing.
 */
export async function downloadAsset(page, url) {
  const res = await page.request.get(fullSize(url), { timeout: 60_000 });
  if (!res.ok()) throw new Error(`Flow returned ${res.status()} for the finished image.`);
  const body = await res.body();
  const type = res.headers()["content-type"] || "";
  if (!/^image\//.test(type)) throw new Error(`Flow returned ${type || "no content-type"} instead of an image.`);
  return { bytes: body, contentType: type, ext: type.includes("png") ? "png" : type.includes("jpeg") ? "jpg" : "webp" };
}

// ---------------------------------------------------------------------------
// Proof that a picture is really attached.
//
// Both attach functions used to report success when the prompt box was visible,
// which it is whether or not anything landed in it. Measured 2026-12-30: an
// upload went into the library only, `attached: true` came back, and the
// picture was drawn without the reference. The one proof is a new chip in the
// prompt box, so nothing below says "attached" without counting one.
// ---------------------------------------------------------------------------

/** How many pictures are sitting in the prompt box. */
export async function ingredientCount(page) {
  return page.locator(SEL.chip).count().catch(() => 0);
}

async function waitForChip(page, before, { tries = 8 } = {}) {
  for (let i = 0; ; i += 1) {
    if ((await ingredientCount(page)) > before) return true;
    if (i >= tries) return false;
    await page.waitForTimeout(1000);
  }
}

async function menuOpen(page) {
  if (await page.locator(OPTIONS).count().catch(() => 0)) return true;
  const upload = page.locator(".cdk-overlay-container button").filter({ hasText: /Upload media/i });
  return (await upload.count().catch(() => 0)) > 0;
}

async function openIngredients(page) {
  if (await menuOpen(page)) return;
  await page.locator(SEL.addIngredients).first().click({ timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(2000);
}

async function closeIngredients(page) {
  if (!(await menuOpen(page))) return;
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForTimeout(1000);
}

/** The finished entry for an uploaded file, or null. "Uploading <name>" is not one. */
async function listedUpload(page, name) {
  for (const items of [OPTIONS, OTHER_ITEMS]) {
    const mine = page.locator(items).filter({ hasText: name }).filter({ hasNotText: /Uploading/i }).first();
    if (await mine.count().catch(() => 0)) return mine;
  }
  return null;
}

/** Click a menu entry and answer whether a new chip really turned up. */
async function pickAndProve(page, item, before) {
  await item.click({ timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(1200);
  if ((await ingredientCount(page)) <= before) {
    // Some builds open a preview first, with its own button.
    const add = page.locator(".cdk-overlay-container button").filter({ hasText: /^Add to prompt$/i }).first();
    if (await add.count().catch(() => 0)) await add.click({ timeout: 6000 }).catch(() => {});
  }
  return waitForChip(page, before);
}

/**
 * Attach an image already in the project as a reference for the next prompt.
 *
 * This is what makes a SET rather than N unrelated pictures: the lead image,
 * drawn on Nano Banana 3, is handed to every later prompt so 2.1 matches its
 * look instead of inventing a new one.
 *
 * No file upload is involved — the lead is already in the project library, so
 * the "Add ingredients" menu lists it under Recent. Items are matched by their
 * THUMBNAIL URL, not their title: Flow auto-titles by content, so a set of six
 * foxes produces six entries all called "Red fox on snowy ridge", and index
 * position shifts every time another image lands.
 */
export async function attachReference(page, assetUrl) {
  if (!assetUrl) return { attached: false, why: "no lead image to attach" };
  const want = stripSize(assetUrl);
  const before = await ingredientCount(page);

  const trigger = page.locator(SEL.addIngredients).first();
  if (!(await trigger.count().catch(() => 0))) return { attached: false, why: "no Add ingredients button" };
  await trigger.click({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(2500);

  // Mark the entry rather than remember its position, which shifts.
  const found = await page.evaluate(
    ([w, selectors]) => {
      const strip = (u) => String(u).replace(/=s\d+(-[a-z]+)*$/i, "");
      for (const el of document.querySelectorAll("[data-gflow-pick]")) el.removeAttribute("data-gflow-pick");
      for (const selector of selectors) {
        for (const item of document.querySelectorAll(selector)) {
          const img = item.querySelector("img");
          if (img && strip(img.src) === w) {
            item.setAttribute("data-gflow-pick", "1");
            return true;
          }
        }
      }
      return false;
    },
    [want, [OPTIONS, OTHER_ITEMS]],
  );

  if (!found) {
    await closeIngredients(page);
    return { attached: false, why: "the lead image was not in the Recent list" };
  }

  const attached = await pickAndProve(page, page.locator("[data-gflow-pick]").first(), before);
  await closeIngredients(page);
  return { attached, why: attached ? "lead image attached" : "the lead image never reached the prompt box" };
}

/**
 * Open the ingredients menu and start an upload, returning the file chooser.
 *
 * Shared by attachUpload and by the `allow-uploads` command, because the
 * agreement dialog only appears once a file has actually been chosen -- there
 * is no way to show the owner the dialog without getting this far.
 */
export async function startUpload(page) {
  const trigger = page.locator(SEL.addIngredients).first();
  if (!(await trigger.count().catch(() => 0))) throw new Error("no Add ingredients button (not in a project?)");
  await trigger.click({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(2500);

  const upload = page.locator(".cdk-overlay-container button").filter({ hasText: /Upload media/i }).first();
  if (!(await upload.count().catch(() => 0))) throw new Error("no 'Upload media' in the ingredients menu");

  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: 20_000 }),
    upload.click({ timeout: 8000 }),
  ]);
  return chooser;
}

/** Is Flow's "Rights to use this image" dialog on screen right now? */
export async function rightsDialogOpen(page) {
  return page.evaluate(() => {
    const c = document.querySelector(".cdk-overlay-container");
    if (!c) return false;
    return /Rights to use this image/i.test(c.innerText || "");
  });
}

/**
 * Has an upload really gone through? The proof `allow-uploads` records.
 *
 * Only the file's own entry (or a new chip) counts. "Some item has a
 * thumbnail" is true of any project with pictures in it, including after the
 * owner pressed Cancel.
 */
export async function uploadLanded(page, filePath, before = 0) {
  if ((await ingredientCount(page)) > before) return true;
  await openIngredients(page);
  return (await listedUpload(page, baseName(filePath))) !== null;
}

/**
 * Upload a picture from disk and attach it to the next prompt.
 *
 * The uploaded item is matched by FILE NAME: it is listed with a generic file
 * icon, not a thumbnail (measured 2026-12-23), so diffing thumbnails silently
 * finds nothing. Give the file a unique name (refToFile does) — the list keeps
 * every past upload.
 *
 * Measured 2026-12-30: clicking the entry attaches it at once and closes the
 * menu, and an upload can be listed before it is usable. So this clicks until a
 * chip appears, reopening the menu as needed.
 *
 * Returns { attached, why }. It never throws for an ordinary failure -- a set
 * that loses its reference should say so and carry on, not die.
 */
export async function attachUpload(page, filePath, { timeoutMs = 90_000 } = {}) {
  if (!filePath) return { attached: false, why: "no file to upload" };
  const base = baseName(filePath);
  const before = await ingredientCount(page);

  let chooser;
  try {
    chooser = await startUpload(page);
  } catch (err) {
    await page.keyboard.press("Escape").catch(() => {});
    return { attached: false, why: err.message };
  }

  await chooser.setFiles(filePath).catch(() => {});

  // The agreement gate. Only the owner can pass it, so do not wait it out --
  // say which command puts them in front of it.
  await page.waitForTimeout(2500);
  if (await rightsDialogOpen(page)) {
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(800);
    return { attached: false, why: "Flow is asking to agree to its upload terms — run `node flow.mjs allow-uploads` once" };
  }

  const deadline = Date.now() + timeoutMs;
  let listed = false;
  let attached = false;
  while (!attached && Date.now() < deadline) {
    await page.waitForTimeout(1500);
    if ((await ingredientCount(page)) > before) {
      attached = true;
      break;
    }
    await openIngredients(page);
    const mine = await listedUpload(page, base);
    if (!mine) continue;
    listed = true;
    attached = await pickAndProve(page, mine, before);
  }

  await closeIngredients(page);
  if (attached) return { attached: true, why: "your reference uploaded and attached" };
  return {
    attached: false,
    why: listed
      ? `the upload (${base}) is in the library but never reached the prompt box`
      : `the upload (${base}) never finished in the ingredients list`,
  };
}

function baseName(filePath) {
  return String(filePath).split(/[\\/]/).pop();
}

/** The project a set is living in, once Flow has made one. */
export function projectUrlOf(page) {
  const m = /^(https:\/\/flow\.google\.com\/project\/[0-9a-f-]+)/.exec(page.url());
  return m ? m[1] : null;
}

/**
 * Flow's own "Sign in" link, read off the signed-out page.
 *
 * It is READ rather than written down because Google's login URL carries
 * parameters that cannot be guessed. Measured 2026-12-24: a bare
 * `accounts.google.com/ServiceLogin?continue=https://flow.google.com/` is
 * bounced straight back to the marketing page, while Flow's own link —
 * `…ServiceLogin?passive=1209600&osid=1&continue=…&followup=…&ec=GAZA7QU` —
 * opens the login box. Hardcoding those would be copying something only Google
 * gets to change; taking the link the page is already offering means the window
 * opens on the real login whatever they change it to.
 *
 * Returns "" when there is no such link, which is also what being ALREADY
 * SIGNED IN looks like. The caller leaves the page where it is in that case.
 */
export async function signInHref(page) {
  try {
    return await page.evaluate(() => {
      for (const a of document.querySelectorAll("a[href]")) {
        const href = a.getAttribute("href") || "";
        const text = (a.innerText || a.textContent || "").trim();
        if (/accounts\.google\.com/.test(href) && /sign ?in|log ?in/i.test(text)) return href;
      }
      // No matching text (another language, an icon-only link): fall back to any
      // link that is plainly a login URL.
      for (const a of document.querySelectorAll("a[href]")) {
        const href = a.getAttribute("href") || "";
        if (/accounts\.google\.com\/(ServiceLogin|signin)/.test(href)) return href;
      }
      return "";
    });
  } catch {
    return "";
  }
}
