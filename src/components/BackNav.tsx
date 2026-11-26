"use client";

// ---------------------------------------------------------------------------
// Turns every `data-back` link into a real browser Back.
//
// Mounted once, in the root layout, so an app does not have to import anything
// to get the behaviour — it marks its back link and that is all. See lib/nav.ts
// for why this is a link interceptor rather than a <button>.
//
// It only steps back when it KNOWS there is somewhere to go: a page this tab
// navigated to from inside the app, or a same-origin referrer. Calling back()
// blind is how you end up on the page the user was reading before they opened
// your app — or, in a fresh tab, on nothing at all. Everywhere else the click
// is left alone and the link's own href (App plugins) answers it.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

export function BackNav() {
  const router = useRouter();
  const path = usePathname();
  // How many pages this tab has shown since the app was loaded. 1 is the page
  // you landed on, and landing somewhere is not having been anywhere.
  const seen = useRef(0);

  useEffect(() => {
    seen.current += 1;
  }, [path]);

  useEffect(() => {
    function sameOriginReferrer(): boolean {
      try {
        return Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin;
      } catch {
        return false;
      }
    }

    function onClick(event: MouseEvent) {
      // Leave every deliberate "somewhere else" click alone: a new tab, a new
      // window, a download. Those are the user asking NOT to leave this page.
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[data-back]");
      if (!link) return;
      if (link.getAttribute("target") === "_blank") return;

      const canGoBack = seen.current > 1 || (window.history.length > 1 && sameOriginReferrer());
      if (!canGoBack) return; // the href stands: App plugins.

      // Capture phase + stopPropagation: next/link listens on the anchor
      // itself, and without this both handlers run and we navigate twice.
      event.preventDefault();
      event.stopPropagation();
      router.back();
    }

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);

  return null;
}
