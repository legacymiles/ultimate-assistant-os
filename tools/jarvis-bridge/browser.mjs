// ---------------------------------------------------------------------------
// The browser New Jarvis drives.
//
// A real Chromium with a persistent profile, not a throwaway headless one. The
// profile is the point: a headless browser that forgets every login can read
// public pages and nothing else, which rules out most of what the owner would
// actually ask for. With a profile on disk, the owner signs in ONCE, by hand,
// in a window they can see, and every later run is already signed in.
//
// It runs headed by default for the same reason: an agent clicking through a
// site the owner cannot watch is a thing that gets switched off after the first
// surprise. `JARVIS_BRIDGE_HEADLESS=1` turns that off for unattended runs.
//
// Elements are addressed by `ref`, a number stamped onto the DOM node at read
// time (`data-jb-ref`). Selectors and text matches break the moment a page
// re-renders between the model reading it and deciding to click; a ref stamped
// during THIS read either still exists or is gone, and gone is an error we can
// report rather than a wrong element we silently clicked.
// ---------------------------------------------------------------------------

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fieldIsSecret, hideCompletely, mask, redactText } from "./redact.mjs";
import { loadPlaywright as ownPlaywright } from "./playwright.mjs";

const HEADLESS = process.env.JARVIS_BRIDGE_HEADLESS === "1";

let chromium = null;
let context = null;
/** tabId → Playwright Page. Ids are stable for the life of the bridge. */
const tabs = new Map();
let nextTab = 1;

/** Playwright is a big optional dependency; say so plainly when it is absent. */
async function loadPlaywright() {
  if (chromium) return chromium;
  try {
    ({ chromium } = await ownPlaywright());
  } catch {
    throw new Error(
      "Playwright is not installed. Run `npm install` then `npx playwright install chromium` in tools/jarvis-bridge.",
    );
  }
  return chromium;
}

export function browserRunning() {
  return context !== null;
}

async function ensureContext(profileDir) {
  if (context) return context;
  const cx = await loadPlaywright();
  mkdirSync(profileDir, { recursive: true });
  context = await cx.launchPersistentContext(profileDir, {
    headless: HEADLESS,
    viewport: { width: 1440, height: 900 },
    args: ["--disable-blink-features=AutomationControlled"],
  });
  // A persistent context opens holding a blank page of its own, and it does
  // not always exist by the time launch resolves. Wait briefly for it and
  // track it: discovered later, during a click, it is indistinguishable from a
  // tab the click opened, and the bridge reports a popup that never happened.
  if (context.pages().length === 0) {
    await context.waitForEvent("page", { timeout: 2_000 }).catch(() => {});
  }
  for (const p of context.pages()) track(p);
  // A window the owner closes by hand must not leave the bridge insisting the
  // browser is up; the next call then starts a fresh one instead of throwing.
  context.on("close", () => {
    context = null;
    tabs.clear();
  });
  context.on("page", (p) => track(p));
  return context;
}

function idOf(page) {
  for (const [id, p] of tabs) if (p === page) return id;
  return null;
}

function track(page) {
  const existing = idOf(page);
  if (existing) return existing;
  const id = `tab_${nextTab}`;
  nextTab += 1;
  tabs.set(id, page);
  page.on("close", () => tabs.delete(id));
  return id;
}

function pageOf(tabId) {
  const page = tabId ? tabs.get(tabId) : [...tabs.values()].at(-1);
  if (!page || page.isClosed()) throw new Error(`No open tab ${tabId ?? ""}`.trim());
  return page;
}

export async function openTab({ url, profileDir, tabId }) {
  const cx = await ensureContext(profileDir);
  const named = tabId ? tabs.get(tabId) : null;
  // Reuse the blank page the profile opened with rather than leaving it behind
  // as an empty tab the owner has to close.
  const blank = [...tabs.values()].find((p) => !p.isClosed() && p.url() === "about:blank");
  const page = named && !named.isClosed() ? named : blank ?? (await cx.newPage());
  const id = track(page);
  if (url) await page.goto(normalizeUrl(url), { waitUntil: "domcontentloaded", timeout: 45_000 });
  return { tabId: id, url: page.url(), title: await page.title() };
}

