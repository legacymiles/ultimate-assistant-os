"use client";

// ---------------------------------------------------------------------------
// Game Studio › Catalog — browse every PS4 and PS5 title in the catalog.
//
// The catalog itself is a self-contained static page under
// `public/game-catalog/` (see CATALOG_PATH in src/lib/studio-home/games.ts for
// why it stays static rather than becoming React). This section's only job is
// to put it on screen as part of the studio: same origin, the studio's header
// the only header, full height, and an honest way out when it does not load.
// The way to full screen lives in the catalog's own toolbar (?embed=1 shows
// it), not as a button floating over the page: floating, it covered the
// detail drawer.
//
// Why a frame and not a port: 4,697 rows with their own lazy renderer, facet
// tallies and cover-fallback chain already work and are tested, and a 1.9 MB
// data file has no business in the hub's JS bundle.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { CATALOG_COUNT_LABEL, CATALOG_EMBED_PATH, CATALOG_PATH } from "@/lib/studio-home/games";
import { reportCaught } from "@/lib/site-errors/client";
import { Icon } from "../icons";
import "./game-catalog.css";

/** How long the frame gets before we stop pretending it is still coming. */
const PATIENCE_MS = 15_000;

/**
 * An id that only the real catalog page has. A frame fires `load` for its own
 * error page too — measured: aborting the request still fired `load`, so
 * trusting it alone showed a blank frame with no way out and nothing in the
 * error log. The frame is same origin, so asking it what it is actually
 * answers.
 */
const PROOF_ID = "tally";

export function GameCatalog() {
  // Bumping this remounts the iframe, which is how Try again actually retries.
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const frame = useRef<HTMLIFrameElement | null>(null);
  const timer = useRef<number | null>(null);

  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  useEffect(() => {
    setState("loading");
    clear();
    timer.current = window.setTimeout(() => {
      setState((s) => {
        if (s === "loading") {
          reportCaught(new Error(`catalog frame silent after ${PATIENCE_MS}ms`), "game-studio/catalog");
          return "failed";
        }
        return s;
      });
    }, PATIENCE_MS);
    return clear;
  }, [attempt]);

  const fail = useCallback((why: string) => {
    clear();
    // Logged, not just shown: the owner reads the error log before being asked
    // what broke.
    reportCaught(new Error(why), "game-studio/catalog");
    setState("failed");
  }, []);

  const onLoad = useCallback(() => {
    let real = false;
    try {
      real = Boolean(frame.current?.contentDocument?.getElementById(PROOF_ID));
    } catch {
      real = false; // an error page can even be cross origin
    }
    if (!real) {
      fail("catalog frame loaded something that is not the catalog");
      return;
    }
    clear();
    setState("ready");
  }, [fail]);

  const onError = useCallback(() => fail("catalog frame refused to load"), [fail]);

  if (state === "failed") {
    return (
      <div className="gcat gcat--down">
        <div className="gcat-down">
          <span className="gcat-down-mark" aria-hidden>
            <Icon.Grid width={22} height={22} />
          </span>
          <h2>The catalog did not open</h2>
          <p>
            The game list lives at <code>{CATALOG_PATH}</code> and it did not answer. Nothing is lost — it is a page,
            not your data.
          </p>
          <div className="gcat-down-acts">
            <button type="button" className="gcat-btn gcat-btn--go" onClick={() => setAttempt((n) => n + 1)}>
              <Icon.Refresh width={15} height={15} aria-hidden />
              Try again
            </button>
            <a className="gcat-btn" href={CATALOG_PATH} target="_blank" rel="noopener noreferrer">
              <Icon.Launch width={15} height={15} aria-hidden />
              Open it in a new tab
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="gcat" data-state={state}>
      {state === "loading" && (
        <div className="gcat-wait" role="status">
          <div className="gcat-spin" aria-hidden />
          <p>Opening {CATALOG_COUNT_LABEL} titles…</p>
        </div>
      )}

      <iframe
        key={attempt}
        ref={frame}
        className="gcat-frame"
        src={CATALOG_EMBED_PATH}
        title={`Game catalog — ${CATALOG_COUNT_LABEL} PS4 and PS5 titles, searchable and filterable`}
        onLoad={onLoad}
        onError={onError}
        loading="eager"
      />
    </div>
  );
}
