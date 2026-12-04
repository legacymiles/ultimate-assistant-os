"use client";

// ---------------------------------------------------------------------------
// Running one tutorial on a real page, with driver.js doing the highlighting.
//
// driver.js (MIT, no dependencies) owns the hard part: cutting a hole in an
// overlay around a live element and parking a popover beside it that survives
// scrolling, resizing and a phone's address bar. Re-implementing that is a
// week of fighting `position: fixed`.
//
// What this file owns is the rule driver.js has no opinion about: a step whose
// element is not on this screen must not be shown at all. It is left out of
// the tour, counted, and named in plain English at the end — never rendered as
// a popover pointing at the top-left corner, which is what every other
// walk-through does when a button moves.
//
// driver.js is imported dynamically, so a page that never starts a tutorial
// never downloads it.
// ---------------------------------------------------------------------------

// driver.js's own stylesheet. It is imported here rather than in the component
// so it travels in this module's chunk: a page that never starts a tour never
// loads either the library or its CSS.
import "driver.js/dist/driver.css";
import { elementFor, probeIn } from "@/lib/tutorial-studio/client";
import { resolveStep } from "@/lib/tutorial-studio/targets";
import type { Tutorial, TutorialStep } from "@/lib/tutorial-studio/types";

export interface TourEvents {
  /** The reader moved; `index` counts the steps they are actually shown. */
  onStep?: (index: number) => void;
  /** A step was left out because its element is not on this screen. */
  onSkipped?: (step: TutorialStep, note: string) => void;
  onDone?: () => void;
  onClose?: () => void;
}

export interface TourHandle {
  stop: () => void;
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/**
 * A picture is the owner's own upload, but it is still built by hand rather
 * than interpolated: only a path on this site or an https URL becomes an
 * image, and anything else is shown as the words it is.
 */
function bodyHtml(step: TutorialStep): string {
  const words = `<p>${escapeHtml(step.body)}</p>`;
  const src = step.image?.trim() ?? "";
  const safe = /^\/[^\s"']*$/.test(src) || /^https:\/\/[^\s"']+$/.test(src);
  if (!src || !safe) return words;
  return `${words}<img class="ts-shot" src="${escapeHtml(src)}" alt="${escapeHtml(step.title)}" loading="lazy" />`;
}

/** driver.js has no "over": letting it choose is better than guessing wrong. */
const sideFor = (step: TutorialStep) => (step.side === "over" ? undefined : step.side);

function skippedNote(skipped: { step: TutorialStep; note: string }[]): string {
  const lines = skipped.map((s) => `<li>${escapeHtml(s.note)}</li>`).join("");
  const count = skipped.length;
  return [
    `<p>${count === 1 ? "One step was" : `${count} steps were`} left out, because what ${count === 1 ? "it points" : "they point"} at is not on this screen:</p>`,
    `<ul class="ts-skips">${lines}</ul>`,
    "<p>Everything else in this tutorial is up to date.</p>",
  ].join("");
}

/**
 * Start a tour. Resolves to null when there is nothing to show at all, which
 * the caller turns into a sentence rather than an empty overlay.
 */
export async function runTour(tutorial: Tutorial, startAt = 0, events: TourEvents = {}): Promise<TourHandle | null> {
  const { driver } = await import("driver.js");

  const probe = probeIn();
  const here = window.location.pathname;
  const shown: TutorialStep[] = [];
  const skipped: { step: TutorialStep; note: string }[] = [];

  for (const step of tutorial.steps) {
    // A step that belongs to another page of this app cannot be highlighted
    // from here. Say which page rather than pretending.
    if (step.path && step.path !== here) {
      skipped.push({ step, note: `"${step.title}" is on ${step.path}, not this page.` });
      continue;
    }
    const resolution = resolveStep(step, probe);
    if (resolution.kind === "missing") {
      skipped.push({ step, note: resolution.note });
      continue;
    }
    shown.push(step);
  }

  for (const s of skipped) events.onSkipped?.(s.step, s.note);

  if (!shown.length) return null;

  const steps = shown.map((step) => {
    const resolution = resolveStep(step, probe);
    const element = resolution.kind === "found" ? (elementFor(resolution.selector) ?? resolution.selector) : undefined;
    return {
      ...(element ? { element } : {}),
      // Between resolving and highlighting, a panel can still be animating in
      // or a menu can close. A short wait, then driver's own skip, rather than
      // a popover in the corner.
      ...(element ? { waitForElement: 800, skipMissingElement: true } : {}),
      popover: {
        title: step.title,
        description: bodyHtml(step),
        ...(element ? { side: sideFor(step), align: "start" as const } : {}),
        popoverClass: `ts-pop${element ? "" : " ts-pop-screen"}`,
      },
    };
  });

  if (skipped.length) {
    steps.push({
      popover: {
        title: skipped.length === 1 ? "One step was skipped" : `${skipped.length} steps were skipped`,
        description: skippedNote(skipped),
        popoverClass: "ts-pop ts-pop-screen ts-pop-skip",
      },
    });
  }

  const lastIndex = steps.length - 1;
  let reachedEnd = false;
  const tour = driver({
    steps,
    showProgress: steps.length > 1,
    progressText: "{{current}} of {{total}}",
    nextBtnText: "Next",
    prevBtnText: "Back",
    doneBtnText: "Done",
    allowClose: true,
    smoothScroll: true,
    stagePadding: 6,
    stageRadius: 10,
    overlayColor: "#04060c",
    overlayOpacity: 0.72,
    popoverClass: "ts-pop",
    onHighlighted: (_el, _step, opts) => {
      const index = opts.index ?? 0;
      if (index >= lastIndex) reachedEnd = true;
      events.onStep?.(index);
    },
    onDestroyed: (_el, _step, opts) => {
      // Where the tour actually was when it closed decides this, not only what
      // `onHighlighted` managed to record: pressing Done the moment the last
      // step appears can beat that callback, and a finished tutorial filed as
      // abandoned then offers to resume something the reader completed.
      const index = opts.index ?? -1;
      if (reachedEnd || (index >= 0 && index >= lastIndex) || opts.reason === "done") events.onDone?.();
      else events.onClose?.();
    },
  });

  tour.drive(Math.min(Math.max(0, startAt), steps.length - 1));
  return {
    stop: () => {
      if (tour.isActive()) tour.destroy();
    },
  };
}