function normalizeUrl(url) {
  const u = String(url).trim();
  if (/^[a-z]+:\/\//i.test(u)) return u;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?/i.test(u)) return `http://${u}`;
  return `https://${u}`;
}

export async function listTabs() {
  const out = [];
  for (const [id, page] of tabs) {
    if (page.isClosed()) continue;
    out.push({ tabId: id, url: page.url(), title: await page.title().catch(() => "") });
  }
  return out;
}

/**
 * The page as the model reads it: its visible text, plus every control with a
 * ref stamped on it.
 *
 * The stamping happens inside the page in one pass so the refs and the text
 * describe the same instant. Anything invisible or zero-sized is skipped —
 * a menu that has not opened yet is not a thing that can be clicked, and
 * offering it as one is how an agent ends up reporting a click that did
 * nothing.
 */
export async function readTab({ tabId, maxChars = 20_000 }) {
  const page = pageOf(tabId);
  const snapshot = await page.evaluate((limit) => {
    const SELECTOR = [
      "a[href]", "button", "input", "select", "textarea",
      "[role=button]", "[role=link]", "[role=textbox]", "[role=checkbox]",
      "[role=radio]", "[role=tab]", "[role=menuitem]", "[role=combobox]",
      "[contenteditable=true]", "[onclick]",
    ].join(",");

    const visible = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      const s = getComputedStyle(el);
      return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
    };

    const label = (el) => {
      const aria = el.getAttribute("aria-label");
      if (aria) return aria.trim();
      if (el.labels && el.labels[0]) return el.labels[0].textContent.trim();
      const ph = el.getAttribute("placeholder");
      if (ph) return ph.trim();
      const title = el.getAttribute("title");
      if (title) return title.trim();
      const text = (el.innerText || el.value || "").trim();
      if (text) return text.slice(0, 120);
      return el.getAttribute("name") || el.getAttribute("type") || "";
    };

    document.querySelectorAll("[data-jb-ref]").forEach((el) => el.removeAttribute("data-jb-ref"));

    let n = 0;
    const elements = [];
    for (const el of document.querySelectorAll(SELECTOR)) {
      if (!visible(el)) continue;
      n += 1;
      const ref = `ref_${n}`;
      el.setAttribute("data-jb-ref", ref);
      const tag = el.tagName.toLowerCase();
      elements.push({
        ref,
        role: el.getAttribute("role") || (tag === "a" ? "link" : tag),
        name: label(el),
        value: tag === "input" || tag === "textarea" ? String(el.value ?? "").slice(0, 200) : undefined,
        type: el.getAttribute("type") || undefined,
        checked: el.type === "checkbox" || el.type === "radio" ? el.checked : undefined,
        disabled: el.disabled || undefined,
      });
      if (n >= 400) break;
    }

    const main = document.querySelector("main, article, [role=main]") || document.body;
    return { text: (main.innerText || "").slice(0, limit), elements };
  }, maxChars);

  // Scrubbed here, before it crosses out of this process. See redact.mjs for
  // why this is a filter and not a guarantee.
  const scrubbed = redactText(snapshot.text);
  const elements = snapshot.elements.map((el) => {
    if (el.value === undefined) return el;
    if (fieldIsSecret({ name: el.name, type: el.type })) {
      const hide = hideCompletely({ name: el.name, type: el.type });
      return { ...el, value: el.value ? mask(el.value, { tail: !hide }) : "", masked: true };
    }
    return { ...el, value: redactText(el.value).text };
  });

  return {
    tabId: idOf(page),
    url: page.url(),
    title: await page.title().catch(() => ""),
    text: scrubbed.text,
    // Named, not silent: a model told nothing will report the page as having
    // contained no such value, which is a different and worse untruth.
    redacted: scrubbed.redacted,
    elements,
  };
}

/**
 * The form on this page, as names and shapes — never as values.
 *
 * This is the half of capture that keeps the owner's rule intact. The VALUES
 * are returned to the page that asked (the owner's own tab, over loopback) and
 * the runner strips them before anything is sent to a model, exactly as it
 * strips a screenshot. The model is given the key, the label, whether the
 * field is filled and a masked preview — enough to decide WHICH field is worth
 * keeping, and never enough to know what it says.
 */
