"use client";

// ---------------------------------------------------------------------------
// How he sounds — chosen on the "Your own face" ready screen, before Start.
//
// Every face used to speak as "Puck", a man's voice, because the page never
// sent a voice at all. Now eight of Google's voices sit here as tiles, four
// that sound female and four male, with the other 22 one press away. Each has
// its own ▶ that plays a few seconds of it, so a voice is heard before a
// billed session is opened on it. The photo's pick glows; tapping any tile
// makes it the owner's pick, which a re-check of the same photo never undoes.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, Pause, Play } from "lucide-react";

import { GlowingEffect } from "@/components/ui/glowing-effect";
import {
  DEFAULT_VOICE,
  voiceLine,
  voicesBySound,
  type Presents,
  type Voice,
  type VoiceChoice,
} from "@/lib/realtime-agent/voices";

const SAMPLE_URL = "/api/realtime-agent/voice/sample";

export function VoicePicker({
  choice,
  onPick,
}: {
  choice: VoiceChoice | null;
  onPick: (voice: string) => void;
}) {
  const [all, setAll] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  const current = choice?.voice ?? DEFAULT_VOICE;

  useEffect(
    () => () => {
      audio.current?.pause();
      audio.current = null;
    },
    [],
  );

  const play = useCallback(
    async (name: string) => {
      if (playing === name) {
        audio.current?.pause();
        setPlaying(null);
        return;
      }
      audio.current?.pause();
      setSampleError(null);
      setLoading(name);
      try {
        // Asked first so a refusal can be said in words; the browser keeps the
        // answer for a month, so a second play of the same voice is free.
        const res = await fetch(`${SAMPLE_URL}?v=${encodeURIComponent(name)}`);
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          setSampleError(body.error || "That sample couldn't be played just now.");
          return;
        }
        const url = URL.createObjectURL(await res.blob());
        const el = new Audio(url);
        audio.current = el;
        el.onended = () => {
          setPlaying((p) => (p === name ? null : p));
          URL.revokeObjectURL(url);
        };
        await el.play();
        setPlaying(name);
      } catch {
        setSampleError("That sample couldn't be played just now.");
      } finally {
        setLoading(null);
      }
    },
    [playing],
  );

  const tile = (v: Voice) => {
    const on = v.name === current;
    return (
      <div key={v.name} className="rta-voice" data-on={on}>
        {/* The edge lights as the pointer nears a tile, and stays lit on the
            voice he'll use — the chosen one is also ringed in CSS, so it reads
            without a pointer (touch, keyboard, reduced motion). */}
        <span className="rta-voice-glow" data-component="@aceternity/glowing-effect" aria-hidden>
          <GlowingEffect spread={36} glow={on} disabled={false} proximity={64} inactiveZone={0.01} borderWidth={2} />
        </span>
        <button
          className="rta-voice-pick"
          aria-pressed={on}
          onClick={() => onPick(v.name)}
          aria-label={`Use ${v.name}, ${v.sound}, ${v.feel.toLowerCase()}`}
        >
          <span className="rta-voice-name">{v.name}</span>
          <span className="rta-voice-feel">{v.feel}</span>
        </button>
        <button
          className="rta-voice-play"
          onClick={() => void play(v.name)}
          aria-label={playing === v.name ? `Stop the ${v.name} sample` : `Hear ${v.name}`}
        >
          {loading === v.name ? (
            <Loader2 size={18} className="rta-spin" aria-hidden />
          ) : playing === v.name ? (
            <Pause size={18} aria-hidden />
          ) : (
            <Play size={18} aria-hidden />
          )}
        </button>
      </div>
    );
  };

  const presents: Presents | null = choice?.presents ?? null;

  return (
    <section className="rta-voices" aria-labelledby="rta-voices-title">
      <div className="rta-voices-head">
        <h3 id="rta-voices-title" className="rta-voices-title">
          Voice
        </h3>
        <span className="rta-voices-line" data-auto={Boolean(choice?.auto)} role="status">
          {voiceLine({ voice: current, auto: Boolean(choice?.auto), presents })}
        </span>
      </div>

      <p className="rta-voices-group">Female</p>
      <div className="rta-voice-grid">{voicesBySound("female", all).map(tile)}</div>
      <p className="rta-voices-group">Male</p>
      <div className="rta-voice-grid">{voicesBySound("male", all).map(tile)}</div>

      <button className="rta-btn" data-size="sm" onClick={() => setAll((v) => !v)} aria-expanded={all}>
        <ChevronDown size={16} aria-hidden style={{ transform: all ? "rotate(180deg)" : undefined }} />
        {all ? "Fewer voices" : "More voices (30 in all)"}
      </button>

      {sampleError && (
        <p className="rta-voices-error" role="alert">
          {sampleError}
        </p>
      )}
      <p className="rta-voices-tip">
        While you talk, say &ldquo;talk in a southern accent&rdquo; — or British, Australian, slower, softer — and he
        switches. The voice itself is set here, before Start.
      </p>
    </section>
  );
}
