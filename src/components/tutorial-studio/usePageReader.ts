"use client";

// ---------------------------------------------------------------------------
// Reading another app's real screen, from the studio.
//
// The app is loaded in a hidden iframe on the same origin, in the owner's own
// signed-in session, and its buttons are read straight out of its DOM. That is
// what makes everything downstream true: the target picker offers things that
// exist, the model is handed a closed list it must choose from, and the health
// check reports what a reader would actually get.
//
// The alternative — scanning the source for `data-tutorial` strings — would
// list hooks that are in the code but not on the screen, which is precisely
// the lie this app is here to stop.
//
// A hub app can take a moment to fetch its own data, so the read waits for
// `load` and then for the page to settle. Reading again is one press.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef } from "react";
import { probeIn, scanHooks } from "@/lib/tutorial-studio/client";
import type { PageHook } from "@/lib/tutorial-studio/draft";

/** How long to let a client-rendered app finish its first fetch. */
export const SETTLE_MS = 1400;
/**
 * Generous on purpose. An app being opened for the first time in a dev server
 * has to be compiled before it answers, and some of these apps carry Three.js
 * or Cesium. Timing out early produces "that page took too long" for a page
 * that was simply cold, which reads as a broken studio.
 */
const LOAD_TIMEOUT_MS = 45_000;

export interface ReadResult {
  hooks: PageHook[];
  /** Selectors asked about that were found. Only set when probing. */
  present?: string[];
  error?: string;
}

const CANT_READ =
  "That page could not be read. Open it in a tab first — if it needs a sign-in or a password gate, the studio sees the gate rather than the app.";

export function usePageReader() {
  const host = useRef<HTMLDivElement | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    const div = document.createElement("div");
    // Off-screen rather than display:none — a hidden iframe does not lay out,
    // and every element in it would then measure zero and read as invisible.
    div.setAttribute("aria-hidden", "true");
    div.setAttribute("data-tutorial-ui", "");
    div.style.cssText = "position:fixed;left:-10000px;top:0;width:1200px;height:900px;opacity:0;pointer-events:none;";
    document.body.appendChild(div);
    host.current = div;
    return () => {
      div.remove();
      host.current = null;
    };
  }, []);

  /**
   * Load `route` out of sight and run `withDoc` against its document.
   * `width` lets a phone's screen be read as well as a laptop's.
   */
  const open = useCallback(
    async <T,>(route: string, withDoc: (doc: Document) => T, width = 1200): Promise<{ value?: T; error?: string }> => {
      const div = host.current;
      if (!div) return { error: "The studio is not ready yet." };
      if (busy.current) return { error: "Still reading the last page — one moment." };
      busy.current = true;
      const frame = document.createElement("iframe");
      frame.style.cssText = `width:${width}px;height:900px;border:0;`;
      frame.setAttribute("title", "Reading an app's screen");
      div.appendChild(frame);

      try {
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(
            () => reject(new Error("That page took too long to open. Open it in a tab once so it is warm, then try again.")),
            LOAD_TIMEOUT_MS,
          );
          frame.addEventListener("load", () => {
            window.clearTimeout(timer);
            resolve();
          });
          frame.addEventListener("error", () => {
            window.clearTimeout(timer);
            reject(new Error(CANT_READ));
          });
          frame.src = route;
        });
        await new Promise((r) => window.setTimeout(r, SETTLE_MS));
        const doc = frame.contentDocument;
        if (!doc || !doc.body) return { error: CANT_READ };
        return { value: withDoc(doc) };
      } catch (e) {
        return { error: e instanceof Error ? e.message : CANT_READ };
      } finally {
        frame.remove();
        busy.current = false;
      }
    },
    [],
  );

  /** Everything on that page a step could point at. */
  const readHooks = useCallback(
    async (route: string, width?: number): Promise<ReadResult> => {
      const { value, error } = await open(route, (doc) => scanHooks(doc), width);
      return { hooks: value ?? [], ...(error ? { error } : {}) };
    },
    [open],
  );

  /** Which of these selectors are really on that page, and visible. */
  const probe = useCallback(
    async (route: string, selectors: string[], width?: number): Promise<ReadResult> => {
      const { value, error } = await open(
        route,
        (doc) => {
          const on = probeIn(doc);
          return { hooks: scanHooks(doc), present: selectors.filter((s) => on(s)) };
        },
        width,
      );
      return { hooks: value?.hooks ?? [], present: value?.present ?? [], ...(error ? { error } : {}) };
    },
    [open],
  );

  return { readHooks, probe };
}
