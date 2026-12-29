"use client";

// ---------------------------------------------------------------------------
// Video Studio: one shell, six sections, one set of records.
//
// The Studio chat and its workflow wall are Home and Create; the other four
// sections are new pages over the same channels, plans and videos. StudioTab
// stays mounted while the owner visits another section, because a render or a
// half-written prompt must not die because they went to check the calendar.
//
// The section is in the hash (#studio/workflows, #studio/planner, …) so a
// reload, a bookmark and the back button all land where the owner was.
// ---------------------------------------------------------------------------

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { useBoard } from "@/components/social-personas/useBoard";
import { loadHub, startHub, useHub, watchRenderer } from "@/lib/video-hub/client";
import { canApprove } from "@/lib/video-hub/registry";
import type { JarvisStore } from "@/lib/jarvis/types";
import type { Profile } from "@/lib/new-dashboard/types";
import { Icon } from "../icons";
import { JarvisChatDock } from "../jarvis-chat/JarvisChatDock";
import { CastingHost } from "../jarvis/video-swap/CastingHost";
import { castingRead } from "@/lib/studio/video-swap/chatRead";
import { StudioTab } from "../jarvis/StudioTab";
import { IdeaReel, WeekRibbon } from "./HomeSections";
import type { SectionId } from "./ui";
import "./video-hub.css";
import "./home.css";

const wait = () => (
  <div className="vh-page" aria-busy="true">
    <div className="vh-skel" style={{ height: 42, width: 280, marginBottom: 20 }} />
    <div className="vh-skel" style={{ height: 360 }} />
  </div>
);
const PlannerPage = dynamic(() => import("./PlannerPage").then((m) => m.PlannerPage), { ssr: false, loading: wait });
const LibraryPage = dynamic(() => import("./LibraryPage").then((m) => m.LibraryPage), { ssr: false, loading: wait });
const AnalyticsPage = dynamic(() => import("./AnalyticsPage").then((m) => m.AnalyticsPage), { ssr: false, loading: wait });
const RegistryPage = dynamic(() => import("./RegistryPage").then((m) => m.RegistryPage), { ssr: false, loading: wait });

/** Home keeps the hash the wall and every saved link already use. */
const HASH: Record<SectionId, string> = { home: "workflows", create: "create", planner: "planner", library: "library", analytics: "analytics", registry: "registry" };

export const HUB_HASH = /^#?studio\/(workflows|create|planner|library|analytics|registry)$/;

const sectionOf = (hash: string): SectionId => {
  const tail = HUB_HASH.exec(hash)?.[1] ?? "workflows";
  return (Object.entries(HASH).find(([, h]) => h === tail)?.[0] ?? "home") as SectionId;
};

const SECTIONS: { id: SectionId; label: string; icon: keyof typeof Icon }[] = [
  { id: "home", label: "Home", icon: "Home" },
  { id: "create", label: "Create", icon: "Sparkles" },
  { id: "planner", label: "Planner", icon: "Calendar" },
  { id: "library", label: "Library", icon: "Film" },
  { id: "analytics", label: "Analytics", icon: "Target" },
  { id: "registry", label: "Registry", icon: "Shield" },
];

