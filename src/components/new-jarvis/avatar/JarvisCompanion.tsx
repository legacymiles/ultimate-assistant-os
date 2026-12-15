"use client";

// ---------------------------------------------------------------------------
// Alex beside the conversation (picked mockup 2, "Beside the chat",
// 2026-11-30: "keep Alex's big face on screen during a Chat conversation").
//
// Once a chat has started, his face used to shrink to a dot in the chat box.
// Now he keeps a card of his own next to the messages — a column on a laptop,
// a strip across the top on a phone — with the one voice button and his
// settings. It is a column of the layout, never over a message.
//
// The light running round it while he speaks is Magic UI's Border Beam.
// ---------------------------------------------------------------------------

import { useEffect } from "react";
import { BorderBeam } from "../../magicui/border-beam";
import { AvatarMore } from "../../voice/ChatVoiceAvatar";
import { useHubVoice } from "../../voice/VoiceProvider";
import { companionLine } from "@/lib/new-jarvis/avatar/companion";
import { JarvisAvatar, LipSyncLine, VoiceButton } from "./JarvisAvatar";
import { useLiveFace } from "./RealFace";

export function JarvisCompanion({ busy }: { busy?: boolean }) {
  const hub = useHubVoice();
  const lf = useLiveFace();
  const announceChat = hub?.announceChat;
  useEffect(() => announceChat?.(), [announceChat]);
  if (!hub) return null;

  const { voice } = hub;
  const speaking = voice.state === "speaking";
  const line = companionLine(voice.state, { busy: !!busy, handsFree: hub.handsFree, supported: voice.supported });
  // Real, but not up: why, and the one button that fixes it, in place of the state.
  const asleep = lf.state !== "live";

  return (
    <aside
      className="njc-card"
      data-state={voice.state}
      data-component="@magicui/border-beam"
      /* The one thing on this screen you would describe to a friend: his face
         beside the conversation, lit by his own voice while he answers. */
      data-standout="Jarvis's face beside the conversation, lit by his voice"
      aria-label="Jarvis"
    >
      <div className="njc-card__face">
        {/* Always the same element, so his video never restarts when he starts or stops. */}
        <button
          type="button"
          className="njc-card__tap"
          onClick={() => void hub.tap()}
          disabled={!voice.supported}
          aria-label={speaking ? "Stop him talking" : "Talk to Jarvis"}
        >
          <JarvisAvatar voice={voice} busy={busy} variant="panel" />
        </button>
      </div>
      {asleep && !speaking ? (
        <div className="njc-card__line njc-card__line--wake">
          <LipSyncLine />
        </div>
      ) : (
        <p className="njc-card__line" role="status" data-error={voice.error ? true : undefined}>
          {speaking && (
            <span className="njc-card__bars" aria-hidden>
              <i />
              <i />
              <i />
              <i />
            </span>
          )}
          <span>{voice.error || (voice.state === "hearing" && voice.heard) || line}</span>
        </p>
      )}
      <div className="njc-card__ctl">
        <span className="njc-card__left">
          <AvatarMore busy={busy} face={false} />
        </span>
        <VoiceButton state={voice.state} supported={voice.supported} onTap={() => void hub.tap()} label={false} />
      </div>
      {speaking && <BorderBeam size={150} duration={5} borderWidth={2} colorFrom="#fff3ea" colorTo="#47e8ff" />}
    </aside>
  );
}
