"use client";

// Remix — one song in (a YouTube link or a file), out in another genre, with
// the same voice (the real vocal, lifted out and laid over a new band) or a
// new one (the whole song re-sung). Made on the owner's own card, free.

import { useState } from "react";
import type { ToolProps } from "@/lib/music-creator/tools";
import type { Recipe } from "@/lib/music-local/change";
import { DEFAULT_GENRE, genreById, NEW_VOICES } from "@/lib/music-local/genres";
import { Deck, Fader, GenrePicker, PcBadge, PcOff, Producer, Room, Segmented, Stage, usePc, useAutoTitle, useMaker, useSession, Vu } from "./parts";

const KEY = "local-remix";

export function RemixPc(props: ToolProps) {
  const g0 = genreById(DEFAULT_GENRE)!;
  const { s, set } = useSession(props, KEY, { mode: "remix", genre: g0.id, genreCaption: g0.caption, genreBpm: g0.bpm, voice: "same", newVoice: "female", strength: 0.5, seconds: 30, start: 30 });
  const { pc, recheck } = usePc();
  const m = useMaker(set);
  const [more, setMore] = useState(false);
  const r = s.recipe;
  const src = r.source ? s.sources[r.source] : null;
  const g = genreById(r.genre) ?? g0;
  const edit = (patch: Partial<Recipe>) => set((cur) => ({ recipe: { ...cur.recipe, ...patch } }));
  const busy = !!m.job;
  const ready = !!src && !!pc?.up && !busy;

  const stageTitle = `${src?.title ?? "Your song"} (${g.label} remix)`;
  useAutoTitle(props, s.takes.length > 0, stageTitle);
  return (
    <Room label="Remix">
      <div className="gr-top">
        <span className="gr-k">Jarvis Audio Studio · Remix</span>
        <PcBadge pc={pc} working={busy} />
      </div>
      <h1 className="gr-h1">
        Play it back in <em>any genre.</em>
      </h1>
      <p className="gr-sub">Drop a song or paste a YouTube link, pick the genre, keep the singer or cast a new one. Then tell the Producer what to change.</p>
      <PcOff pc={pc} recheck={recheck} job={`Remix ${src?.title ?? "a song"} as ${g.label}, ${r.voice === "same" ? "same voice" : "new voice"}.`} />

      <div className="gr-desk">
        <Deck
          title="THE ORIGINAL"
          pc={pc}
          source={src}
          onSource={(x) =>
            set((cur) => ({ sources: x ? { ...cur.sources, [x.id]: x } : cur.sources, recipe: { ...cur.recipe, source: x?.id, start: x ? Math.max(0, Math.min(30, Math.round(x.seconds / 4))) : cur.recipe.start } }))
          }
          role={src ? (r.voice === "same" ? "Keeps its real voice" : "Re-sung by a new voice") : undefined}
        />

        <div className="gr-mixer" data-standout="genre-mixer">
          <Vu live={busy} />
          <span className="gr-k">Genre</span>
          <GenrePicker value={g.id} onChange={(x) => edit({ genre: x.id, genreCaption: x.caption, genreBpm: x.bpm })} />
          <span className="gr-k">Voice</span>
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
          <Fader
            label="How far from the original"
            left="Faithful"
            right="Reimagined"
            value={Math.round((1 - (r.strength ?? 0.5)) * 100)}
            onChange={(v) => edit({ strength: Math.round((1 - v / 100) * 100) / 100 })}
            show={(v) => `${v}%`}
          />
          <button type="button" className="gr-press" disabled={!ready} onClick={() => void m.make({ ...r, seed: Math.floor(Math.random() * 2 ** 31) }, "Pressed it")}>
            {busy ? "Recording…" : "PRESS IT"}
          </button>
          <p className="gr-hint">{!src ? "Add a song first." : !pc?.up ? "Waiting for your PC studio." : `${r.seconds}s of ${g.label} from ${r.start}s in.`}</p>
          <button type="button" className="gr-more" onClick={() => setMore((x) => !x)} aria-expanded={more}>
            {more ? "Fewer options" : "More: length, where to start, extra direction"}
          </button>
          {more && (
            <>
              <Fader label="Length" left="15s" right="2 min" min={15} max={120} step={5} value={r.seconds ?? 30} onChange={(v) => edit({ seconds: v })} show={(v) => `${v}s`} />
              <Fader
                label="Start from"
                left="0:00"
                right={src ? `${Math.floor(src.seconds / 60)}:${String(Math.round(src.seconds % 60)).padStart(2, "0")}` : "end"}
                min={0}
                max={Math.max(0, Math.floor((src?.seconds ?? 120) - 10))}
                value={r.start ?? 0}
                onChange={(v) => edit({ start: v })}
                show={(v) => `${v}s`}
              />
              <textarea rows={2} value={r.caption ?? ""} onChange={(e) => edit({ caption: e.target.value })} placeholder="Extra direction — e.g. live horns, rainy-night mood" aria-label="Extra direction" />
            </>
          )}
        </div>

        <div className="gr-deck" style={{ background: `linear-gradient(160deg, hsl(${g.hue} 70% 90%), hsl(${g.hue} 55% 76%))` }}>
          <h3>THE REMIX</h3>
          <div className={`gr-platter ${busy ? "is-on" : ""} ${s.takes.length ? "" : "is-empty"}`} aria-hidden>
            <div className="gr-label" style={{ background: `hsl(${g.hue} 80% 50%)` }} />
          </div>
          <div className="gr-song">
            {src ? src.title : "Your song"} — {g.label} remix
          </div>
          <div className="gr-by">{g.vibe}</div>
          <div className="gr-meta">
            <span className="gr-chip">≈{g.bpm} BPM</span>
            <span className="gr-chip">{r.voice === "same" ? "same voice" : NEW_VOICES.find((v) => v.id === r.newVoice)?.label ?? "new voice"}</span>
            <span className="gr-chip">{s.takes.length} take{s.takes.length === 1 ? "" : "s"}</span>
          </div>
        </div>
      </div>

      <Stage s={s} set={set} job={m.job} err={m.err} started={m.started} retry={m.retry} clear={m.clear} title={stageTitle} />
      <Producer s={s} set={set} onMake={(x, _p, say) => void m.make(x, say)} busy={busy} canMake={!!src && !!pc?.up} extraChips={["Make it amapiano", "New voice: rapper"]} />
    </Room>
  );
}
