"use client";

// Generation history: every picture, with the exact prompt, style, version,
// model and settings it was made with — which is what makes "run it again"
// honest. A run that failed is kept too, with its reason, rather than quietly
// vanishing.

import { useMemo } from "react";
import { imageUrl } from "@/lib/image-studio/styleprint/images";
import { Lens } from "@/components/magicui/lens";
import type { Generation } from "@/lib/image-studio/styleprint/types";
import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Screen } from "./StyleprintApp";
import { Count, Empty, FeatureRail, Lit } from "./parts";
import { Icon } from "./icons";

function dayOf(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const same = d.toDateString() === today.toDateString();
  const yesterday = new Date(today.getTime() - 86_400_000).toDateString() === d.toDateString();
  return same ? "Today" : yesterday ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
}

/** The newest run is the page's lit thing — it is the one you came back for. */
function Wrap({ lit, children }: { lit: boolean; children: React.ReactNode }) {
  return lit ? <Lit label="latest-run">{children}</Lit> : <>{children}</>;
}

export function HistoryView({ api, go }: { api: StyleprintApi; go: (s: Screen) => void }) {
  const runs = api.history;

  const days = useMemo(() => {
    const out = new Map<string, Generation[]>();
    for (const g of runs ?? []) {
      const key = dayOf(g.createdAt);
      out.set(key, [...(out.get(key) ?? []), g]);
    }
    return [...out.entries()];
  }, [runs]);

  const again = async (g: Generation) => {
    const out = await api.generate({ styleprintId: g.styleprintId, prompt: g.prompt, settings: g.settings });
    if (out) void api.loadHistory();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Generation history</p>
          <h1 className="h1">Everything you have made</h1>
          <p className="lede">Each run keeps its prompt, its style and the version of that style, the model and the settings — so running it again really does run the same thing.</p>
        </div>
      </div>

      <FeatureRail
        page="history"
        features={[
          { icon: "history", label: "Run it again", line: "Same prompt, same style version, same settings" },
          { icon: "eye", label: "Open the style", line: "See what a run was made with" },
          { icon: "spark", label: "Generate", line: "Start a new one", onClick: () => go({ at: "explore" }) },
        ]}
      />

      {!runs ? (
        <div className="shimmer" style={{ height: 220 }} />
      ) : !runs.length ? (
        <Empty
          title="Nothing generated yet"
          line="Open a style and press Generate. Every picture lands here with the prompt and settings beside it, so you can run the same thing again or change one thing about it."
          action="Go to Explore"
          onAction={() => go({ at: "explore" })}
          icon="history"
        />
      ) : (
        days.map(([day, list], di) => (
          <section className="section" key={day}>
            <div className="section-head">
              <h2 className="h3">{day}</h2>
              <p className="muted">
                <Count value={list.length} one="run" />
              </p>
            </div>
            {list.map((g, i) => (
              <Wrap key={g.id} lit={di === 0 && i === 0}>
              <article className="run">
                <div className="run-shots">
                  {g.images.length ? (
                    g.images.map((p) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <Lens key={p.src} zoomFactor={2.1} lensSize={170} ariaLabel={`Look closely at ${g.prompt}`}>
                        <div className="lensed" data-component="@magicui/lens">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={imageUrl(p.src, { generation: g.id }, true)} alt={g.prompt} style={{ background: p.tint }} loading="lazy" />
                        </div>
                      </Lens>
                    ))
                  ) : (
                    <div className="run-failed">
                      <Icon name="warn" size={22} />
                    </div>
                  )}
                </div>
                <div className="run-body">
                  <p className="run-prompt">{g.prompt}</p>
                  <div className="tags">
                    <button type="button" className="tag" onClick={() => go({ at: "style", id: g.styleprintId })}>
                      {g.styleprintName} v{g.styleprintVersion}
                    </button>
                    <span className="tag">{g.lane}</span>
                    <span className="tag">{g.settings.aspect}</span>
                    <span className="tag">
                      {g.settings.width}×{g.settings.height}
                    </span>
                    {g.settings.negative ? <span className="tag" data-tone="never">avoid: {g.settings.negative}</span> : null}
                  </div>
                  {g.failure ? <p className="muted">Failed: {g.failure}</p> : null}
                </div>
                <div className="run-actions">
                  <button className="btn btn-sm" type="button" onClick={() => void again(g)} disabled={api.busy === "generate"}>
                    <Icon name="history" size={16} />
                    <span>Run it again</span>
                  </button>
                  <button className="btn btn-sm" type="button" onClick={() => go({ at: "generate", id: g.styleprintId })}>
                    <Icon name="wand" size={16} />
                    <span>Change something</span>
                  </button>
                </div>
              </article>
              </Wrap>
            ))}
          </section>
        ))
      )}
    </>
  );
}
