"use client";

// ---------------------------------------------------------------------------
// Discovery — the shell.
//
// Seven places, named in the brief: Discover, Map, Happening Now, My
// Collections, Deals & Rewards, Community, AI Agent. A collapsible rail on a
// laptop, a bottom bar on a phone, and the Map is the home screen because the
// brief calls it the most important feature.
//
// The rail is the Feature Rail (house-standard): every section visible at
// once, named in words, nothing behind a hamburger, nothing more than two
// clicks away.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";

import { useDiscovery } from "@/lib/discovery/useDiscovery";
import { AdminView } from "./AdminView";
import { CollectionsView } from "./CollectionsView";
import { CommunityView } from "./CommunityView";
import { Concierge } from "./Concierge";
import { DealsRewards } from "./DealsRewards";
import { DiscoverFeed } from "./DiscoverFeed";
import { EventsView } from "./EventsView";
import { MapView } from "./MapView";
import { Icon, Note } from "./parts";
import "./discovery.css";

type Section = "map" | "discover" | "events" | "collections" | "deals" | "community" | "agent" | "admin";

const SECTIONS: { id: Section; label: string; icon: string; blurb: string; ownerOnly?: boolean }[] = [
  { id: "map", label: "Map", icon: "map", blurb: "Everything around you" },
  { id: "discover", label: "Discover", icon: "discover", blurb: "Picked for you" },
  { id: "events", label: "Happening now", icon: "events", blurb: "What's on, and when" },
  { id: "collections", label: "My collections", icon: "collections", blurb: "Everything you've saved" },
  { id: "deals", label: "Deals & rewards", icon: "deals", blurb: "Offers, birthday, fuel, wallet" },
  { id: "community", label: "Community", icon: "community", blurb: "Resources and people" },
  { id: "agent", label: "Ask", icon: "agent", blurb: "The local concierge" },
  { id: "admin", label: "Owner desk", icon: "admin", blurb: "Moderation and sources", ownerOnly: true },
];

/** The five that fit a phone's thumb. Everything else is in the More sheet. */
const PHONE_TABS: Section[] = ["map", "discover", "events", "collections", "deals"];

