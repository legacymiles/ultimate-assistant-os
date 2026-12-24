// A control that was pressed and did nothing.
//
// The owner's words, 2026-12-24: "any button that gets pushed and gets a
// error, or doesnt work and gets no action". The second half of that sentence
// was invisible to every tool here: nothing throws, nothing 500s, nothing is
// logged. So: when a button, link or tab is pressed, the page has
// DEAD_CLICK_MS to do SOMETHING — navigate, draw, start a request, scroll,
// move focus somewhere new — and if it does none of them, the control goes in
// the error log with the words that were on it.
//
// The judgement is in `watch.ts` (`deadVerdict`), and it is built to
// under-report. A page that redraws itself constantly — a polling list, an
// animation — cannot be judged, and says so by reporting nothing, because a
// log the owner stops trusting costs more than a button they find themselves.

import { reportError } from "./client";
import { requestTicks } from "./fetchGuard";
import {
  DEAD_CLICK_CAP,
  DEAD_CLICK_MS,
  controlLabel,
  deadClickMessage,
  deadVerdict,
  isControl,
  isResponseAttribute,
  type ControlInfo,
} from "./watch";

const SELECTOR = 'button, a, summary, input, [role="button"], [role="link"], [role="tab"], [role="menuitem"]';

function infoOf(el: Element): ControlInfo {
  const anchor = el as HTMLAnchorElement;
  const input = el as HTMLInputElement;
  return {
    tag: el.tagName,
    role: el.getAttribute("role"),
    type: el.getAttribute("type"),
    href: el.tagName === "A" ? anchor.getAttribute("href") : null,
    target: el.getAttribute("target"),
    download: el.hasAttribute("download"),
    disabled: "disabled" in el ? Boolean(input.disabled) : false,
    ariaDisabled: el.getAttribute("aria-disabled"),
    inert: el.hasAttribute("data-inert"),
    text: (el as HTMLElement).innerText ?? el.textContent,
    ariaLabel: el.getAttribute("aria-label"),
    title: el.getAttribute("title"),
    name: el.getAttribute("name"),
  };
}

interface Pending {
  /** The control, and the container its own answer would most likely land in. */
  el: Element;
  scope: Element;
  subtreeChanged: boolean;
}

export function installDeadClickWatch(): () => void {
  if (typeof window === "undefined" || typeof MutationObserver === "undefined") return () => {};

  /** When each change landed, newest last. Trimmed, so it cannot be counted:
   *  `total` is the counter (a trimmed array's length stops growing at the
   *  cap, which made a working button look dead once the page got busy). */
  const ticks: number[] = [];
  const pending = new Set<Pending>();
  let total = 0;
  let reported = 0;

  const tick = (target: Node | null) => {
    const now = Date.now();
    total++;
    ticks.push(now);
    if (ticks.length > 400) ticks.splice(0, ticks.length - 400);
    if (target && pending.size) {
      for (const p of pending) if (!p.subtreeChanged && p.scope.contains(target)) p.subtreeChanged = true;
    }
  };

  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "childList") {
        const moved = Array.from(r.addedNodes).some((n) => n.nodeType === 1) || Array.from(r.removedNodes).some((n) => n.nodeType === 1);
        if (moved) tick(r.target);
      } else if (r.type === "attributes" && r.attributeName && isResponseAttribute(r.attributeName)) {
        tick(r.target);
      }
    }
  });
  observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: false });

  const since = (from: number, to: number) => ticks.filter((t) => t > from && t <= to).length;

  /**
   * What is playing, as one string. A play, pause, mute or seek button can
   * answer without touching the DOM at all — Motion Lab's transport moves a
   * canvas and an <audio> and nothing else — and calling that dead would be
   * exactly the false alarm this watcher must not make.
   */
  const playing = () => {
    const out: string[] = [];
    for (const m of Array.from(document.querySelectorAll("video, audio")) as HTMLMediaElement[]) {
      out.push(`${m.paused ? "p" : "P"}${m.muted ? "m" : ""}${Math.round(m.currentTime)}`);
    }
    return out.join("|");
  };

  const onClick = (e: MouseEvent) => {
    if (reported >= DEAD_CLICK_CAP || !e.isTrusted) return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    const el = target.closest(SELECTOR);
    if (!el) return;
    const info = infoOf(el);
    if (!isControl(info)) return;

    const at = Date.now();
    const entry: Pending = {
      el,
      // A button's own answer usually lands on it or in the panel around it —
      // a menu opening, a row vanishing, a label changing.
      scope: el.closest("form, [role='dialog'], [role='menu'], section, article, aside, nav, li") ?? el,
      subtreeChanged: false,
    };
    pending.add(entry);

    const before = {
      href: location.href,
      dom: total,
      requests: requestTicks(),
      scroll: `${window.scrollX},${window.scrollY}`,
      // Pressing a button focuses it, so the control itself does not count as
      // somewhere new — that is what made the first version of this useless.
      focus: document.activeElement,
      // What the page was doing on its own, over the same span, just before.
      background: since(at - DEAD_CLICK_MS, at),
      media: playing(),
    };

    window.setTimeout(() => {
      pending.delete(entry);
      try {
        const now = document.activeElement;
        const verdict = deadVerdict({
          navigated: location.href !== before.href,
          requested: requestTicks() !== before.requests,
          scrolled: `${window.scrollX},${window.scrollY}` !== before.scroll,
          movedFocus: now !== before.focus && now !== el && !el.contains(now),
          playedMedia: playing() !== before.media,
          subtreeChanged: entry.subtreeChanged,
          documentChanges: total - before.dom,
          backgroundChanges: before.background,
        });
        if (verdict !== "dead") return;
        reported++;
        reportError(new Error(deadClickMessage(controlLabel(info), location.pathname)), "dead");
      } catch {
        // A watcher that crashes is worse than one that misses.
      }
    }, DEAD_CLICK_MS);
  };

  document.addEventListener("click", onClick, true);
  return () => {
    document.removeEventListener("click", onClick, true);
    observer.disconnect();
    pending.clear();
  };
}