export function VideoHub({ store, commit, profile, onDashboardChanged, onBack }: { store: JarvisStore; commit: (s: JarvisStore) => void; profile: Profile | null; onDashboardChanged?: () => void; onBack: () => void }) {
  const [section, setSection] = useState<SectionId>("home");
  const [focus, setFocus] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const [renderer, setRenderer] = useState<{ ok: boolean; queue?: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);

  const flash = useCallback((text: string, bad = false) => {
    setToast({ text, bad });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), bad ? 8000 : 4500);
  }, []);

  // The board's own controller: account syncs, the posting queue, lessons.
  const { board } = useBoard(flash);
  useEffect(() => startHub(), []);

  const { ideas, registry, error, persistence, loaded, filing, deck } = useHub();

  useEffect(() => {
    const read = () => HUB_HASH.test(window.location.hash) && setSection(sectionOf(window.location.hash));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  useEffect(() => watchRenderer(setRenderer), []);

  const go = useCallback((to: SectionId, at?: string) => {
    setFocus(at ?? null);
    setSection(to);
    window.location.hash = `studio/${HASH[to]}`;
    stage.current?.scrollTo({ top: 0 });
  }, []);
  // On a phone the bar scrolls; the section you're in should never be off its edge.
  useEffect(() => {
    document.querySelector(".vh-nav [aria-current='page']")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [section]);
  const clearFocus = useCallback(() => setFocus(null), []);

  // Something was loaded into the deck from anywhere: show the deck.
  const seen = useRef(deck?.nonce ?? 0);
  useEffect(() => {
    if (!deck || deck.nonce === seen.current) return;
    seen.current = deck.nonce;
    if (section !== "create") go("home");
  }, [deck, go, section]);

  const waiting = ideas.filter((i) => i.status === "new" && board.personas.some((p) => p.id === i.channelId)).length;
  const toApprove = Object.values(registry.entries).filter((e) => canApprove(e).ok).length;
  const counts: Partial<Record<SectionId, number>> = { home: waiting, registry: toApprove };
  const page = { flash, go, focus, clearFocus };
  const onDeck = section === "home" || section === "create";

  return (
    <div className="vh">
      <div className="vh-bar">
        <button type="button" className="vh-back" onClick={onBack} title="Back to the studios">
          <Icon.ArrowLeft width={13} height={13} /> Studios
        </button>
        <div className="vh-name">
          Video Studio
          <span>The video agent</span>
        </div>
        <nav className="vh-nav" aria-label="Video Studio">
          {SECTIONS.map((s) => {
            const I = Icon[s.icon];
            return (
              <button key={s.id} type="button" aria-current={section === s.id ? "page" : undefined} onClick={() => go(s.id)}>
                <I />
                {s.label}
                {counts[s.id] ? <b aria-label={s.id === "home" ? `${counts[s.id]} ideas waiting` : `${counts[s.id]} waiting for your approval`}>{counts[s.id]}</b> : null}
              </button>
            );
          })}
        </nav>
        <div className="vh-barend">
          {filing && (
            <span className="vh-pill" aria-live="polite">
              Storing {filing.title.slice(0, 24)} {Math.round(filing.progress * 100)}%
            </span>
          )}
          {renderer && (
            <span className={`vh-pill ${renderer.ok ? "is-on" : ""}`} title={renderer.ok ? "Videos render free on this PC." : "Run tools/studio-bridge/install-autostart.cmd once on your PC and videos render here for free."}>
              <i aria-hidden /> {renderer.ok ? `Local renderer on${renderer.queue ? `, ${renderer.queue} in line` : ""}` : "Local renderer off"}
            </span>
          )}
        </div>
      </div>

      <div className="vh-stage" ref={stage}>
        {onDeck && loaded && error && (
          <p className="vh-note is-bad" style={{ margin: "14px 34px 0" }}>
            {error}
            <button type="button" className="hm-link" onClick={() => void loadHub()}>
              Try again
            </button>
          </p>
        )}
        {loaded && !error && persistence && !/^(localhost|127\.)/.test(window.location.hostname) && (
          <p className="vh-note" style={{ margin: "14px 34px 0" }}>
            {persistence}
          </p>
        )}
        {/* Kept mounted: a conversation or a half-written prompt survives a look at the calendar. */}
        <div className="vh-deck" hidden={!onDeck}>
          <StudioTab
            store={store}
            commit={commit}
            profile={profile}
            {...(onDashboardChanged ? { onDashboardChanged } : {})}
            mode={section === "create" ? "create" : "home"}
            onGo={go}
            between={
              <>
                <IdeaReel flash={flash} go={go} />
                <WeekRibbon go={go} />
              </>
            }
          />
        </div>
        {/* The one Jarvis chat, on the sections that have none of their own.
            Home and Create already have the deck's chat, so the dock stays
            off there rather than putting two boxes on one screen. */}
        {!onDeck && <JarvisChatDock purpose="video" accent="#47e8ff" read={castingRead} />}
        {/* "make a video of Brandy as the lady dancing" opens the casting sheet
            over this studio, with Brandy already in a chair. */}
        <CastingHost />
        {section === "planner" && <PlannerPage {...page} />}
        {section === "library" && <LibraryPage {...page} />}
        {section === "analytics" && <AnalyticsPage {...page} />}
        {section === "registry" && <RegistryPage {...page} />}
      </div>

      {toast && (
        <div role="status" className={`vh-toast ${toast.bad ? "is-bad" : ""}`}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