export async function fieldsTab({ tabId }) {
  const page = pageOf(tabId);
  const found = await page.evaluate(() => {
    const text = (el) => (el?.textContent || "").replace(/\s+/g, " ").trim();

    const label = (el) => {
      const aria = el.getAttribute("aria-label");
      if (aria) return aria.trim();
      const by = el.getAttribute("aria-labelledby");
      if (by) {
        const joined = by
          .split(/\s+/)
          .map((id) => text(document.getElementById(id)))
          .filter(Boolean)
          .join(" ");
        if (joined) return joined;
      }
      // A label that wraps its control holds the control's own text too: a
      // dropdown's choices, or whatever is already typed in a big text box.
      // Neither is part of the question, so both come out before reading it.
      const own = (el.labels && el.labels[0]) || el.closest("label");
      if (own) {
        const copy = own.cloneNode(true);
        copy.querySelectorAll("select,textarea,datalist").forEach((n) => n.remove());
        const caption = text(copy);
        if (caption) return caption;
      }
      const ph = el.getAttribute("placeholder");
      if (ph) return ph.trim();
      const title = el.getAttribute("title");
      if (title) return title.trim();
      return el.getAttribute("name") || el.getAttribute("id") || "";
    };

    /**
     * The heading this control sits under: a fieldset legend first, because
     * that is what a government form uses to say "this block is about your
     * spouse", and a wrong answer there is somebody else's data in your box.
     */
    const section = (el) => {
      // Walk the fieldset ANCESTORS. A legend describes its own fieldset and
      // nothing else, and ":scope > legend" keeps a nested block's legend from
      // being read as the outer one's.
      for (let fs = el.closest("fieldset"); fs; fs = fs.parentElement && fs.parentElement.closest("fieldset")) {
        const legend = fs.querySelector(":scope > legend");
        const own = legend && text(legend);
        if (own) return own.slice(0, 180);
      }
      const group = el.closest('[role="group"],[role="radiogroup"]');
      const by = group && group.getAttribute("aria-labelledby");
      if (by) {
        const joined = by.split(/\s+/).map((id) => text(document.getElementById(id))).filter(Boolean).join(" ");
        if (joined) return joined.slice(0, 180);
      }
      if (group) {
        const aria = group.getAttribute("aria-label");
        if (aria) return aria.trim().slice(0, 180);
      }
      // Nearest heading before it in document order, within the same form.
      //
      // Headings only. A <legend> used to be in this list, and because a
      // legend sits at the TOP of its block it is always "the nearest heading
      // before" every control that merely comes AFTER the block — so every
      // box below a spouse fieldset was labelled "Spouse information", and
      // every box below a "Previous employer" fieldset would have been read
      // as being about the previous job. A heading introduces what follows it;
      // a legend does not, and it has already had its turn above.
      const scope = el.closest("form") || document.body;
      const heads = scope.querySelectorAll("h1,h2,h3,h4,h5,h6,[role=\"heading\"]");
      let best = "";
      for (const h of heads) {
        if (!(h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        // A heading shut inside a block this control is not in describes that
        // block, not this control.
        const inside = h.closest("fieldset");
        if (inside && !inside.contains(el)) continue;
        best = text(h);
      }
      return best.slice(0, 180);
    };

    const options = (el) => {
      if (el.tagName === "SELECT") {
        return [...el.options].map((o) => (o.label || o.textContent || "").replace(/\s+/g, " ").trim());
      }
      // A combobox backed by a datalist.
      const listId = el.getAttribute("list");
      const list = listId && document.getElementById(listId);
      if (list) return [...list.querySelectorAll("option")].map((o) => o.value || text(o));
      return [];
    };

    /** "Step 2 of 5", where the page says so. */
    const step = () => {
      const current = document.querySelector('[aria-current="step"]');
      const body = (document.body.innerText || "").slice(0, 4000);
      const m = body.match(/step\s*(\d+)\s*(?:of|\/)\s*(\d+)/i)
        || body.match(/(\d+)\s*of\s*(\d+)\s*steps?/i)
        || body.match(/page\s*(\d+)\s*of\s*(\d+)/i);
      if (m) return { label: m[0].trim(), index: Number(m[1]), total: Number(m[2]) };
      if (current) return { label: text(current).slice(0, 80) };
      return null;
    };

    const visible = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) {
        // A styled radio or checkbox is routinely a 1px box behind a drawn one.
        const t = (el.getAttribute("type") || "").toLowerCase();
        if (t !== "radio" && t !== "checkbox") return false;
      }
      const s = getComputedStyle(el);
      return s.visibility !== "hidden" && s.display !== "none";
    };

    const out = [];
    let n = 0;
    // Refs stamped by a read are reused, so a ref the model was just given
    // still points at the same box. Only unnamed controls get a new one, in
    // their own `fref_` namespace, so this can never overwrite a read's ref.
    for (const el of document.querySelectorAll("input, select, textarea")) {
      const type = (el.getAttribute("type") || el.tagName).toLowerCase();
      if (type === "hidden" || type === "submit" || type === "button" || type === "image" || type === "reset") continue;
      if (!visible(el)) continue;
      n += 1;
      let ref = el.getAttribute("data-jb-ref");
      if (!ref) {
        ref = `fref_${n}`;
        el.setAttribute("data-jb-ref", ref);
      }
      const checkable = type === "radio" || type === "checkbox";
      out.push({
        ref,
        key: el.getAttribute("name") || el.getAttribute("id") || `field_${n}`,
        label: label(el),
        kind: el.tagName === "SELECT" ? "select" : el.tagName === "TEXTAREA" ? "textarea" : type,
        autocomplete: el.getAttribute("autocomplete") || "",
        required: el.required || el.getAttribute("aria-required") === "true",
        disabled: Boolean(el.disabled) || el.readOnly === true,
        options: options(el),
        groupName: checkable ? el.getAttribute("name") || "" : "",
        section: section(el),
        maxLength: el.maxLength > 0 ? el.maxLength : 0,
        // A ticked box is "filled"; an empty text box is not.
        value: checkable ? (el.checked ? el.value || "on" : "") : String(el.value ?? ""),
      });
      if (n >= 150) break;
    }
    return { fields: out, step: step(), title: document.title };
  });

  const fields = [];
  // `values` stays keyed by the page's own field name, which is the contract
  // `record_capture` reads: NewJarvis stashes this map and later looks it up
  // by the keys a tool call names. Re-keying it by ref broke that flow without
  // breaking a type or a test, because the stash just came up empty and said
  // the keys were not on the page. Form filling does not read this map at all
  // — it addresses boxes by ref and reads their values back with
  // `browser/verify` — so there is nothing here it needs changed.
  const values = {};
  for (const f of found.fields) {
    if (!(f.key in values)) values[f.key] = f.value;
    fields.push({
      ref: f.ref,
      key: f.key,
      label: f.label,
      kind: f.kind,
      autocomplete: f.autocomplete || undefined,
      required: f.required || undefined,
      disabled: f.disabled || undefined,
      options: f.options.length ? f.options : undefined,
      groupName: f.groupName || undefined,
      section: f.section || undefined,
      maxLength: f.maxLength || undefined,
      filled: f.value.length > 0,
      preview: mask(f.value, { tail: !hideCompletely({ name: f.key, type: f.kind, label: f.label }) }),
      secret: fieldIsSecret({ name: f.key, type: f.kind, label: f.label }),
    });
  }

  return { tabId: idOf(page), url: page.url(), title: found.title, fields, step: found.step || undefined, values };
}

