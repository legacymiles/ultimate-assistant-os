// ---------------------------------------------------------------------------
// The browser half: reading a real page for things a tutorial can point at.
//
// Everything a model or a draft is allowed to target comes from here, which is
// why it is strict about two things:
//
//   * hidden elements do not count. A button inside a closed menu matches a
//     selector perfectly and highlights a rectangle nobody can see, which is
//     the same failure as pointing at nothing, only harder to diagnose.
//   * the tutorial's own furniture does not count. Without that, a tour
//     highlights its own popover.
//
// The pure parts (which device, what to call a thing) are split out and tested;
// the DOM walk is thin on purpose.
// ---------------------------------------------------------------------------

import type { PageHook } from "./draft";
import type { Device } from "./types";
import { MAX_HOOKS } from "./draft";

/** Where the phone/laptop line sits. Tailwind's `md`, so it matches the CSS. */
export const PHONE_MAX = 767;

export function deviceOf(width: number): Exclude<Device, "any"> {
  return width <= PHONE_MAX ? "phone" : "laptop";
}

/** Jarvis Tutorials's own UI, which must never become a target. */
const OURS = ".driver-popover, .driver-overlay, [data-tutorial-ui], #tutorial-studio-runner";

// ---------------------------------------------------------------------------
// Pointing at a control by the words printed on it.
//
// Measured across this hub: most apps write `<button>Send</button>` with no
// id, no aria-label and no test handle. Offering only CSS selectors would mean
// an empty picker on nearly every app, and the honest-but-useless advice "go
// and edit that app first".
//
// CSS cannot match text, so this is a target of our own: `text=Send`, or
// `text=Copy#2` when several controls say the same thing. Nothing hands it to
// `querySelector` — `probeIn` and `elementFor` resolve it here, which is also
// what makes it degrade the right way. If the words on the button change, the
// step is skipped with its note, and that is correct rather than unfortunate:
// a step that says "press Send" is stale anyway once the button says Share.
// ---------------------------------------------------------------------------

export const TEXT_PREFIX = "text=";

/** The kinds of control worth pointing at by name. */
const NAMED = "button, a[href], [role='button'], [role='tab'], [role='link'], summary, label";

export const textTarget = (words: string, nth = 1): string => `${TEXT_PREFIX}${words}${nth > 1 ? `#${nth}` : ""}`;

export function parseTextTarget(selector: string): { words: string; nth: number } | null {
  if (!selector.startsWith(TEXT_PREFIX)) return null;
  const rest = selector.slice(TEXT_PREFIX.length);
  // The counter is only a counter when it is tacked straight on: a button
  // really can say "Tag #1", and reading that as "Tag", the first one, points
  // the step at whatever else happens to say Tag.
  const hash = /(?<!\s)#(\d+)$/.exec(rest);
  const words = (hash ? rest.slice(0, hash.index) : rest).trim();
  if (!words) return null;
  return { words, nth: hash ? Math.max(1, Number(hash[1])) : 1 };
}

const sameWords = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

/** A `#id` is only worth offering when it is a real, quotable id. */
export function usableId(id: string): boolean {
  return /^[A-Za-z][\w-]{1,60}$/.test(id) && !/^(radix|headlessui|react-aria|:r)/i.test(id);
}

/** What a reader would call this thing. */
export function labelFor(el: Element): string {
  const attr = (name: string) => el.getAttribute(name)?.trim() ?? "";
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const candidate = attr("data-tutorial-label") || attr("aria-label") || text || attr("placeholder") || attr("title") || attr("alt") || attr("name");
  return candidate.slice(0, 80);
}

function visible(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return true;
  if (el.hidden || el.getAttribute("aria-hidden") === "true") return false;
  const box = el.getBoundingClientRect();
  if (box.width < 2 || box.height < 2) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.05;
}

const quote = (value: string) => value.replace(/["\\]/g, "\\$&");

/**
 * Everything on this page a step could point at, best first.
 *
 * Hooks lead because they are the only kind that survives a restyle; the rest
 * are offered so an app nobody has added hooks to is still workable.
 */
export function scanHooks(doc: Document = document): PageHook[] {
  const out: PageHook[] = [];
  const seen = new Set<string>();
  const add = (el: Element, selector: string, kind: PageHook["kind"]) => {
    if (out.length >= MAX_HOOKS || seen.has(selector)) return;
    if (el.closest(OURS)) return;
    if (!visible(el)) return;
    const label = labelFor(el);
    if (!label && kind !== "hook") return;
    seen.add(selector);
    out.push({ selector, label, kind });
  };

  for (const el of doc.querySelectorAll("[data-tutorial]")) {
    const id = el.getAttribute("data-tutorial")?.trim();
    if (id) add(el, `[data-tutorial="${quote(id)}"]`, "hook");
  }
  for (const el of doc.querySelectorAll("[data-testid]")) {
    const id = el.getAttribute("data-testid")?.trim();
    if (id) add(el, `[data-testid="${quote(id)}"]`, "testid");
  }
  // Interactive things first: a tutorial points at a control far more often
  // than at a heading, and the cap is 60.
  for (const el of doc.querySelectorAll("button[id], a[id], input[id], select[id], textarea[id], [role='button'][id], [role='tab'][id]")) {
    if (usableId(el.id)) add(el, `#${el.id}`, "id");
  }
  for (const el of doc.querySelectorAll("[id]")) {
    if (usableId(el.id)) add(el, `#${el.id}`, "id");
  }
  for (const el of doc.querySelectorAll("button[aria-label], a[aria-label], [role='button'][aria-label], [role='tab'][aria-label]")) {
    const label = el.getAttribute("aria-label")?.trim();
    if (label) add(el, `${el.tagName.toLowerCase()}[aria-label="${quote(label)}"]`, "label");
  }

  // Last, and the reason the picker is not empty on most apps: controls named
  // by the words on them. Counted, so two Copy buttons stay tellable apart.
  const saidAlready = new Map<string, number>();
  for (const el of doc.querySelectorAll(NAMED)) {
    const words = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!words || words.length > 60) continue;
    if (el.closest(OURS) || !visible(el)) continue;
    // A link wrapping a button would be offered twice, pointing at the same
    // thing by the same words; the inner control is the one people press.
    if (el.querySelector(NAMED)) continue;
    const key = words.toLowerCase();
    const nth = (saidAlready.get(key) ?? 0) + 1;
    saidAlready.set(key, nth);
    add(el, textTarget(words, nth), "text");
  }
  return out;
}

/**
 * Is this selector on the page, and can it be seen?
 *
 * The visibility part is what makes the runner's skip honest: a tour that
 * "found" a button inside a closed menu points at empty space.
 */
export function probeIn(doc: Document = document) {
  return (selector: string): boolean => Boolean(elementFor(selector, doc));
}

/** The nth visible control whose words are these, or null. */
function byWords(words: string, nth: number, doc: Document): Element | null {
  let seen = 0;
  for (const el of doc.querySelectorAll(NAMED)) {
    if (el.closest(OURS) || !visible(el)) continue;
    if (el.querySelector(NAMED)) continue;
    if (!sameWords(el.textContent ?? "", words)) continue;
    seen += 1;
    if (seen === nth) return el;
  }
  return null;
}

/** The element a step should highlight, or null. Same visibility rule. */
export function elementFor(selector: string, doc: Document = document): Element | null {
  const words = parseTextTarget(selector);
  if (words) return byWords(words.words, words.nth, doc);
  try {
    for (const el of doc.querySelectorAll(selector)) if (visible(el)) return el;
  } catch {
    return null;
  }
  return null;
}
