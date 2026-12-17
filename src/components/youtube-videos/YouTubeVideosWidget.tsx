"use client";

// ---------------------------------------------------------------------------
// YouTube videos on the Jarvis Dashboard. Compact: a paste box and the four
// newest saves. Tap the card (anywhere that isn't the box) for the full app in
// the widget sheet: hero, Saved, For you.
// The same app has its own page too, at /apps/youtube-videos. The widget is
// the only door offered: neither has an App plugins card (owner, Nov 2026).
//
// The box used to save the moment a link was pasted. It is now the shared
// <LinkDrop>, like Cook Connect's and Viral Studio's (owner, 2026-12-16): the
// link is read first and a popup shows the title and thumbnail before it is
// kept. Three boxes that look identical have to behave identically — the
// odd one out would be the one that loses something.
// ---------------------------------------------------------------------------

import { Icon } from "../icons";
import { MiniBtn, Widget, WidgetSheet } from "../new-jarvis/Widgets";
import { LinkDrop } from "../new-jarvis/LinkDrop";
import "./ytv.css";
import { YouTubeVideosApp } from "./YouTubeVideosApp";
import { PLATFORM_LABEL, instantThumb } from "@/lib/youtube-videos/links";
import { useLibrary } from "@/lib/youtube-videos/useLibrary";

export function YouTubeVideosWidget({ onExpand, showDrop = true }: { onExpand: () => void; showDrop?: boolean }) {
  const lib = useLibrary();
  const latest = lib.videos.slice(0, 4);
  return (
    <Widget
      title="YouTube videos"
      icon="Play"
      count={lib.videos.filter((v) => !v.watchedAt).length}
      onExpand={onExpand}
      actions={
        <MiniBtn label="Open in its own tab" onClick={() => window.open("/apps/youtube-videos", "_blank", "noopener")}>
          <Icon.Launch width={12} height={12} aria-hidden />
        </MiniBtn>
      }
      status={(lib.videos.length ? `${lib.videos.length} saved · tap for the full list and picks for you` : "Paste a YouTube or social video link to save it for later")}
    >
      <div className="ytv-mini">
        {/* Hidden while this app is starred: the box is on its poster at the
            top of Home instead, so it is never on the page twice. */}
        {showDrop && <LinkDrop dest="youtube-videos" />}
        {latest.length > 0 ? (
          <ul className="ytv-mini-strip">
            {latest.map((v) => (
              <li key={v.id} title={v.title ?? v.url}>
                {v.thumb || instantThumb(v) ? (
                  <img src={v.thumb ?? instantThumb(v)} alt={v.title ?? ""} loading="lazy" />
                ) : (
                  <span className="ytv-thumb-blank" style={{ ["--c" as string]: "#ff4b3e" }}>
                    <span>{PLATFORM_LABEL[v.platform]}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-4 text-center text-[11.5px] text-ink-faint">Nothing saved yet.</p>
        )}
      </div>
    </Widget>
  );
}

export function YouTubeVideosExpanded({ onClose }: { onClose: () => void }) {
  return (
    <WidgetSheet
      title="YouTube videos"
      kicker="Saved links · picks for you"
      onClose={onClose}
      actions={
        <a href="/apps/youtube-videos" target="_blank" rel="noopener" className="deck-btn">
          <Icon.Launch width={12} height={12} aria-hidden /> Own tab
        </a>
      }
    >
      <YouTubeVideosApp embedded />
    </WidgetSheet>
  );
}
