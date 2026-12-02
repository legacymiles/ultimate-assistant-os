"use client";

// The frame. Cook Connect is two apps in one account: a Cookbook / Connect
// switch sits in the espresso band at the top of every screen, and a floating
// dock in the bottom middle carries that side's destinations (owner's pick of
// 2026-12-02, mockup 2 "Polished": no side rail, no bottom bar, just floating
// icons that grow one at a time under the pointer). Profile, follows and
// followers are the same on both sides — it is one account.

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useCook, type Route } from "./CookConnect";
import { BackIcon, GearIcon, SoundOffIcon, SoundOnIcon } from "./icons";
import { cx } from "./ui";
import { SideToggle } from "./SideToggle";
import { CoverSlot } from "./Columns";
import { CookDock } from "./CookDock";
import { sounds } from "@/lib/cook-connect/sounds";
import { type Side } from "@/lib/cook-connect/sides";
import { usePersonal } from "@/lib/cook-connect/personal";

/** Each side's home screens: a screen not listed here is a detail screen and gets a Back button. */
const HOMES: Record<Side, string[]> = {
  cookbook: ["discover", "cookbooks", "feed", "explore", "journal", "leaderboards"],
  connect: ["play", "feed", "explore", "leaderboards"],
};

/** The card tables fill the screen, so the dock tucks away there until the pointer reaches the bottom. */
const TABLES = new Set(["spades", "chess"]);

/** Which dock icon a route belongs under, including its detail screens. */
function sectionFor(route: Route): string {
  switch (route.page) {
    case "explore":
    case "group": return "explore";
    case "profile":
    case "settings": return "profile";
    case "feed": return "feed";
    case "discover": return "discover";
    case "cookbooks":
    case "cookbook":
    case "recipe":
    case "new-recipe":
    case "new-cookbook":
    case "shared": return "cookbooks";
    case "play":
    case "spades":
    case "chess": return "play";
    case "journal": return "journal";
    case "leaderboards": return "leaderboards";
  }
}

const TITLES: Record<string, string> = {
  discover: "Discover",
  play: "Play",
  feed: "Feed",
  explore: "Explore",
  cookbooks: "Cookbooks",
  journal: "Journal",
  leaderboards: "Leaderboards",
  profile: "Profile",
};

export function CookShell({ children }: { children: ReactNode }) {
  const { route, side, setSide, navigate, back, canGoBack, profile, isLocal, signOut, userId } = useCook();
  const { settings } = usePersonal(userId);
  const [muted, setMuted] = useState(() => sounds.muted);
  // The full-width place under the top bar where each screen's cover band lands.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const section = sectionFor(route);
  const isDetail = !HOMES[side].includes(route.page);
  const atTable = TABLES.has(route.page);

  const toggleSound = () => {
    const next = !muted;
    sounds.muted = next;
    setMuted(next);
    if (!next) sounds.playerJoin();
  };

  // No display value here: each button says when it shows (hidden sm:inline-flex …).
  const quiet = "items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12px] font-semibold "
    + "text-[var(--cc-ink-muted)] transition-colors duration-150 hover:bg-[rgba(255,255,255,0.08)] hover:text-[var(--cc-ink)]";

  return (
    <div
      className="cc flex min-h-screen flex-col"
      data-side={side}
      data-page={route.page}
      data-motion={settings.motion === "system" ? undefined : settings.motion}
    >
      {/* The band's top row: wordmark, the two-apps switch, and the way out. */}
      <header className="cc-band cc-topbar sticky top-0 z-20" aria-label={`Cook Connect — ${TITLES[section] ?? "Cook Connect"}`}>
        {canGoBack && isDetail && (
          <button type="button" onClick={back} className={cx(quiet, "-ml-1 inline-flex")} aria-label="Back">
            <BackIcon size={15} />
            <span className="hidden sm:inline">Back</span>
          </button>
        )}
        <span className="hidden md:block"><Wordmark side={side} /></span>
        <SideToggle side={side} onChange={setSide} className="cc-topbar-switch" />
        <span className="flex-1" />
        {isLocal && (
          <span className="hidden rounded-full border border-[rgba(232,194,106,0.35)] px-2.5 py-1 text-[11px] font-semibold text-[#e8c26a] lg:inline">
            Demo mode — saved in this browser
          </span>
        )}
        <button
          type="button"
          onClick={toggleSound}
          title={muted ? "Sound off — tap to turn on" : "Sound on — tap to mute"}
          className={cx(quiet, "hidden sm:inline-flex")}
        >
          {muted ? <SoundOffIcon size={15} /> : <SoundOnIcon size={15} />}
          <span className="sr-only">{muted ? "Sound off" : "Sound on"}</span>
        </button>
        <button type="button" onClick={() => navigate({ page: "settings" })} className={cx(quiet, "hidden sm:inline-flex")}>
          <GearIcon size={14} />
          Settings
        </button>
        {profile && (
          <button type="button" onClick={() => void signOut()} className={cx(quiet, "hidden md:inline-flex")}>
            Sign out
          </button>
        )}
        {/* Out of the app entirely, back to the assistant. A real link, so
            it leaves Cook Connect rather than moving inside it. */}
        <Link href="/apps/jarvis" aria-label="Back to Jarvis" className="cc-jarvis">
          <BackIcon size={14} />
          <span className="hidden sm:inline">Jarvis</span>
        </Link>
      </header>

      {/* Keyed on the side so flipping halves plays a short hand-off. Room at the
          bottom so the floating dock never sits on the last thing you can tap. */}
      <div ref={setSlot} className="cc-cover-slot" />
      <CoverSlot.Provider value={slot}>
        <main key={side} className={cx("cc-side-enter min-w-0 flex-1", !atTable && "pb-28")}>{children}</main>
      </CoverSlot.Provider>

      <CookDock
        side={side}
        section={section}
        profileId={profile?.id ?? null}
        navigate={navigate}
        autoHide={atTable}
      />
    </div>
  );
}

/**
 * The mark: a pot that is also a table, which is the whole app in one glyph.
 * The half of the name you are in lights up.
 */
function Wordmark({ compact, side }: { compact?: boolean; side: Side }) {
  return (
    <span className="flex items-center gap-2">
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M4.5 9.5h15l-1.2 8.2a2.5 2.5 0 0 1-2.5 2.1H8.2a2.5 2.5 0 0 1-2.5-2.1z"
          fill="none"
          stroke="var(--cc-ember)"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M3 9.5h18" stroke="var(--cc-ember)" strokeWidth="1.6" strokeLinecap="round" />
        <path
          d="M9 6.2c0-1.2 1.2-1.4 1.2-2.6M14.2 6.2c0-1.2 1.2-1.4 1.2-2.6"
          fill="none"
          stroke="var(--cc-live)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      <span className={compact ? "text-[14px] font-bold tracking-tight" : "text-[15px] font-bold tracking-tight"}>
        <span className={side === "cookbook" ? "text-[var(--cc-ember)]" : "text-[var(--cc-ink-muted)]"}>Cook</span>
        <span className={side === "connect" ? "text-[var(--cc-ember)]" : "text-[var(--cc-ink-muted)]"}>Connect</span>
      </span>
    </span>
  );
}
