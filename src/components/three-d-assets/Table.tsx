"use client";

// The mat itself. Desktop: a 1400 × 1570 canvas where things are PLACED, not
// stacked. Phone: the same pieces as one stack, in reading order.

import dynamic from "next/dynamic";
import { forwardRef, useRef, useState } from "react";
import { JarvisChatPane } from "@/components/jarvis-chat/JarvisChatPane";
import { chiefIntent } from "@/lib/three-d-assets/engine";
import { partCount, type Asset } from "@/lib/three-d-assets/engine";
import type { ViewAsset, useAssets } from "@/lib/three-d-assets/useAssets";
import { overallLine, sizeLine, stamps, tiltFor, topParts } from "@/lib/three-d-assets/view";
import type { Menu } from "./ThreeDAssetsApp";

const GlbViewer = dynamic(() => import("./GlbViewer"), { ssr: false });

type Lib = ReturnType<typeof useAssets>;
type Go = (n: { view: "table" | "sheet"; asset?: string | null; hash?: string }) => void;

export const DETENTS = [0, 0.25, 0.5, 0.75, 1];

export function explodeWords(a: Asset | null, e: number): string {
  const n = a ? partCount(a) : 0;
  if (e === 0) return `assembled${a?.overall_mm ? ` · ${a.overall_mm[0].toLocaleString("en-US")} mm long` : ""}`;
  if (e === 1) return n ? `every part out · ${n} loose` : "every part out";
  return `on rails · ${Math.round(e * 100)}% apart${n ? ` · ${n} parts` : ""}`;
}