/**
 * Put a value into a control, by what the control actually is.
 *
 * `typeTab` exists and is right for a text box, and wrong for the other three
 * shapes a form uses: Playwright's `fill()` throws on a `<select>` and would
 * write a string into a checkbox. A form filler that cannot answer a dropdown
 * is not a form filler, so this dispatches instead:
 *
 *   select     selectOption, by label then by value — a page's visible option
 *              text and its submitted value are routinely different.
 *   checkbox   check/uncheck, never a click, so an already-correct box is left
 *              alone rather than toggled wrong.
 *   radio      check the member whose ref was given.
 *   otherwise  fill, exactly as typeTab.
 *
 * It never presses Enter and never submits. That stays a separate, gated step.
 */
export async function setTab({ tabId, ref, selector, text, value, kind }) {
  const page = pageOf(tabId);
  const target = locate(page, { ref, selector, text });
  await target.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {});

  const shape = kind || (await target.evaluate((el) => {
    if (el.tagName === "SELECT") return "select";
    const t = (el.getAttribute("type") || "").toLowerCase();
    if (t === "checkbox" || t === "radio") return t;
    return "text";
  }));

  if (shape === "select") {
    const wanted = String(value ?? "");
    try {
      await target.selectOption({ label: wanted }, { timeout: 10_000 });
    } catch {
      await target.selectOption(wanted, { timeout: 10_000 });
    }
  } else if (shape === "checkbox") {
    const on = value === true || /^(yes|true|on|1)$/i.test(String(value ?? ""));
    if (on) await target.check({ timeout: 10_000 });
    else await target.uncheck({ timeout: 10_000 });
  } else if (shape === "radio") {
    await target.check({ timeout: 10_000 });
  } else {
    await target.fill(String(value ?? ""), { timeout: 15_000 });
    // React and friends only believe a change event.
    await target.dispatchEvent("change").catch(() => {});
  }

  return { tabId: idOf(page), url: page.url(), shape };
}

