"use client";

// ---------------------------------------------------------------------------
// The Style Mixer.
//
// Two to five styles on the bench, influence sliders that always total 100%,
// and a provenance table that says — per characteristic — which parent won it
// and why. The percentages are not decoration: they decide who owns each field.
//
// Four characteristics cannot be averaged. Hard flash and soft window light
// averaged together describe nothing, so lighting, composition, technique and
// the signature move WHOLE to the strongest parent, and the table says what was
// dropped. That is the difference between mixing and pasting two prompts
// together.
//
// The parents are never modified. A mix is a new draft, which you still have
// to approve.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import type { MixPart, StyleDraft, Styleprint } from "@/lib/image-studio/styleprint/types";
import { MAX_PARTS, setInfluence } from "@/lib/image-studio/styleprint/mix";
import { specIsUsable } from "@/lib/image-studio/styleprint/spec";
import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Screen } from "./StyleprintApp";
import { Count, Empty, Field, FeatureRail, Lit, ProviderNotice } from "./parts";
import { SpecTable } from "./SpecTable";
import { Icon } from "./icons";
import { lookFor, seedOf, Swatch } from "./Swatch";
import { CompareSlider } from "./CompareSlider";
import { imageUrl } from "@/lib/image-studio/styleprint/images";

type Prov = { facet: string; label: string; from: string; why: string }[];

