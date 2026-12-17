"use client";

// ---------------------------------------------------------------------------
// The generation workspace.
//
// Your prompt + the style's spec + (optionally) a reference + the model you
// chose. The controls shown are the ones THIS model honours and no others: a
// negative-prompt box that the model ignores is a lie the interface tells, so
// it is not rendered. A model that cannot run right now stays visible and says
// why, rather than disappearing.
//
// "What gets sent" shows the assembled prompt before you press the button,
// because a style that works by magic is a style you cannot debug.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import type { Generation, Styleprint } from "@/lib/image-studio/styleprint/types";
import { summarise } from "@/lib/image-studio/styleprint/spec";
import { imageUrl } from "@/lib/image-studio/styleprint/images";
import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Screen } from "./StyleprintApp";
import { Empty, Field, FeatureRail, Lit, ProviderNotice, StyleCard } from "./parts";
import { Icon } from "./icons";
import { lookFor, seedOf, Swatch } from "./Swatch";
import { PictureAgent } from "./PictureAgent";

type Shot = Generation["images"][number] & { generationId?: string };

async function toDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("That file couldn't be read."));
    reader.readAsDataURL(file);
  });
}

export function GenerateView({ api, go, id }: { api: StyleprintApi; go: (s: Screen) => void; id: string }) {
  const [style, setStyle] = useState<Styleprint | null>(null);
  const [prompt, setPrompt] = useState("");
  const [modelId, setModelId] = useState("");
  const [aspect, setAspect] = useState("");
  const [count, setCount] = useState(1);
  const [negative, setNegative] = useState("");
  const [reference, setReference] = useState("");
  const [shots, setShots] = useState<Shot[]>([]);
  const [pending, setPending] = useState(0);
  const [sent, setSent] = useState<{ prompt: string; negative: string; blocks: { label: string; text: string }[] } | null>(null);
  const [note, setNote] = useState("");

  const { detail } = api;
  useEffect(() => {
    void detail(id).then((out) => out && setStyle(out.style));
  }, [id, detail]);

  const model = useMemo(() => api.models.find((m) => m.id === modelId) ?? api.models.find((m) => m.ready) ?? api.models[0] ?? null, [api.models, modelId]);

  useEffect(() => {
    if (model && !aspect) setAspect(model.ratios[0]);
    if (model && !model.references && reference) setReference("");
    if (model && !model.negative && negative) setNegative("");
    if (model && count > model.maxCount) setCount(model.maxCount);
  }, [model, aspect, reference, negative, count]);

  const draw = async () => {
    if (!style || !model || !prompt.trim()) return;
    setPending(count);
    setNote("");
    const made: Shot[] = [];
    for (let n = 0; n < count; n += 1) {
      const out = await api.generate({
        styleprintId: style.id,
        prompt,
        variant: n,
        reference: reference || undefined,
        settings: { modelId: model.id, aspect, count: 1, negative },
      });
      if (!out) break;
      made.push({ ...out.image, generationId: out.generation?.id });
      setShots([...made, ...shots]);
      setSent(out.prompt);
      if (out.note) setNote(out.note);
      setPending(count - n - 1);
    }
    setPending(0);
  };

  if (!style) {
    return (
      <div className="panel">
        <div className="shimmer" style={{ height: 240 }} />
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Generate · {style.name}</p>
          <h1 className="h1">Your subject, this style</h1>
          <p className="lede">{style.description || summarise(style.spec)}</p>
        </div>
        <button className="btn btn-sm" type="button" onClick={() => go({ at: "style", id: style.id })}>
          <Icon name="eye" size={18} />
          <span>See the full spec</span>
        </button>
      </div>

      <FeatureRail
        page="generate"
        features={[
          { icon: "spark", label: "Talk to the agent", line: "Say what you want; it writes the subject, the style does the look" },
          { icon: "upload", label: "Reference image", line: model?.references ? "Restyle a picture you already have" : "Needs a model that takes one" },
          { icon: "eye", label: "See what gets sent", line: "The exact prompt, before you spend anything" },
          { icon: "history", label: "History", line: "Every generation, re-runnable", onClick: () => go({ at: "history" }) },
        ]}
      />

      <ProviderNotice me={api.me} />
      {note ? (
        <div className="notice">
          <Icon name="info" />
          <p>{note}</p>
        </div>
      ) : null}

      <div className="split-2">
        <Lit label="generation-desk">
        <section className="panel">
          {/* The owner's note, 16 Dec 2026: "on the explore tab when users are
              selecting a style ... it should show the grid card as they are
              prompting ... users probably forgot what they selected." So the
              card they picked from the wall is the card they keep, in full,
              pinned while they write — not a 48px swatch at the bottom of the
              other column where it was. */}
          <div className="picked">
            <div className="picked-card">
              <StyleCard style={style} onOpen={(sid) => go({ at: "style", id: sid })} />
            </div>
            <div className="picked-body">
              <p className="kicker">Drawing in</p>
              <h2 className="h3">{style.name}</h2>
              <p className="muted">
                Every picture below carries this style, version {style.version}. You decide what is in the frame; it decides the light, the lens, the colour and the grain.
              </p>
              <div className="row">
                <button className="btn btn-sm" type="button" onClick={() => go({ at: "explore" })}>
                  <Icon name="explore" size={16} />
                  <span>Pick a different style</span>
                </button>
                <button className="btn btn-sm" type="button" onClick={() => go({ at: "mixer", seed: style.id })}>
                  <Icon name="mixer" size={16} />
                  <span>Mix it with another</span>
                </button>
              </div>
            </div>
          </div>

          <h2 className="h4">What to draw</h2>
          <PictureAgent api={api} style={style} subject={prompt} onSubject={setPrompt} />
          <Field label="The subject" hint="the agent fills this in — edit it freely">
            <textarea
              className="textarea"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="A woman stepping out of a taxi outside a chip shop"
              aria-label="Your prompt"
            />
          </Field>

          <div className="section-head">
            <h3 className="h4">Model</h3>
          </div>
          <div className="choice">
            {api.models.map((m) => (
              <button key={m.id} type="button" className="choice-item" aria-checked={model?.id === m.id} role="radio" disabled={!m.ready} onClick={() => setModelId(m.id)}>
                <Icon name={m.lane === "local" ? "check" : "globe"} />
                <b>{m.name}</b>
                <span>
                  {m.cost} · {m.speed}
                  {m.references ? " · takes a reference image" : ""}
                </span>
                {!m.ready && m.why ? <span className="why">{m.why}</span> : null}
              </button>
            ))}
          </div>

          {model ? (
            <>
              <Field label="Shape">
                <select className="select" value={aspect} onChange={(e) => setAspect(e.target.value)}>
                  {model.ratios.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="How many" hint={`up to ${model.maxCount}, drawn one at a time`}>
                <select className="select" value={count} onChange={(e) => setCount(Number(e.target.value))}>
                  {Array.from({ length: model.maxCount }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </Field>

              {model.negative ? (
                <Field label="Anything to avoid" hint="this model takes a negative prompt">
                  <input className="input" value={negative} onChange={(e) => setNegative(e.target.value)} placeholder="umbrellas, text, logos" />
                </Field>
              ) : (
                <p className="muted">
                  <Icon name="info" size={14} /> {model.name} takes no separate negative prompt, so the style&rsquo;s &ldquo;never&rdquo; list is written into the prompt itself. There
                  is no box here because there is nothing for it to do.
                </p>
              )}

              {model.references ? (
                <Field label="Reference image" hint="optional — restyle a picture you have">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) setReference(await toDataUrl(file));
                    }}
                  />
                </Field>
              ) : (
                <p className="muted">
                  <Icon name="info" size={14} /> {model.name} draws from the prompt alone — it cannot take a reference image, so that control is not shown. Pick a model that can and
                  it appears.
                </p>
              )}
            </>
          ) : null}

          <button className="btn" data-primary type="button" onClick={() => void draw()} disabled={!prompt.trim() || !model?.ready || pending > 0}>
            <Icon name="spark" />
            <span>{pending > 0 ? `Drawing… ${pending} to go` : count > 1 ? `Generate ${count} pictures` : "Generate"}</span>
          </button>
          <p className="muted">
            {model?.lane === "local" ? "Drawn free on your own card. Nothing is charged." : `Charged to today's AI allowance — ${api.me?.plan.aiUsedToday ?? 0} used so far today.`}
          </p>

          {sent ? (
            <details className="details">
              <summary>See exactly what gets sent</summary>
              {sent.blocks.map((b) => (
                <div key={b.label}>
                  <b>{b.label}</b>
                  <p className="mono">{b.text}</p>
                </div>
              ))}
              {sent.negative ? (
                <div>
                  <b>Negative prompt</b>
                  <p className="mono">{sent.negative}</p>
                </div>
              ) : null}
            </details>
          ) : null}
        </section>
        </Lit>

        <section className="panel">
          <div className="section-head">
            <h2 className="h4">Results</h2>
            {shots.length ? <span className="tag">{shots.length} this session</span> : null}
          </div>
          {!shots.length && pending === 0 ? (
            <Empty
              title="Nothing drawn yet"
              line="Write what you want a picture of and press Generate. The style decides how it looks; you decide what is in it. Everything you make is kept in History, with the prompt and settings, so you can run it again."
              icon="spark"
              primary={false}
            />
          ) : (
            <div className="grid grid-2">
              {Array.from({ length: pending }, (_, n) => (
                <div className="shimmer" key={`p${n}`} style={{ aspectRatio: "3 / 4" }} />
              ))}
              {shots.map((s) => (
                <figure className="proof" key={s.src}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={s.generationId ? imageUrl(s.src, { generation: s.generationId }) : imageUrl(s.src, { style: style.id })}
                    alt={s.subject}
                    style={{ background: s.tint }}
                  />
                  <figcaption>
                    <span>{s.model}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
          <div className="row" style={{ marginTop: 16 }}>
            <Swatch look={lookFor(style)} seed={seedOf(style.id)} className="sw-chip" />
            <p className="muted">
              Change {style.name} after today and these pictures stay exactly as they are — each one is pinned to the version that drew it.
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