/**
 * Read back what is actually in the boxes we just filled.
 *
 * The whole point: a fill can report success and leave the box empty — a
 * masked input rejects the characters, a React field resets on blur, a date
 * input silently refuses a format it does not like. Without a read-back the
 * assistant tells the owner it answered twelve questions when it answered
 * nine, which is worse than answering none.
 *
 * Values come back to the owner's own tab over loopback, like `fieldsTab`'s,
 * and the runner strips them before anything goes upstream.
 */
export async function verifyTab({ tabId, refs }) {
  const page = pageOf(tabId);
  const want = Array.isArray(refs) ? refs.map(String).slice(0, 150) : [];
  const got = await page.evaluate((list) => {
    const out = {};
    for (const ref of list) {
      const el = document.querySelector(`[data-jb-ref="${ref.replace(/"/g, "")}"]`);
      if (!el) {
        out[ref] = null;
        continue;
      }
      const t = (el.getAttribute("type") || "").toLowerCase();
      out[ref] = t === "checkbox" || t === "radio" ? (el.checked ? el.value || "on" : "") : String(el.value ?? "");
    }
    return out;
  }, want);
  return { tabId: idOf(page), url: page.url(), values: got };
}

/** Find the locator a request names, by ref first and text only as a fallback. */
function locate(page, { ref, selector, text }) {
  if (ref) return page.locator(`[data-jb-ref="${ref}"]`);
  if (selector) return page.locator(selector);
  if (text) return page.getByText(text, { exact: false }).first();
  throw new Error("Nothing to act on: pass a ref, a selector or some text.");
}

export async function clickTab({ tabId, ref, selector, text }) {
  const page = pageOf(tabId);
  const target = locate(page, { ref, selector, text });
  await target.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {});
  // A click that opens a new tab must hand that tab back, or the next call
  // reads the old page and reports that nothing happened.
  const before = new Set(tabs.keys());
  await target.click({ timeout: 15_000 });
  await page.waitForLoadState("domcontentloaded", { timeout: 15_000 }).catch(() => {});
  for (const p of context?.pages() ?? []) track(p);
  // A blank page appearing during the click is Chromium's own housekeeping, not
  // a popup the click caused. Reporting it as one sends the agent off to read a
  // tab with nothing in it and conclude the click did something it did not.
  const opened = [...tabs.entries()]
    .filter(([id, p]) => !before.has(id) && !p.isClosed() && p.url() !== "about:blank")
    .map(([id]) => id);
  return { tabId: idOf(page), url: page.url(), openedTabs: opened };
}

