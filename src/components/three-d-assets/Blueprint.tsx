"use client";

// One machine's full blueprint: the five views as a drawing sheet (one big
// exploded plate and the four orthographic plates beside it), the parts list
// with real sizes, and "use it in a site" — the embed, the GLB, and where it is
// already used.

import { useEffect, useState } from "react";
import { downloadUrl, embedSnippet, glbDownloadUrl, glbName, partCount, STAGE_LABEL } from "@/lib/three-d-assets/engine";
import type { ViewAsset, useAssets } from "@/lib/three-d-assets/useAssets";
import { overallLine, sizeLine, stamps } from "@/lib/three-d-assets/view";
import { reportCaught } from "@/lib/site-errors/client";
import { BuildSlip } from "./BuildSlip";
import { Ruler, TakeApart } from "./Table";

type Lib = ReturnType<typeof useAssets>;
type Go = (n: { view: "table" | "sheet"; asset?: string | null; hash?: string }) => void;

const PLATES: { kind: string; label: string }[] = [
  { kind: "plain", label: "Plain · hero" },
  { kind: "left", label: "Side" },
  { kind: "front", label: "Front" },
  { kind: "top", label: "Top" },
];

export function Blueprint({ asset, assets, lib, go, explode, setExplode }: { asset: ViewAsset; assets: ViewAsset[]; lib: Lib; go: Go; explode: number; setExplode: (n: number) => void }) {
  const [where, setWhere] = useState("");
  const [copied, setCopied] = useState("");
  const parts = asset.parts ? Object.entries(asset.parts) : [];
  // The library's own link is private and expires within the hour, so the embed loads the downloaded file.
  const snippet = asset.urls.glb ? embedSnippet(asset, glbName(asset)) : "";
  // A film that plays by itself is motion the person may have asked not to see; the controls still play it.
  const [still, setStill] = useState(false);
  useEffect(() => setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);
  const now = stamps(asset).find((s) => s.state === "now");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(`Copied. Download the GLB too and keep ${glbName(asset)} in the same folder as your page.`);
    } catch (e) {
      reportCaught(e, "3d-assets/copy-embed");
      setCopied("The browser blocked copying. Select the code and copy it by hand.");
    }
  };

  return (
    <main className="tda-bp" aria-label={`${asset.title} blueprint`} style={{ ["--e" as string]: explode }}>
      <article className="tda-bp-sheet">
        <div className="tda-bp-head">
          <div>
            <h1>{asset.title}</h1>
            <span className="mono">
              {[asset.family, asset.material, asset.source === "uploaded" ? "from your photo" : "drawn free with gflow"].filter(Boolean).join(" · ")} ·{" "}
              {now ? `next: ${now.label}` : STAGE_LABEL[asset.stage]}
            </span>
          </div>
          <div className="tda-bp-pick">
            <label htmlFor="tda-sheet-pick">Sheet</label>
            <select id="tda-sheet-pick" value={asset.slug} onChange={(e) => go({ view: "sheet", asset: e.target.value })} data-component="select">
              {assets.map((a) => <option key={a.slug} value={a.slug}>{a.title}{a.stage === "concept" ? " (concept)" : ""}</option>)}
            </select>
          </div>
        </div>

        <BuildSlip asset={asset} lib={lib} />

        <div className="tda-bp-views">
          <figure className="tda-bp-view big" style={{ ["--e" as string]: explode }}>
            <TakeApart asset={asset} explode={explode} />
            <figcaption>{asset.urls.glb ? "3D model · drag to spin" : asset.urls.exploded ? "Exploded · pull the ruler" : "Assembled"}</figcaption>
          </figure>
          {PLATES.map((p) => (
            <figure key={p.kind} className="tda-bp-view">
              {asset.urls[p.kind] ? <img src={asset.urls[p.kind]} alt={`${asset.title}, ${p.label}`} /> : <span className="pending">{p.label} view is drawing on your PC</span>}
              <figcaption>{p.label}</figcaption>
            </figure>
          ))}
        </div>
        <div className="tda-bp-rule">
          <Ruler asset={asset} explode={explode} setExplode={setExplode} className="" />
        </div>

        {asset.urls.loop && (
          <figure className="tda-film" id="film" aria-label={`${asset.title}, looping film`}>
            <video key={asset.slug} src={asset.urls.loop} poster={asset.urls.concept} autoPlay={!still} loop muted playsInline controls />
            <figcaption>
              <span>The film · loops without a cut · 1280 × 720</span>
              <a className="tda-btn ghost" href={downloadUrl(asset.urls.loop, `${asset.slug}-loop.mp4`)} download={`${asset.slug}-loop.mp4`}>Download the film</a>
            </figcaption>
          </figure>
        )}

        <div className="tda-bp-lower">
          <section aria-label="Parts list">
            <h2>Parts list · {partCount(asset) || "to come"}</h2>
            <p className="mono" style={{ margin: "0 0 10px" }}>Overall {overallLine(asset)} mm</p>
            {parts.length ? (
              <table className="tda-parts">
                <thead><tr><th>Part</th><th>Size</th><th>On</th><th>Moves</th><th>Material</th></tr></thead>
                <tbody>
                  {parts.map(([id, p]) => (
                    <tr key={id}>
                      <td>{p.colour && <span className="tda-swatch" style={{ background: p.colour }} />}{p.name}{p.count && p.count > 1 ? ` ×${p.count}` : ""}</td>
                      <td>{sizeLine(p)}</td>
                      <td>{p.attached_to ?? "—"}</td>
                      <td>{p.moves ?? "fixed"}</td>
                      <td>{p.material ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>The parts list is written after the five views, from the pictures, with a size in millimetres for every part. It lands here by itself.</p>
            )}
            {asset.cadUrl && <p style={{ marginTop: 12 }}><a className="tda-btn ghost" href={asset.cadUrl} target="_blank" rel="noopener">Open the CAD build →</a></p>}
          </section>

          <section className="tda-use" id="use" aria-label="Use it in a site">
            <h2>Use it in a site</h2>
            {snippet ? (
              <>
                <textarea readOnly value={snippet} aria-label="Embed code" onFocus={(e) => e.currentTarget.select()} />
                <div className="tda-use-row">
                  <button type="button" className="tda-btn" onClick={() => void copy()}>Copy the embed</button>
                  <a className="tda-btn ghost" href={asset.urls.glb && glbDownloadUrl(asset, asset.urls.glb)} download={glbName(asset)}>Download GLB</a>
                </div>
                {copied && <p role="status" className="mono">{copied}</p>}
              </>
            ) : (
              <p>The embed and the GLB appear once the 3D model is built. Until then, the pictures are yours to use: open any plate above.</p>
            )}
            <form
              className="tda-use-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (where.trim()) void lib.usedIn(asset, where.trim()).then((r) => r && setWhere(""));
              }}
            >
              <input value={where} onChange={(e) => setWhere(e.target.value)} placeholder="Used in… (a site or game)" aria-label="A site or game that uses it" />
              <button type="submit" className="tda-btn ghost" disabled={!where.trim()}>Add</button>
            </form>
            {asset.usedIn.length > 0 && <ul className="tda-chips">{asset.usedIn.map((u) => <li key={u}>{u}</li>)}</ul>}
            <p className="mono" style={{ marginTop: 12 }}>Made with: {(asset.madeWith ?? ["gflow (free)"]).join(", ")} · cost $0</p>
          </section>
        </div>
        <p style={{ position: "relative", marginTop: 20 }}>
          <button type="button" className="tda-btn ghost" onClick={() => go({ view: "table", asset: asset.slug })}>← Back to the table</button>
        </p>
      </article>
    </main>
  );
}
