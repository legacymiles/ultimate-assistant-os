"use client";

// The work order taped to a machine's sheet: what the PC is doing with it now,
// and, whenever it is stuck, the one button that gets it moving again.

import { useEffect, useState } from "react";
import { startSignIn } from "@/lib/signin/client";
import type { ViewAsset, useAssets } from "@/lib/three-d-assets/useAssets";
import { buildLine } from "@/lib/three-d-assets/view";

export function BuildSlip({ asset, lib }: { asset: ViewAsset; lib: ReturnType<typeof useAssets> }) {
  const [said, setSaid] = useState("");
  const [opening, setOpening] = useState(false);
  const line = buildLine(asset, lib.pc);
  const action = line?.action;
  useEffect(() => setSaid(""), [asset.slug, action]);
  if (!line) return null;

  const busy = opening || lib.busy === `build:${asset.slug}`;
  const press = async () => {
    if (action !== "signin") return void lib.build(asset);
    setOpening(true);
    const r = await startSignIn("claude");
    setSaid(r.said);
    setOpening(false);
  };

  return (
    <section className="tda-slip" data-tone={line.tone} role={line.tone === "bad" ? "alert" : "status"} aria-label={`${asset.title}: build status`}>
      <span className="tda-tape" style={{ left: 28, top: -14, transform: "rotate(-3deg)" }} aria-hidden="true" />
      <div>
        <b>{line.title}</b>
        <p>{said || line.text}</p>
      </div>
      {action && (
        <button type="button" className="tda-btn" disabled={busy} onClick={() => void press()}>
          {busy ? "One moment…" : action === "signin" ? "Sign Claude in" : action === "retry" ? "Try again now" : asset.urls.glb ? "Make the film" : "Start the build"}
        </button>
      )}
    </section>
  );
}