export function DiscoveryApp({ embedded = false }: { embedded?: boolean }) {
  const d = useDiscovery();
  const [section, setSection] = useState<Section>("map");
  const [more, setMore] = useState(false);
  const [ask, setAsk] = useState<{ text: string; at: number } | undefined>();

  // The section lives in the address, so a link to one opens on it.
  //
  // The hashchange listener is not decoration: following a second #section link
  // while the app is already open changes the address WITHOUT remounting, so a
  // mount-only read leaves the screen on whatever was already showing. Caught
  // by opening #discover from the map and landing back on the map.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const apply = () => {
      const hash = window.location.hash.replace("#", "");
      if (SECTIONS.some((s) => s.id === hash)) setSection(hash as Section);
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);

  const go = useCallback((next: Section) => {
    setSection(next);
    setMore(false);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${next}`);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  /** A question handed over from the map or the feed. Fills the box; never sends. */
  const askAgent = useCallback(
    (question: string) => {
      setAsk({ text: question, at: Date.now() });
      go("agent");
    },
    [go],
  );

  const owner = d.feed?.owner ?? false;
  const visible = SECTIONS.filter((s) => !s.ownerOnly || owner);

  return (
    <div className="dsc" data-theme="dark">
      <div className="dsc-aurora" aria-hidden />

      <div className="relative z-[1] flex">
        {/* The rail. Sticky, always open on a laptop — the Feature Rail. */}
        {!embedded ? (
          <nav className="dsc-rail" aria-label="Discovery sections">
            <div className="mb-5 px-2">
              <p className="text-[12px] font-bold uppercase tracking-[0.16em]" style={{ color: "var(--dsc-accent)" }}>
                Discovery
              </p>
              <p className="mt-1 text-[13px] leading-snug" style={{ color: "var(--dsc-dim)" }}>
                {d.where.label || "Tell me where you are"}
              </p>
            </div>

            {visible.map((s) => (
              <button key={s.id} className="dsc-railbtn" aria-current={section === s.id} onClick={() => go(s.id)}>
                <Icon name={s.icon} />
                <span>
                  {s.label}
                  <small>{s.blurb}</small>
                </span>
              </button>
            ))}

            <div className="mt-auto px-2 pt-6">
              {d.feed && !d.feed.signedIn ? (
                <a className="dsc-btn w-full" href="/login?next=/apps/discovery">
                  Sign in to save things
                </a>
              ) : (
                <p className="text-[12px] leading-snug" style={{ color: "var(--dsc-dim)" }}>
                  Signed in{d.feed?.profile?.handle ? ` as @${d.feed.profile.handle}` : ""}.
                  {d.feed?.local ? " Running on this machine with no database connected." : ""}
                </p>
              )}
            </div>
          </nav>
        ) : null}

        <main
          className={`flex min-h-dvh min-w-0 flex-1 flex-col gap-4 px-4 pt-5 sm:px-6 lg:px-8 ${
            embedded ? "pb-6" : "pb-28 lg:pb-8"
          }`}
        >
          {/* Everything a section needs to say about failure, said once, here. */}
          {d.error ? (
            <Note tone="bad">
              {d.error}{" "}
              <button className="underline" onClick={() => void d.reload()}>
                Try again
              </button>
            </Note>
          ) : null}

          {d.flash ? (
            <p
              className="rounded-2xl px-4 py-3 text-[14px] font-semibold"
              role="status"
              style={{ background: "color-mix(in oklab, var(--dsc-accent) 16%, transparent)", color: "var(--dsc-ink)" }}
            >
              {d.flash}
            </p>
          ) : null}

          {/* Asked once, at the top, until it is answered one way or the other. */}
          {d.where.state === "unset" && !d.loading ? (
            <section className="dsc-glass flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[16px] font-bold">Where are you?</p>
                <p className="mt-1 text-[13.5px]" style={{ color: "var(--dsc-dim)" }}>
                  Distances and &ldquo;near me&rdquo; need a location. Share it, or type a town — both work exactly the
                  same, forever.
                </p>
              </div>
              <div className="flex flex-none gap-2">
                <button className="dsc-btn" onClick={d.askForLocation}>
                  <Icon name="pin" size={18} />
                  Share my location
                </button>
                <button className="dsc-btn dsc-btn-quiet" onClick={() => go("map")}>
                  Type a town
                </button>
              </div>
            </section>
          ) : null}

          {section === "map" ? <MapView d={d} onAskAgent={askAgent} /> : null}
          {section === "discover" ? <DiscoverFeed d={d} onAskAgent={askAgent} /> : null}
          {section === "events" ? <EventsView d={d} onAskAgent={askAgent} /> : null}
          {section === "collections" ? <CollectionsView d={d} /> : null}
          {section === "deals" ? <DealsRewards d={d} /> : null}
          {section === "community" ? <CommunityView d={d} /> : null}
          {section === "agent" ? <Concierge d={d} ask={ask} /> : null}
          {section === "admin" && owner ? <AdminView d={d} /> : null}
        </main>
      </div>

      {/* The phone bar. Five thumbs' worth, then More. */}
      {!embedded ? (
        <nav className="dsc-tabbar dsc-glass" aria-label="Discovery sections">
          {PHONE_TABS.map((id) => {
            const s = SECTIONS.find((x) => x.id === id)!;
            return (
              <button key={id} className="dsc-tab" aria-current={section === id} onClick={() => go(id)}>
                <Icon name={s.icon} size={21} />
                {s.label.split(" ")[0]}
              </button>
            );
          })}
          <button className="dsc-tab" aria-current={!PHONE_TABS.includes(section)} onClick={() => setMore(true)}>
            <Icon name="agent" size={21} />
            More
          </button>
        </nav>
      ) : null}

      {more ? (
        <div className="dsc-sheet lg:hidden" role="dialog" aria-modal="true" onClick={() => setMore(false)}>
          <div className="dsc-glass p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="dsc-h2 mb-4">Everything else</h2>
            <div className="flex flex-col gap-2">
              {visible
                .filter((s) => !PHONE_TABS.includes(s.id))
                .map((s) => (
                  <button key={s.id} className="dsc-railbtn" onClick={() => go(s.id)}>
                    <Icon name={s.icon} />
                    <span>
                      {s.label}
                      <small>{s.blurb}</small>
                    </span>
                  </button>
                ))}
            </div>
            <button className="dsc-btn dsc-btn-quiet mt-4 w-full" onClick={() => setMore(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
