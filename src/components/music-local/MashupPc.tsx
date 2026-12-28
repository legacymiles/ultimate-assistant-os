"use client";

// Mashup — two songs in (YouTube links or files), one record out: the vocal
// of one laid over the beat of the other, tempo- and key-matched, with a
// crossfader for who wins. Optionally re-produced as one record in a genre.
// Made on the owner's own card, free.

import { useState } from "react";
import type { ToolProps } from "@/lib/music-creator/tools";
import type { Recipe } from "@/lib/music-local/change";
import { DEFAULT_GENRE, genreById, NEW_VOICES } from "@/lib/music-local/genres";
import { Deck, Fader, GenrePicker, PcBadge, PcOff, Producer, Room, Segmented, Stage, usePc, useAutoTitle, useMaker, useSession, Vu } from "./parts";

const KEY = "local-mashup";

export function MashupPc(props: ToolProps) {
  const g0 = genreById(DEFAULT_GENRE)!;
  const { s, set } = useSession(props, KEY, {
    mode: "mashup",
    vocalFrom: "a",
    dominance: 50,
    seconds: 45,
    vocalStart: 30,
    beatStart: 0,
    keyMatch: true,
    beatPart: "backing",
    produce: false,
    voice: "same",
    newVoice: "female",
    genre: g0.id,
    genreCaption: g0.caption,
    genreBpm: g0.bpm,
    strength: 0.6,
  });
  const { pc, recheck } = usePc();
  const m = useMaker(set);
  const [more, setMore] = useState(false);
  const r = s.recipe;
  const A = r.a ? s.sources[r.a] : null;
  const B = r.b ? s.sources[r.b] : null;
  const g = genreById(r.genre) ?? g0;
  const edit = (patch: Partial<Recipe>) => set((cur) => ({ recipe: { ...cur.recipe, ...patch } }));
  const busy = !!m.job;
  const ready = !!A && !!B && !!pc?.up && !busy;
  const vocal = r.vocalFrom === "b" ? B : A;
  const beat = r.vocalFrom === "b" ? A : B;
  const put = (side: "a" | "b") => (x: Parameters<React.ComponentProps<typeof Deck>["onSource"]>[0]) =>
    set((cur) => ({ sources: x ? { ...cur.sources, [x.id]: x } : cur.sources, recipe: { ...cur.recipe, [side]: x?.id } }));

  const stageTitle = vocal && beat ? `${vocal.title} × ${beat.title}` : "Your mashup";
  useAutoTitle(props, s.takes.length > 0, stageTitle);
  return (
    <Room label="Mashup">
      <div className="gr-top">
        <span className="gr-k">Jarvis Audio Studio · Mashup</span>
        <PcBadge pc={pc} working={busy} />
      </div>
      <h1 className="gr-h1">
        Two records. <em>One night.</em>
      </h1>
      <p className="gr-sub">Load two songs — YouTube links or your own files. One gives the voice, the other gives the beat. I match their tempo and key, you ride the crossfader.</p>
      <PcOff pc={pc} recheck={recheck} job={`Mashup: ${vocal?.title ?? "song A"}'s vocal over ${beat?.title ?? "song B"}'s beat.`} />

      <div className="gr-desk">
        <Deck title="DECK A" pc={pc} source={A} onSource={put("a")} role={A ? (r.vocalFrom === "b" ? "Gives the beat" : "Gives the voice") : undefined} roleBeat={r.vocalFrom === "b"} />

        <div className="gr-mixer" data-standout="crossfader-mixer">
          <Vu live={busy} />
          <span className="gr-k">Who sings</span>
          <Segmented
            label="Who sings"
            value={r.vocalFrom ?? "a"}
            onChange={(v) => edit({ vocalFrom: v })}
            options={[
              { id: "a", label: "A sings" },
              { id: "b", label: "B sings" },
            ]}
          />
          <Fader
            label="Crossfader"
            left={`${vocal?.title?.slice(0, 14) ?? "Voice"} louder`}
            right={`${beat?.title?.slice(0, 14) ?? "Beat"} louder`}
            value={r.dominance ?? 50}
            onChange={(v) => edit({ dominance: v })}
          />
          {vocal && beat && (
            <p className="gr-hint gr-mono">
              {Math.round(vocal.bpm)} → {Math.round(beat.bpm)} BPM · {vocal.key} → {r.keyMatch === false ? vocal.key : beat.key}
            </p>
          )}
          <span className="gr-k">Finish</span>
          <Segmented
            label="Finish"
            value={r.produce ? "produce" : "layer"}
            onChange={(v) => edit({ produce: v === "produce" })}
            options={[
              { id: "layer", label: "Real stems" },
              { id: "produce", label: "Re-produce" },
            ]}
          />
          {r.produce && (
            <>
              <GenrePicker value={g.id} onChange={(x) => edit({ genre: x.id, genreCaption: x.caption, genreBpm: x.bpm })} />
              <Segmented
                label="Voice"
                value={r.voice ?? "same"}
                onChange={(v) => edit({ voice: v })}
                options={[
                  { id: "same", label: "Same voice" },
                  { id: "new", label: "New voice" },
                ]}
              />
              {r.voice === "new" && (
                <select className="gr-select" value={r.newVoice} onChange={(e) => edit({ newVoice: e.target.value })} aria-label="New voice">
                  {NEW_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
          <button type="button" className="gr-press" disabled={!ready} onClick={() => void m.make({ ...r, seed: Math.floor(Math.random() * 2 ** 31) }, "Pressed it")}>
            {busy ? "Recording…" : "PRESS IT"}
          </button>
          <p className="gr-hint">{!A || !B ? "Load a song on both decks." : !pc?.up ? "Waiting for your PC studio." : r.produce ? `Layered, then re-recorded as ${g.label}.` : "The real vocal over the real beat."}</p>
          <button type="button" className="gr-more" onClick={() => setMore((x) => !x)} aria-expanded={more}>
            {more ? "Fewer options" : "More: start points, length, key match, full beat"}
          </button>
          {more && (
            <>
              <Fader label="Length" left="20s" right="2 min" min={20} max={120} step={5} value={r.seconds ?? 45} onChange={(v) => edit({ seconds: v })} show={(v) => `${v}s`} />
              <Fader label="Vocal starts at" left="0:00" right="later" min={0} max={Math.max(0, Math.floor((vocal?.seconds ?? 180) - 10))} value={r.vocalStart ?? 0} onChange={(v) => edit({ vocalStart: v })} show={(v) => `${v}s`} />
              <Fader label="Beat starts at" left="0:00" right="later" min={0} max={Math.max(0, Math.floor((beat?.seconds ?? 180) - 10))} value={r.beatStart ?? 0} onChange={(v) => edit({ beatStart: v })} show={(v) => `${v}s`} />
              <Segmented
                label="Key"
                value={r.keyMatch === false ? "off" : "on"}
                onChange={(v) => edit({ keyMatch: v === "on" })}
                options={[
                  { id: "on", label: "Match key" },
                  { id: "off", label: "Leave key" },
                ]}
              />
              <Segmented
                label="Beat"
                value={r.beatPart ?? "backing"}
                onChange={(v) => edit({ beatPart: v })}
                options={[
                  { id: "backing", label: "Beat only" },
                  { id: "full", label: "Full record" },
                ]}
              />
            </>
          )}
        </div>

        <Deck title="DECK B" pc={pc} source={B} onSource={put("b")} role={B ? (r.vocalFrom === "b" ? "Gives the voice" : "Gives the beat") : undefined} roleBeat={r.vocalFrom !== "b"} />
      </div>

      <Stage s={s} set={set} job={m.job} err={m.err} started={m.started} retry={m.retry} clear={m.clear} title={stageTitle} />
      <Producer s={s} set={set} onMake={(x, _p, say) => void m.make(x, say)} busy={busy} canMake={!!A && !!B && !!pc?.up} extraChips={["More of the beat", "Re-produce it as house"]} />
    </Room>
  );
}
