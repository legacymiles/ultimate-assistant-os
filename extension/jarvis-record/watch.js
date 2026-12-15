// ---------------------------------------------------------------------------
// The watcher: saves what you type, without you pressing anything.
//
// This is the one part of the extension that runs on a website without a click,
// and it runs ONLY on a site the owner switched on — "Watch this site" in the
// popup, which asks Chrome for that one origin and registers this file for it.
// Turning the site off unregisters it. There is no pattern here that matches
// anything broadly; see background.js, which owns the registration.
//
// What it does, and the three rules it keeps:
//
//   1. It reads the same fields the button reads, using content.js's own
//      readers (window.__jarvisRecord, isolated world). Passwords, hidden
//      inputs, file pickers and search boxes are not fields as far as that
//      reader is concerned, so they are not fields here either.
//   2. It sends the WHOLE filled form each time, not the box that just
//      changed. The inbox replaces a site's waiting capture with the newest
//      one (inbox.ts), so the fullest version wins and going back to correct
//      an answer corrects what is waiting rather than adding to it.
//   3. It sends nothing that the matcher could not place in the Record.
//      Deciding that needs the hub, so it happens in background.js — but it is
//      the reason a card number in an unrecognised box never leaves the page.
//
// Nothing here fills anything in, and nothing here submits. It is a recorder.
// ---------------------------------------------------------------------------

(() => {
  if (window.__jarvisWatching) return; // Re-injection is harmless but pointless.
  window.__jarvisWatching = true;

  // Long enough that typing a sentence is one save rather than forty, short
  // enough that tabbing out of the last box and closing the tab still lands.
  const QUIET_MS = 2500;
  /** A form being filled in is worth watching; a search box is not. */
  const MIN_FIELDS = 2;

  let timer = null;
  let lastSent = "";

  function readers() {
    const r = window.__jarvisRecord;
    return r && typeof r.fields === "function" ? r : null;
  }

  /** Everything currently answered on the page, in the button's own shape. */
  function filled() {
    const r = readers();
    if (!r) return [];
    try {
      return r.fields().filter((f) => f.value);
    } catch {
      return [];
    }
  }

  function send(reason) {
    const fields = filled();
    if (fields.length < MIN_FIELDS) return;

    // Don't re-send an unchanged form. A long application fires change events
    // on every step of its own validation, and the owner reading back what
    // they typed should not cost a round trip each time.
    const print = JSON.stringify(fields.map((f) => [f.ref, f.value]));
    if (print === lastSent) return;
    lastSent = print;

    try {
      chrome.runtime.sendMessage({
        type: "watched",
        reason,
        page: {
          site: location.hostname,
          title: document.title,
          href: location.href,
          fields,
        },
      });
    } catch {
      // The service worker was asleep or the extension was just reloaded.
      // The next change sends again; nothing here is the only copy of
      // anything, because the page still holds every answer.
    }
  }

  function later(reason) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      send(reason);
    }, QUIET_MS);
  }

  function now(reason) {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    send(reason);
  }

  // `change` covers dropdowns, checkboxes and a text box being left; `blur`
  // catches the frameworks that re-render instead of firing change. Both are
  // listened for on the way down, because an application that calls
  // stopPropagation on its own form is common and is not our business.
  document.addEventListener("change", () => later("change"), true);
  document.addEventListener("blur", () => later("blur"), true);

  // The three moments the page is about to stop existing with answers in it.
  // Submit above all: it is the one point where every answer is present and
  // final, and it is also the last instant this script is alive.
  document.addEventListener("submit", () => now("submit"), true);
  window.addEventListener("pagehide", () => now("leaving"));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") now("hidden");
  });
})();
