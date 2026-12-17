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
import { StylePicker } from "./StylePicker";
import { imageUrl } from "@/lib/image-studio/styleprint/images";

type Prov = { facet: string; label: string; from: string; why: string }[];

export function MixerView({ api, go, seed }: { api: StyleprintApi; go: (s: Screen) => void; seed?: string }) {
  const [parts, setParts] = useState<MixPart[]>([]);
  const [provenance, setProvenance] = useState<Prov>([]);
  const [draft, setDraft] = useState<StyleDraft | null>(null);
  const [warning, setWarning] = useState("");
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  // "" = closed, "add" = choosing a new slot, any other value = the id of the
  // bench row being swapped out. One piece of state, because two booleans and
  // an id is how a dialog ends up open for the wrong row.
  const [picking, setPicking] = useState("");
  // What the fused mix drew. Filed like any other generation, so it is in
  // History with its prompt the moment it exists.
  const [mixSubject, setMixSubject] = useState("");
  const [mixShot, setMixShot] = useState<{ src: string; subject: string; tint: string; model: string; generationId?: string } | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [drawTrouble, setDrawTrouble] = useState("");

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
    setPicking("");
    setParts((p) => (p.some((x) => x.styleprintId === id) || p.length >= MAX_PARTS ? p : setInfluence([...p, { styleprintId: id, influence: 20 }], id, 20)));
  };
  /** Swap one bench row for another style, keeping its influence exactly. */
  const swapPart = (was: string, now: string) => {
    setPicking("");
    if (was === now) return;
    setParts((p) => (p.some((x) => x.styleprintId === now) ? p : p.map((x) => (x.styleprintId === was ? { ...x, styleprintId: now } : x))));
    // The old fuse was of other styles. Keeping it on screen under a changed
    // bench is the lie this screen must never tell.
    setDraft(null);
    setMixShot(null);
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

  /**
   * Draw a picture with the fused mix.
   *
   * The generate route already takes a draftId, files the result as a real
   * Generation and keeps it in History — so "the fuse makes a new image that
   * is saved" needed the button, not a new endpoint. It draws on whatever can
   * draw for free (models.ts), and it never touches the parents.
   */
  const drawMix = async () => {
    if (!draft || !mixSubject.trim()) return;
    setDrawing(true);
    setDrawTrouble("");
    const out = await api.generate({ draftId: draft.id, prompt: mixSubject });
    setDrawing(false);
    if (!out) {
      setDrawTrouble("Nothing was drawn, and nothing was spent. The banner above says what is up — usually WanGP on your PC needs starting.");
      return;
    }
    setMixShot({ ...out.image, generationId: out.generation?.id });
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
                  {/* Labelled, not a bare picture: tapping the style you are
                      about to replace is the obvious move, so it has to say
                      what it does. */}
                  <button type="button" className="bench-pick" onClick={() => setPicking(p.styleprintId)} aria-label={`Change ${s.name} for another style`}>
                    {s.examples[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={imageUrl(s.examples[0].src, { style: s.id }, true)} alt="" style={{ background: s.examples[0].tint }} loading="lazy" />
                    ) : (
                      <Swatch look={lookFor(s)} seed={seedOf(s.id)} />
                    )}
                    <span>Change</span>
                  </button>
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
              <button className="btn" type="button" onClick={() => setPicking("add")}>
                <Icon name="create" />
                <span>Add another style</span>
              </button>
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

          {/* The fuse makes a picture, and the picture is kept. Without this
              the mix was fourteen paragraphs of prose and nothing to look at,
              which is no way to judge whether two looks actually fused. */}
          <div className="section-head">
            <h3 className="h4">See what it draws</h3>
            <p className="muted">Drawn with the mix, filed in History with its prompt. The styles you mixed are still untouched.</p>
          </div>
          <div className="mix-draw">
            <Field label="A picture of…" hint="anything — the mix decides how it looks">
              <input
                className="input"
                value={mixSubject}
                onChange={(e) => setMixSubject(e.target.value)}
                placeholder="A man leaning on a car outside a petrol station at night"
              />
            </Field>
            <button className="btn" type="button" onClick={() => void drawMix()} disabled={!mixSubject.trim() || drawing || api.busy === "generate"}>
              <Icon name="spark" />
              <span>{drawing ? "Drawing…" : "Draw it with this mix"}</span>
            </button>
          </div>
          {drawTrouble ? (
            <div className="notice" data-tone="warn">
              <Icon name="warn" />
              <p>{drawTrouble}</p>
            </div>
          ) : null}
          {drawing ? <div className="shimmer" style={{ aspectRatio: "3 / 4", maxWidth: 320 }} /> : null}
          {mixShot && !drawing ? (
            <figure className="proof mix-shot">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={mixShot.generationId ? imageUrl(mixShot.src, { generation: mixShot.generationId }) : imageUrl(mixShot.src, { draft: draft.id })}
                alt={mixShot.subject}
                style={{ background: mixShot.tint }}
              />
              <figcaption>
                <span>{mixShot.model}</span>
                <span>Saved in History</span>
              </figcaption>
            </figure>
          ) : null}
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

      {picking ? (
        <StylePicker
          pool={pool}
          taken={parts.map((x) => x.styleprintId)}
          title={picking === "add" ? "Add a style to the bench" : `Replace ${byId.get(picking)?.name ?? "this style"}`}
          note={
            picking === "add"
              ? `Every style you can reach — ${pool.length} of them. The one you choose joins the bench at 20% and the others rebalance.`
              : "The new style takes this slot's influence exactly, so the balance you set is kept. The fuse below clears, because it was a fuse of different styles."
          }
          onPick={(id) => (picking === "add" ? addPart(id) : swapPart(picking, id))}
          onClose={() => setPicking("")}
        />
      ) : null}
    </>
  );
}