export function MixerView({ api, go, seed }: { api: StyleprintApi; go: (s: Screen) => void; seed?: string }) {
  const [parts, setParts] = useState<MixPart[]>([]);
  const [provenance, setProvenance] = useState<Prov>([]);
  const [draft, setDraft] = useState<StyleDraft | null>(null);
  const [warning, setWarning] = useState("");
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");

  const pool = useMemo(() => {
    const seen = new Map<string, Styleprint>();
    for (const s of [...(api.explore?.styles ?? []), ...(api.library?.owned ?? [])]) seen.set(s.id, s);
    return [...seen.values()];
  }, [api.explore, api.library]);

  const byId = useMemo(() => new Map(pool.map((s) => [s.id, s])), [pool]);

  // Seeded from a style's own page: it goes on the bench with the most-used
  // style that is not itself, so the screen opens with a real mix rather than
  // with an empty bench and an instruction.
  useEffect(() => {
    if (parts.length || !pool.length) return;
    const first = seed ? byId.get(seed) : pool[0];
    if (!first) return;
    const second = pool.find((s) => s.id !== first.id);
    setParts(second ? [{ styleprintId: first.id, influence: 60 }, { styleprintId: second.id, influence: 40 }] : [{ styleprintId: first.id, influence: 100 }]);
  }, [seed, pool, byId, parts.length]);

  const { planMix } = api;
  const replan = useCallback(
    async (next: MixPart[]) => {
      if (next.length < 2) {
        setProvenance([]);
        return;
      }
      const out = await planMix(next);
      if (out) setProvenance(out.provenance);
    },
    [planMix],
  );

  useEffect(() => {
    void replan(parts);
  }, [parts, replan]);

  const move = (id: string, value: number) => setParts((p) => setInfluence(p, id, value));
  const addPart = (id: string) => {
    setPicking(false);
    setParts((p) => (p.some((x) => x.styleprintId === id) || p.length >= MAX_PARTS ? p : setInfluence([...p, { styleprintId: id, influence: 20 }], id, 20)));
  };
  const dropPart = (id: string) => setParts((p) => (p.length <= 2 ? p : setInfluence(p.filter((x) => x.styleprintId !== id), p.find((x) => x.styleprintId !== id)!.styleprintId, 50)));

  const blend = async () => {
    const out = await api.blendMix({ parts, draftId: draft?.id, name: name || undefined });
    if (!out) return;
    setDraft(out.draft);
    setProvenance(out.provenance);
    setWarning(out.warning ?? "");
    if (!name) setName(out.draft.name);
  };

  const keep = async () => {
    if (!draft) return;
    const out = await api.approve({ draftId: draft.id, name: name || draft.name, description: draft.description, category: draft.category, visibility });
    if (out) go({ at: "style", id: out.style.id });
  };

  // The first two styles on the bench that actually have a picture.

  const pairShots = (() => {

    const withArt = parts

      .map((p) => byId.get(p.styleprintId))

      .filter((s): s is NonNullable<typeof s> => Boolean(s && s.examples.length > 0))

      .slice(0, 2);

    if (withArt.length < 2) return null;

    return {

      left: { src: imageUrl(withArt[0].examples[0].src, { style: withArt[0].id }), name: withArt[0].name },

      right: { src: imageUrl(withArt[1].examples[0].src, { style: withArt[1].id }), name: withArt[1].name },

    };

  })();


  const total = parts.reduce((a, p) => a + p.influence, 0);

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Style Mixer</p>
          <h1 className="h1">Blend styles into one</h1>
          <p className="lede">
            Put two to five styles on the bench and set how strongly each should be felt. The mixer fuses them characteristic by characteristic — it does not glue two prompts together
            — and tells you exactly which parent won each one.
          </p>
        </div>
      </div>

      <FeatureRail
        page="mixer"
        features={[
          { icon: "mixer", label: "Influence sliders", line: "Always total 100% — move one and the rest rebalance" },
          { icon: "branch", label: "Provenance", line: "Which parent won each characteristic, and why" },
          { icon: "wand", label: "Fuse it", line: "One coherent style, not two stuck together" },
          { icon: "check", label: "Save as new", line: "The styles you mixed are never changed" },
        ]}
      />

      <ProviderNotice me={api.me} />
      {warning ? (
        <div className="notice" data-tone="warn">
          <Icon name="warn" />
          <p>{warning}</p>
        </div>
      ) : null}

      {!pool.length ? (
        <Empty
          title="The bench is empty"
          line="You need at least two styles to mix. Explore has a starter set you can mix straight away, or make one of your own from a picture you like."
          action="Go to Explore"
          onAction={() => go({ at: "explore" })}
          icon="mixer"
        />
      ) : (
        <div className="split-2">
          <section className="panel">
            <div className="section-head">
              <h2 className="h4">The bench</h2>
              <span className="tag">
                {total}% allocated across <Count value={parts.length} one="style" />
              </span>
            </div>

            {/* What you are actually blending, side by side. A mix is two looks
                argued against each other, and two 48px chips never showed that
                — these are the real pictures each style produced. */}
            {pairShots ? (
              <CompareSlider
                left={{ src: pairShots.left.src, label: pairShots.left.name }}
                right={{ src: pairShots.right.src, label: pairShots.right.name }}
                caption={`Drag the handle to put ${pairShots.left.name} against ${pairShots.right.name}. Both pictures were generated with that style — this is what the blend is reaching for.`}
              />
            ) : null}

            {parts.map((p) => {
              const s = byId.get(p.styleprintId);
              if (!s) return null;
              return (
                <div className="bench-row" key={p.styleprintId}>
                  <Swatch look={lookFor(s)} seed={seedOf(s.id)} className="sw-chip" />
                  <div className="bench-body">
                    <div className="bench-title">
                      <b>{s.name}</b>
                      <span>{p.influence}%</span>
                    </div>
                    <input
                      className="slider"
                      type="range"
                      min={5}
                      max={95}
                      value={p.influence}
                      style={{ ["--pct" as string]: `${p.influence}%` }}
                      onChange={(e) => move(p.styleprintId, Number(e.target.value))}
                      aria-label={`${s.name} influence`}
                    />
                  </div>
                  {parts.length > 2 ? (
                    <button className="btn btn-sm" type="button" onClick={() => dropPart(p.styleprintId)}>
                      <Icon name="close" size={16} />
                      <span>Take off</span>
                    </button>
                  ) : null}
                </div>
              );
            })}

            {parts.length < MAX_PARTS ? (
              picking ? (
                <>
                  <Field label="Add a style">
                    <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your styles and Explore" autoFocus />
                  </Field>
                  <div className="pills">
                    {pool
                      .filter((s) => !parts.some((p) => p.styleprintId === s.id) && s.name.toLowerCase().includes(query.toLowerCase()))
                      .slice(0, 12)
                      .map((s) => (
                        <button key={s.id} type="button" className="pill" onClick={() => addPart(s.id)}>
                          {s.name}
                        </button>
                      ))}
                  </div>
                </>
              ) : (
                <button className="btn" type="button" onClick={() => setPicking(true)}>
                  <Icon name="create" />
                  <span>Add another style</span>
                </button>
              )
            ) : (
              <p className="muted">Five is the most a mix can hold — past that, nothing survives of any of them.</p>
            )}

            <button className="btn" data-primary type="button" onClick={() => void blend()} disabled={parts.length < 2 || api.busy === "blend"}>
              <Icon name="wand" />
              <span>{api.busy === "blend" ? "Fusing…" : draft ? "Fuse it again" : "Fuse these styles"}</span>
            </button>
          </section>

          <section className="panel">
            <div className="section-head">
              <h2 className="h4">Where each characteristic comes from</h2>
              <p className="muted">Worked out from the influences, not asked of the model — so it is always true.</p>
            </div>
            {provenance.length ? (
              <Lit label="provenance">
              <div className="spec">
                {provenance.map((row) => (
                  <div className="spec-row" key={row.facet}>
                    <div className="spec-label">
                      <b>{row.label}</b>
                      <i>{row.from}</i>
                    </div>
                    <div className="spec-text">
                      <p>{row.why}</p>
                    </div>
                  </div>
                ))}
              </div>
              </Lit>
            ) : (
              <p className="muted">Put two styles on the bench to see this.</p>
            )}
          </section>
        </div>
      )}

      {draft ? (
        <section className="panel">
          <div className="section-head">
            <h2 className="h4">The mixed style</h2>
            <span className="tag">A new style — the ones you mixed were not changed</span>
          </div>
          <SpecTable spec={draft.spec} />
          <Field label="Name it">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={draft.name} />
          </Field>
          <div className="choice" role="radiogroup" aria-label="Who can see it">
            <button type="button" className="choice-item" role="radio" aria-checked={visibility === "private"} onClick={() => setVisibility("private")}>
              <Icon name="lock" />
              <b>Keep it private</b>
              <span>Only you.</span>
            </button>
            <button type="button" className="choice-item" role="radio" aria-checked={visibility === "public"} onClick={() => setVisibility("public")}>
              <Icon name="globe" />
              <b>Publish it</b>
              <span>Credits both parents on its page.</span>
            </button>
          </div>
          <div className="row row-actions">
            <button className="btn" data-primary type="button" onClick={() => void keep()} disabled={!specIsUsable(draft.spec) || api.busy === "approve"}>
              <Icon name="check" />
              <span>Approve and save this mix</span>
            </button>
            <button className="btn" type="button" onClick={() => go({ at: "create", draftId: draft.id })}>
              <Icon name="wand" />
              <span>Refine it with the Director first</span>
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}