/** The steel ruler: five detents, keyboard arrows move between them. */
export function Ruler({ asset, explode, setExplode, className = "" }: { asset: Asset | null; explode: number; setExplode: (n: number) => void; className?: string }) {
  const step = (d: number) => {
    const i = DETENTS.indexOf(explode);
    setExplode(DETENTS[Math.min(DETENTS.length - 1, Math.max(0, (i < 0 ? 2 : i) + d))]);
  };
  return (
    <div
      className={`tda-ruler ${className}`}
      data-standout
      data-component="kokonut/detent-dial"
      role="radiogroup"
      aria-label={`Explode amount${asset ? ` for ${asset.title}` : ""}`}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); step(1); }
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); step(-1); }
      }}
    >
      <div className="ticks" aria-hidden="true" />
      <div className="nums" aria-hidden="true">{Array.from({ length: 11 }, (_, i) => <span key={i}>{i}</span>)}</div>
      <div className="readout">EXPLODE&nbsp; {Math.round(explode * 100)}% · <span className="mono">{explodeWords(asset, explode)}</span></div>
      <span className="engrave">No. 300 · TAKE-APART RULE</span>
      <span className="tda-thumb" aria-hidden="true" />
      <div className="tda-detents">
        {DETENTS.map((d) => (
          <button key={d} type="button" role="radio" aria-checked={explode === d} tabIndex={explode === d ? 0 : -1} style={{ left: `${d * 100}%` }} onClick={() => setExplode(d)}>
            {Math.round(d * 100)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Plate B: the model when it exists, else the picture coming apart, else a stand-in that says so. */
export function TakeApart({ asset, explode }: { asset: ViewAsset; explode: number }) {
  const whole = asset.urls.plain || asset.urls.concept;
  const apart = asset.urls.exploded;
  if (asset.urls.glb) {
    return <div className="tda-boom"><GlbViewer url={asset.urls.glb} explode={explode} title={asset.title} /></div>;
  }
  if (whole && apart) {
    return (
      <div className="tda-boom">
        <img className="whole" src={whole} alt={`${asset.title}, assembled`} />
        <img className="apart" src={apart} alt={`${asset.title}, taken apart`} />
        <span className="tda-boom-note">exploded view · 3D model next</span>
      </div>
    );
  }
  if (whole) {
    return (
      <div className="tda-boom">
        <img className="whole" src={whole} alt={`${asset.title}, assembled`} style={{ opacity: 1, transform: "none" }} />
        <span className="tda-boom-note">exploded view is drawing on your PC</span>
      </div>
    );
  }
  return (
    <div className="tda-boom" style={{ background: "transparent" }}>
      <svg className="tda-standin" viewBox="0 0 360 330" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} aria-hidden="true">
        <g className="pt" style={{ ["--kx" as string]: 0, ["--ky" as string]: -60 }}><rect className="ln" x="140" y="60" width="80" height="34" rx="6" /></g>
        <g className="pt" style={{ ["--kx" as string]: 0, ["--ky" as string]: -24 }}><rect className="ln" x="90" y="104" width="180" height="30" rx="8" /></g>
        <g className="pt"><rect className="ln" x="96" y="140" width="168" height="60" rx="10" /></g>
        <g className="pt" style={{ ["--kx" as string]: -50, ["--ky" as string]: 30 }}><rect className="ln" x="70" y="210" width="100" height="40" rx="20" /></g>
        <g className="pt" style={{ ["--kx" as string]: 50, ["--ky" as string]: 30 }}><rect className="ln" x="190" y="210" width="100" height="40" rx="20" /></g>
      </svg>
      <span className="tda-boom-note">stand-in · the real views are drawing on your PC</span>
    </div>
  );
}

const SLOTS = ["tda-c1", "tda-c2", "tda-c3"];
const PRINTS = ["tda-p1", "tda-p2", "tda-p3", "tda-p4"];

type Props = {
  assets: ViewAsset[];
  lead: ViewAsset | null;
  lib: Lib;
  go: Go;
  explode: number;
  setExplode: (n: number) => void;
  zoom: number;
  openMenu: (m: Menu) => void;
};

export const Table = forwardRef<HTMLDivElement, Props>(function Table({ assets, lead, lib, go, explode, setExplode, zoom, openMenu }, ref) {
  const waiting = assets.filter((a) => a.stage === "concept" && !a.passedAt);
  const others = assets.filter((a) => a.slug !== lead?.slug && a.stage !== "concept" && !a.passedAt);
  const shown = others.slice(0, others.length > 4 ? 3 : 4);
  const extra = others.length - shown.length;
  const tops = lead ? topParts(lead) : [];

  return (
    <main className="tda-stage" aria-label="The build table">
      <div ref={ref} className="tda-table" style={{ ["--zoom" as string]: zoom, ["--e" as string]: explode }}>
        <div className="tda-mat-edge" aria-hidden="true">
          {Array.from({ length: 15 }, (_, i) => <span key={i}>{i * 5}{i === 14 ? " cm" : ""}</span>)}
        </div>

        <h1 className="tda-headline tda-item"><span>TAKE IT</span><span>APART.</span></h1>

        <p className="tda-lede tda-item">
          <span className="tda-tape" style={{ left: 90, top: -14, transform: "rotate(-4deg)" }} />
          {lead ? (
            <>
              <b>{lead.stage === "done" ? "Newest off the bench:" : lead.stage === "concept" ? "Waiting on you:" : "On the bench now:"}</b> the {lead.title}.{" "}
              {partCount(lead) ? `${partCount(lead)} parts, every one measured.` : "Its parts list comes after the views."} Pull the ruler and it comes apart.
              <span className="mono">{stamps(lead).filter((s) => s.state === "done").length} of 6 stamps · {lead.source === "uploaded" ? "from your photo" : "drawn free"}</span>
            </>
          ) : (
            <>
              <b>An empty mat.</b> Drop a photo of anything you want modelled, or tell the chief what to invent. Three new machines at a time, free.
              <span className="mono">0 machines · nothing spent</span>
            </>
          )}
        </p>

        {/* THE LEAD SHEET */}
        <article className="tda-sheet tda-item" aria-label={lead ? `${lead.title}, sheet 1` : "An empty blueprint sheet"}>
          <span className="tda-pin" style={{ left: -6, top: -8 }} />
          <span className="tda-pin" style={{ right: -6, top: -6 }} />
          <span className="tda-tape" style={{ left: -30, bottom: 40, transform: "rotate(-58deg)" }} />
          <span className="tda-tape" style={{ right: -34, bottom: 56, transform: "rotate(62deg)" }} />
          <div className="tda-sheet-head">
            <div>
              <h2>{lead ? lead.title : "Your first machine goes here"}</h2>
              <span className="mono">{lead ? ["SHEET 1 / 6 · GENERAL ARRANGEMENT", lead.family ?? "your photo", lead.material].filter(Boolean).join(" · ") : "DROP A PHOTO · OR ASK THE CHIEF"}</span>
            </div>
            {lead && (
              <button type="button" className="tda-ghost" onClick={() => go({ view: "sheet", asset: lead.slug })}>Open the blueprint →</button>
            )}
          </div>
          <div className="tda-plates">
            <figure className="tda-plate-a">
              {lead?.urls.concept ? <img src={lead.urls.plain || lead.urls.concept} alt={`${lead.title}, as drawn`} /> : null}
              <figcaption className="tda-plate-tag">{lead ? `PLATE A — ${lead.urls.plain ? "PLAIN VIEW" : "CONCEPT"} · ${lead.source === "uploaded" ? "your photo" : "gflow, free"}` : "PLATE A — waiting"}</figcaption>
            </figure>
            <div className="tda-plate-b">
              {lead ? <TakeApart asset={lead} explode={explode} /> : <div className="tda-boom" style={{ background: "transparent" }} />}
              {tops.map((p, i) => (
                <div key={p.id} className={`tda-callout tda-co-${i + 1}`}>
                  <span className="hand">{p.name}{p.count && p.count > 1 ? ` ×${p.count}` : ""}</span>
                  <span className="mono">{sizeLine(p)}{p.moves && p.moves !== "fixed" ? ` · ${p.moves}` : ""}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="tda-title-block">
            <div>PARTS<b>{lead && partCount(lead) ? partCount(lead) : "—"}</b></div>
            <div>L × W × H<b>{lead ? overallLine(lead) : "—"}</b></div>
            <div>FILES<b>{lead ? [lead.files.glb && "GLB", lead.cadUrl && "CAD", lead.files.loop && "MP4"].filter(Boolean).join(" · ") || "views" : "—"}</b></div>
            <div>STAGE<b>{lead ? stamps(lead).find((s) => s.state === "now")?.label ?? "Done" : "—"}</b></div>
            <div>COST<b>free</b></div>
          </div>
        </article>

        <span className="tda-drag-note tda-item hand">pull the ruler ↓ it comes apart</span>
        <Ruler asset={lead} explode={explode} setExplode={setExplode} className="tda-item" />

        {/* CONCEPTS WAITING */}
        <div className="tda-concepts-head tda-item" id="concepts">
          <h2>{waiting.length ? `${waiting.length} concept${waiting.length === 1 ? "" : "s"} waiting` : "No concepts waiting"}</h2>
          {lib.batchAsked?.state === "failed" ? (
            <p role="alert"><b>The new concepts stopped.</b> {lib.batchAsked.note} <button type="button" className="tda-link" onClick={() => void lib.batch(lib.batchAsked?.theme)}>Try again</button></p>
          ) : lib.batchAsked ? (
            <p role="status"><b>Your PC is drawing three new concepts.</b> They land here one by one.</p>
          ) : (
            <p><b>Build it</b> starts it on your PC: five views, a parts list, the CAD build, the 3D model, then a looping film. <b>Pass</b> keeps the idea out of future batches.</p>
          )}
        </div>
        {waiting.slice(0, 3).map((a, i) => (
          <article key={a.slug} className={`tda-concept tda-item ${SLOTS[i]}`}>
            <span className="tda-tape" style={{ left: 50, top: -14, transform: `rotate(${tiltFor(a.slug)}deg)` }} />
            <figure>{a.urls.concept ? <img src={a.urls.concept} alt={`Concept: ${a.title}`} /> : <span className="tda-drawing">{a.build?.state === "failed" ? "It couldn't be drawn" : "Drawing on your PC…"}</span>}</figure>
            <h3>{a.title}</h3>
            <span className="mono">{a.material ?? a.family ?? "concept"}</span>
            <div className="tda-stamps">
              {a.urls.concept ? (
                <button type="button" className="tda-stamp build" disabled={lib.busy === `accept:${a.slug}`} onClick={() => void lib.accept(a)}>Build it</button>
              ) : a.build?.state === "failed" ? (
                <button type="button" className="tda-stamp build" title={a.build.note} disabled={lib.busy === `build:${a.slug}`} onClick={() => void lib.build(a)}>Try again</button>
              ) : null}
              <button type="button" className="tda-stamp pass" disabled={lib.busy === `pass:${a.slug}`} onClick={() => void lib.pass(a)}>Pass</button>
            </div>
          </article>
        ))}
        {waiting.length === 0 && (
          <div className="tda-empty-concepts tda-item">
            <p>Every concept is decided. Ask for three new ones, never the same idea twice.</p>
            <button type="button" className="tda-btn" disabled={lib.busy === "batch" || lib.batchAsked?.state === "queued"} onClick={() => void lib.batch()}>{lib.batchAsked?.state === "queued" ? "Drawing 3 on your PC…" : lib.busy === "batch" ? "Asking…" : "Draw 3 new concepts"}</button>
          </div>
        )}
        <DropPhoto lib={lib} />

        {/* THE CHIEF'S CLIPBOARD = the one Jarvis chat, 3D Assets lane */}
        <aside className="tda-clip tda-item" id="chief" aria-label="Ask the chief engineer">
          <div className="tda-clip-paper">
            <h2>Ask the chief</h2>
            <p>Describe a machine or attach a photo. It answers here and builds it on your PC.</p>
            <JarvisChatPane
              purpose="assets"
              queueFolder="app:3d-assets"
              accent="#ffd60a"
              brainWhenAlone
              className="tda-chat"
              onJob={async ({ text, files }) => {
                // A photo or a described machine starts its build here and now; a question goes on to the chat's own brain.
                const pics = files.filter((f) => f.type.startsWith("image/"));
                const failed = () => { throw new Error("That build didn't start. The table shows why; try again."); };
                if (pics.length) {
                  for (const pic of pics) if (!(await lib.upload(pic, text.slice(0, 80)))) failed();
                  return `${pics.length > 1 ? `${pics.length} photos are` : "Your photo is"} on the table and the build is in line on your PC: views, parts list, CAD, 3D model, then the film. Watch the stamps fill in.`;
                }
                const intent = chiefIntent(text);
                if (intent === "ask") return null;
                if (intent === "photo") throw new Error("Attach the photo first with Picture, then send. Its build starts at once.");
                if (!(intent === "batch" ? await lib.batch() : await lib.describe(text))) failed();
                return intent === "batch"
                  ? "Your PC is drawing three new concepts. They land by the concepts corner, each waiting for Build it."
                  : "Your PC is drawing it now. When the picture lands with the concepts, press Build it and I'll do the rest.";
              }}
            />
          </div>
        </aside>

        {/* OLDER BUILDS */}
        <span className="tda-coffee tda-item" aria-hidden="true" />
        {shown.map((a, i) => <Print key={a.slug} asset={a} cls={PRINTS[i]} go={go} openMenu={openMenu} />)}
        {extra > 0 && (
          <button type="button" className="tda-envelope tda-item" onClick={() => go({ view: "sheet", asset: others[3].slug })}>
            <b>+{extra}</b><span>more machines in Blueprints →</span>
          </button>
        )}

        {/* PIPELINE */}
        <section className="tda-pipeline tda-item" id="pipeline" aria-label={lead ? `${lead.title} build stamps` : "Build stamps"}>
          <svg className="pencil" viewBox="0 0 1340 150" preserveAspectRatio="none" aria-hidden="true">
            <path d="M240 76 C 360 60, 420 96, 520 78 S 700 60, 800 80 S 1000 96, 1100 74 S 1260 66, 1320 80" fill="none" stroke="#4a4a44" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <h2>SIX STAMPS<br />TO DONE<span className="mono">{lead ? lead.title : "your first machine"}, start to loop</span></h2>
          <ol className="tda-stages">
            {(lead ? stamps(lead) : []).map((s, i) => (
              <li key={s.id}>
                <button type="button" className="tda-stage-stamp" data-state={s.state} style={{ ["--r" as string]: `${[-6, 4, -3, 5, -4, 2][i]}deg` }} onClick={() => lead && go({ view: "sheet", asset: lead.slug })} aria-label={`${s.label}: ${s.state === "done" ? "done" : s.state === "now" ? "in progress" : "to do"}`}>
                  <b>{s.label}</b><span className="mono">{s.note}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>

        <p className="tda-phone-note tda-item">On a phone the table is laid out as one stack. Open it on a laptop to pan and zoom.</p>
      </div>
    </main>
  );
});

/** A pinned print of an older build. Click = put it on the big sheet; hold, right-click or ⋯ = the marking menu. */
function Print({ asset, cls, go, openMenu }: { asset: ViewAsset; cls: string; go: Go; openMenu: (m: Menu) => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const at = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  return (
    <div className={`tda-pol tda-item ${cls}`} style={{ ["--r" as string]: `${tiltFor(asset.slug)}deg` }}>
      <span className="tda-tape" style={{ left: 56, top: -14, transform: "rotate(-3deg)" }} />
      <button
        type="button"
        style={{ display: "block", width: "100%", textAlign: "left" }}
        aria-label={`${asset.title}. Click to put it on the big sheet; hold for more.`}
        onPointerDown={(e) => {
          held.current = false;
          const el = e.currentTarget;
          timer.current = setTimeout(() => { held.current = true; openMenu({ asset, ...at(el) }); }, 420);
        }}
        onPointerUp={() => timer.current && clearTimeout(timer.current)}
        onPointerLeave={() => timer.current && clearTimeout(timer.current)}
        onContextMenu={(e) => { e.preventDefault(); openMenu({ asset, x: e.clientX, y: e.clientY }); }}
        onClick={() => { if (!held.current) go({ view: "table", asset: asset.slug }); }}
      >
        <span className="tda-pol-img">{asset.urls.plain || asset.urls.concept ? <img src={asset.urls.plain || asset.urls.concept} alt="" /> : null}</span>
        <span className="tda-pol-name">{asset.title}</span>
        <span className="tda-pol-meta mono">{partCount(asset) ? `${partCount(asset)} parts` : asset.stage} · {overallLine(asset)}</span>
      </button>
      <button type="button" className="tda-pol-more" aria-label={`More for ${asset.title}`} onClick={(e) => openMenu({ asset, ...at(e.currentTarget) })}>⋯</button>
    </div>
  );
}

/** The owner's own photo: drop it (or pick it), name it, and it is on the table and on its way to the PC. */
function DropPhoto({ lib }: { lib: Lib }) {
  const [over, setOver] = useState(false);
  const [title, setTitle] = useState("");
  const [picking, setPicking] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  // The OS picker opens outside the page, so the card says so at once instead of looking dead.
  const pick = () => {
    setPicking(true);
    input.current?.click();
    window.addEventListener("focus", () => setTimeout(() => setPicking(false), 400), { once: true });
  };
  const take = (f?: File | null) => {
    setPicking(false);
    if (!f) return;
    void lib.upload(f, title).then((r) => r && setTitle(""));
  };
  return (
    <article
      className="tda-concept tda-drop tda-item"
      data-over={over}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}
    >
      <span className="tda-tape" style={{ left: 50, top: -14, transform: "rotate(-4deg)" }} />
      <figure role="button" tabIndex={0} aria-busy={picking || lib.busy === "upload"} onClick={pick} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } }}>
        {lib.busy === "upload" ? "Pinning it to the table…" : picking ? "Pick your photo in the window that opened…" : "Drop your photo here, or tap to pick one"}
      </figure>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} aria-label="Pick a photo to model" />
      <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What is it? (optional)" aria-label="What is it?" />
      <span className="mono">Your photo → views → parts → 3D</span>
    </article>
  );
}
