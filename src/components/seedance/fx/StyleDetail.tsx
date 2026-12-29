"use client";

// One style, opened: what it does and when in the song, what it needs, and the
// full written recipe. Every line is read from the recipe that renders it.

import { useEffect, useMemo, useRef, useState } from "react";
import { styleMedia, type MyStyle } from "@/lib/seedance/create/myStyles.client";
import { fitFor, previewPoster, previewVideo, type SongFeel } from "@/lib/seedance/create/styleWall";
import { cutImage } from "@/lib/seedance/create/styles";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import { specOf, techniquesOf, type Trigger } from "@/lib/seedance/vfx/recipe";
import { techniqueById } from "@/lib/seedance/vfx/techniques";
import { MixPreview } from "../create/MixPreview";

const WHEN: { id: Trigger; name: string }[] = [
  { id: "drop", name: "On the drop" }, { id: "hit", name: "On strong hits" }, { id: "high", name: "When it's loud" }, { id: "section", name: "A new section" }, { id: "low", name: "When it's quiet" }, { id: "any", name: "All the way through" },
];

export function StyleDetail({ p, mine, song, photos, picked, onUse, onClose }: { p: DirectorPreset; mine?: MyStyle; song: (SongFeel & { name: string }) | null; photos: string[]; picked: boolean; onUse: () => void; onClose: () => void }) {
  const s = p.vfxStyle!;
  const clip = mine ? styleMedia(mine, "preview") : previewVideo(p.id);
  const original = mine ? styleMedia(mine, "original") : null;
  const [view, setView] = useState<"made" | "original" | "rhythm">(clip || !original ? "made" : "original");
  const [dead, setDead] = useState(!clip);
  const close = useRef<HTMLButtonElement>(null);
  const plan = useMemo(() => {
    const left = new Set(s.recipe.steps.map((x) => x.technique));
    return WHEN.map((w) => ({ ...w, does: s.recipe.steps.filter((x) => left.has(x.technique) && x.when.includes(w.id) && left.delete(x.technique)).map((x) => techniqueById(x.technique)!).filter(Boolean) })).filter((w) => w.does.length);
  }, [s]);
  const techniques = techniquesOf(s.recipe);
  const limits = techniques.filter((t) => t.status === "partly" && t.limit);
  const fit = song ? fitFor(p, song) : null;

  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      was?.focus?.();
    };
  }, [onClose]);

  return (
    <div className="fxs-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="fxs-sheet" role="dialog" aria-modal="true" aria-labelledby="fxs-d-h">
        <button ref={close} type="button" className="fxs-ghost fxs-close" onClick={onClose}>← All styles</button>
        <div className="fxs-two">
          <div>
            <div className="fxs-seg" role="tablist" aria-label="What to watch">
              <button type="button" role="tab" aria-selected={view === "made"} onClick={() => setView("made")}>Made by this style</button>
              {original && <button type="button" role="tab" aria-selected={view === "original"} onClick={() => setView("original")}>My original video</button>}
              <button type="button" role="tab" aria-selected={view === "rhythm"} onClick={() => setView("rhythm")}>{song ? "Its cuts on my audio" : "Its cuts"}</button>
            </div>
            <div className="fxs-big">
              {view === "original" && original ? <video key="o" src={original} controls playsInline autoPlay muted loop />
                : view === "rhythm" ? <MixPreview preset={p} bpm={song?.bpm ?? 100} frames={photos.length ? photos : [mine ? cutImage(p.id) : previewPoster(p.id)]} onUse={onUse} useLabel={picked ? "Keep this style" : "Use this style"} />
                : dead ? <p className="fxs-wait">{mine ? "Its preview hasn't been made yet. Close this and press Make its preview." : "Its preview isn't here yet. The recipe below is what it does."}</p>
                : <video key="m" src={clip!} controls playsInline autoPlay muted loop onError={() => setDead(true)} />}
            </div>
            <ol className="fxs-plan">
              {s.recipe.clean >= 0.2 && <li><b>Before a drop</b><span>Left clean, so the drop is louder.</span></li>}
              {plan.map((w) => <li key={w.id}><b>{w.name}</b><span>{w.does.map((t) => t.what).join(" ")}</span></li>)}
              {s.recipe.joins.length > 0 && <li><b>Between shots</b><span>{s.recipe.joins.map((id) => techniqueById(id)?.name).filter(Boolean).join(", ")}, on about {Math.round(s.recipe.joinShare * 100)}% of the cuts.</span></li>}
            </ol>
          </div>
          <div>
            <h2 id="fxs-d-h">{p.name}</h2>
            <p className="fxs-tag">{p.tagline}</p>
            <dl className="fxs-facts">
              <div><dt>What you see</dt><dd>{s.sees}</dd></div>
              <div><dt>Known for</dt><dd>{s.signature.join(" · ")}</dd></div>
              <div><dt>How it&apos;s cut</dt><dd>{s.editing}</dd></div>
              <div><dt>Your best footage</dt><dd>{s.bestFootage}</dd></div>
              {p.genres.some((g) => g !== "any") && <div><dt>Music</dt><dd>{p.genres.join(", ")}</dd></div>}
              {fit && <div><dt>Your audio</dt><dd>{fit.score}% fit. {fit.why}</dd></div>}
              {s.reference && <div><dt>Seen in your video</dt><dd>{s.reference.seen.map((x) => x.replace(/[.;]$/, "")).join("; ")}</dd></div>}
              {!!s.reference?.notSeen.length && <div><dt>Not in your video</dt><dd>{s.reference.notSeen.map((x) => x.replace(/[.;]$/, "")).join("; ")}</dd></div>}
              {limits.length > 0 && <div><dt>Good to know</dt><dd>{limits.map((t) => `${t.name}: ${t.limit}`).join(" ")}</dd></div>}
            </dl>
            <button type="button" className="fxs-go" onClick={onUse}>{picked ? "Keep this style" : "Use this style"}</button>
          </div>
        </div>
        <details className="fxs-spec">
          <summary>The full recipe, all {specOf(s.recipe).length} lines</summary>
          <dl>{specOf(s.recipe).map((x) => <div key={x.label}><dt>{x.label}</dt><dd>{x.value}</dd></div>)}</dl>
        </details>
      </div>
    </div>
  );
}