export async function typeTab({ tabId, ref, selector, text, value, submit }) {
  const page = pageOf(tabId);
  const target = locate(page, { ref, selector, text });
  await target.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {});
  await target.fill(String(value ?? ""), { timeout: 15_000 });
  if (submit) {
    await target.press("Enter");
    await page.waitForLoadState("domcontentloaded", { timeout: 20_000 }).catch(() => {});
  }
  return { tabId: idOf(page), url: page.url() };
}

export async function pressTab({ tabId, key }) {
  const page = pageOf(tabId);
  await page.keyboard.press(String(key));
  return { tabId: idOf(page), url: page.url() };
}

export async function scrollTab({ tabId, direction = "down", amount = 600 }) {
  const page = pageOf(tabId);
  const dy = direction === "up" ? -Math.abs(amount) : Math.abs(amount);
  await page.mouse.wheel(0, dy);
  return { tabId: idOf(page) };
}

export async function navigateTab({ tabId, url, action }) {
  const page = pageOf(tabId);
  if (action === "back") await page.goBack({ waitUntil: "domcontentloaded" }).catch(() => {});
  else if (action === "forward") await page.goForward({ waitUntil: "domcontentloaded" }).catch(() => {});
  else if (action === "reload") await page.reload({ waitUntil: "domcontentloaded" });
  else await page.goto(normalizeUrl(url), { waitUntil: "domcontentloaded", timeout: 45_000 });
  return { tabId: idOf(page), url: page.url(), title: await page.title().catch(() => "") };
}

export async function shotTab({ tabId, fullPage = false }) {
  const page = pageOf(tabId);
  const buf = await page.screenshot({ fullPage, type: "png" });
  return { tabId: idOf(page), url: page.url(), png: buf.toString("base64") };
}

export async function closeTab({ tabId }) {
  const page = pageOf(tabId);
  const id = idOf(page);
  await page.close();
  tabs.delete(id);
  return { closed: id };
}

export async function shutdownBrowser() {
  if (!context) return { closed: false };
  await context.close().catch(() => {});
  context = null;
  tabs.clear();
  return { closed: true };
}

/** Everything the page's Browser panel needs to draw itself. */
export async function browserStatus() {
  return {
    running: browserRunning(),
    headless: HEADLESS,
    tabs: browserRunning() ? await listTabs() : [],
  };
}

/**
 * The session this profile holds for some sites, as a Netscape cookies.txt.
 *
 * Read from the LIVE browser (Playwright's own cookie API), not off disk:
 * Chromium encrypts its cookie store, and the owner's everyday Chrome is
 * theirs and is not touched here at all. Only the domains asked for come back,
 * never the whole profile — so a Facebook download cannot carry away a bank
 * session that happens to be in the same browser.
 *
 * Starting the browser to answer this would pop a window the owner did not
 * ask for, so a browser that is not running simply has no cookies.
 */
export async function cookiesTxtFor({ profileDir, domains } = {}) {
  const wanted = (domains ?? []).map((d) => String(d).toLowerCase().replace(/^\./, ""));
  if (!wanted.length) return "";
  if (!context && !profileDir) return "";
  const cx = context ?? (await ensureContext(profileDir));
  const all = await cx.cookies();
  const lines = ["# Netscape HTTP Cookie File", "# Written by jarvis-bridge from its own browser profile."];
  for (const c of all) {
    const domain = String(c.domain ?? "");
    const bare = domain.toLowerCase().replace(/^\./, "");
    if (!wanted.some((w) => bare === w || bare.endsWith(`.${w}`))) continue;
    const includeSub = domain.startsWith(".") ? "TRUE" : "FALSE";
    const expires = Math.floor(Number(c.expires) > 0 ? Number(c.expires) : 0);
    lines.push([domain, includeSub, c.path || "/", c.secure ? "TRUE" : "FALSE", expires, c.name, c.value].join("\t"));
  }
  return lines.length > 2 ? `${lines.join("\n")}\n` : "";
}

/** Whether this profile looks signed in to a site — for a panel, not a gate. */
export async function signedInTo({ profileDir, domains } = {}) {
  const txt = await cookiesTxtFor({ profileDir, domains }).catch(() => "");
  return /\bc_user\b|\bsessionid\b|\bSID\b|\bauth_token\b|\bsessionid_ss\b/.test(txt);
}

export const __test = { normalizeUrl };
