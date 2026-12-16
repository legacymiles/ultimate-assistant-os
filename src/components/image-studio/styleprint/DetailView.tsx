"use client";

// A Styleprint's own page: what it does, what it is made of, where it came
// from, what it has made, and every version it has been through.

import { useEffect, useState, type CSSProperties } from "react";
import { REPORT_REASONS, type Styleprint } from "@/lib/image-studio/styleprint/types";
import { summarise, traits } from "@/lib/image-studio/styleprint/spec";
import { imageUrl } from "@/lib/image-studio/styleprint/images";
import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Screen } from "./StyleprintApp";
import { Count, FeatureRail, Lit, LoraTruth, StyleCard } from "./parts";
import { SpecTable } from "./SpecTable";
import { Icon } from "./icons";
import { lookFor, seedOf, Swatch } from "./Swatch";
import { Lens } from "@/components/magicui/lens";
import { roomHue } from "@/lib/image-studio/styleprint/room";

export function DetailView({ api, go, id }: { api: StyleprintApi; go: (s: Screen) => void; id: string }) {
  const [data, setData] = useState<{ style: Styleprint; parents: Styleprint[]; related: Styleprint[]; favorited: boolean; canEdit: boolean } | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [note, setNote] = useState("");
  const [reported, setReported] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [failed, setFailed] = useState(false);

  const { detail } = api;
  useEffect(() => {
    setData(null);
    setReported(false);
    setFailed(false);
    void detail(id).then((out) => (out ? setData(out) : setFailed(true)));
  }, [id, detail]);

  if (!data) {
    // A shimmer that never resolves is a lie about what is happening. When the
    // fetch comes back empty the screen says so and offers the way back.
    if (failed) {
      return (
        <div className="panel">
          <h2 className="h2">This style could not be opened</h2>
          <p className="lede">
            It may have been taken down, made private, or the library could not be reached. The styles you can see are
            still on Explore.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => go({ at: "explore" })}>
            <Icon name="explore" />
            <span>Back to Explore</span>
          </button>
        </div>
      );
    }
    return (
      <div className="panel">
        <div className="shimmer" style={{ height: 320 }} />
      </div>
    );
  }

  const { style, parents, related, favorited, canEdit } = data;
  const cover = style.examples[0] ?? style.previews[0] ?? null;
  // The page lights itself from the style it is showing.
  const hue = roomHue(style);

  const favorite = async () => {
    const out = await api.favorite(style.id, !favorited);
    if (out) setData({ ...data, favorited: out.on, style: { ...style, favorites: out.favorites } });
  };

  const remix = async (action: "remix" | "duplicate") => {
    const out = await api.remix(style.id, action);
    if (out) go({ at: "style", id: out.style.id });
  };

  const publish = async (visibility: "private" | "public") => {
    const out = await api.patch({ id: style.id, visibility });
    if (out) setData({ ...data, style: out.style });
  };

  const restore = async (v: number) => {
    const out = await api.patch({ id: style.id, restore: v });
    if (out) setData({ ...data, style: out.style });
  };

  const drop = async () => {
    const out = await api.remove(style.id);
    if (out) go({ at: "mine" });
  };

  const file = async () => {
    const out = await api.report(style.id, reason, note);
    if (out) {
      setReported(true);
      setReporting(false);
      setNote("");
    }
  };

  return (
    <>
      {/* The band. The old version was a two-column grid with THREE children
          whenever a style had no picture — the swatch note took the right-hand
          cell and pushed the title, the numbers and all four buttons down into
          the 420px left column, leaving half the page empty. There is one
          column now, and the note lives with the thing it is about. */}
      <div className="band" data-standout="style-band" style={{ ["--room"]: hue } as CSSProperties}>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl(cover.src, { style: style.id })} alt="" style={{ background: cover.tint }} />
        ) : (
          <Swatch look={lookFor(style)} seed={seedOf(style.id)} />
        )}
        <div className="band-ink">
          <p className="kicker">
            {style.category} · by {style.creator}
            {style.origin === "mixed" ? " · mixed" : style.origin === "remixed" ? " · remixed" : style.origin === "seed" ? " · starter style" : ""}
          </p>
          <h1 className="h1">{style.name}</h1>
          <p className="lede">{style.description || summarise(style.spec)}</p>
        </div>
      </div>

      <div className="band-bar">
        <div className="row row-actions" style={{ marginTop: 0 }}>
          <button className="btn" data-primary type="button" onClick={() => go({ at: "generate", id: style.id })}>
            <Icon name="spark" />
            <span>Generate with this style</span>
          </button>
          <button className="btn" type="button" onClick={() => go({ at: "mixer", seed: style.id })}>
            <Icon name="mixer" />
            <span>Mix it with another</span>
          </button>
          <button className="btn" type="button" onClick={() => void remix("remix")}>
            <Icon name="branch" />
            <span>Remix into my own</span>
          </button>
          <button className="btn" type="button" aria-pressed={favorited} onClick={() => void favorite()}>
            <Icon name="fav" />
            <span>{favorited ? "Favorited" : "Favorite"}</span>
          </button>
        </div>
        <p className="band-stats">
          <span>
            <b>{style.uses.toLocaleString()}</b> uses
          </span>
          <span>
            <b>{style.favorites.toLocaleString()}</b> favorites
          </span>
          <span>
            <b>v{style.version}</b> current
          </span>
          <span className={style.visibility === "public" ? "ok push" : "push"}>{style.visibility === "public" ? "Published" : "Private"}</span>
          {style.removed ? <span className="tag" data-tone="never">Taken down</span> : null}
        </p>
      </div>

      {!cover ? (
        <p className="card-note" style={{ padding: "14px 2px 0" }}>
          That band is a swatch drawn from this style&rsquo;s own colours — no picture has been generated with it yet. Press Generate and the first one becomes its example.
        </p>
      ) : null}

      <FeatureRail
        page="style"
        features={[
          { icon: "spark", label: "Generate", line: "Your prompt, this style", onClick: () => go({ at: "generate", id: style.id }) },
          { icon: "mixer", label: "Mix", line: "Blend it with another style", onClick: () => go({ at: "mixer", seed: style.id }) },
          { icon: "branch", label: "Remix", line: "Copy it into your library and change it", onClick: () => void remix("remix") },
          { icon: "people", label: "The creator", line: `Everything ${style.creator} has published`, onClick: () => (style.ownerId ? go({ at: "creator", id: style.ownerId }) : undefined) },
        ]}
      />

      <section className="section">
        <div className="section-head">
          <h2 className="h3">What it does</h2>
        </div>
        <div className="tags">
          {traits(style.spec, 6).map((t) => (
            <span className="tag" key={t.facet}>
              <b>{t.label}:</b> {t.text}
            </span>
          ))}
        </div>
      </section>

      {style.examples.length ? (
        <section className="section">
          <div className="section-head">
            <h2 className="h3">Made with it</h2>
            <p className="muted">Pictures people generated using this style.</p>
          </div>
          <div className="grid grid-3">
            {style.examples.slice(0, 9).map((p) => (
              <figure className="proof" key={p.src}>
                <Lens zoomFactor={2.1} lensSize={190} ariaLabel={`Look closely at ${p.subject}`}>
                  <div className="lensed" data-component="@magicui/lens">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imageUrl(p.src, { style: style.id })} alt={p.subject} style={{ background: p.tint }} loading="lazy" />
                  </div>
                </Lens>
                <figcaption>
                  <span>{p.subject}</span>
                </figcaption>
              </figure>
            ))}
          </div>
          <p className="lens-note">
            <Icon name="info" size={14} /> Hover one to magnify it. A style IS its grain, its halation and the way its edges fall apart — none of which survives at thumbnail size.
          </p>
        </section>
      ) : (
        <section className="section">
          <div className="notice">
            <Icon name="info" />
            <p>
              <b>No pictures made with this one yet.</b> The card shows a swatch — the look drawn from its own light and palette — rather than a picture nobody generated. Generate once
              and the result becomes its example.
            </p>
          </div>
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2 className="h3">The full spec</h2>
          <p className="muted">Everything that gets sent with your prompt. Fourteen characteristics, nothing hidden.</p>
        </div>
        <SpecTable spec={style.spec} />
      </section>

      {parents.length ? (
        <section className="section">
          <div className="section-head">
            <h2 className="h3">Where it came from</h2>
            <p className="muted">
              {style.origin === "mixed" ? "Mixed from these, by influence. They were not changed." : "Remixed from this. The original was not changed."}
            </p>
          </div>
          <div className="grid grid-3">
            {parents.map((p) => {
              const share = style.parents.find((x) => x.id === p.id)?.influence;
              return (
                <div key={p.id}>
                  <StyleCard style={p} onOpen={(pid) => go({ at: "style", id: pid })} />
                  {share ? <p className="muted">{share}% influence</p> : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {style.history.length ? (
        <section className="section">
          <div className="section-head">
            <h2 className="h3">Version history</h2>
            <p className="muted">Every edit kept. Nothing was overwritten.</p>
          </div>
          <div className="spec">
            {style.history.map((h) => (
              <div className="spec-row" key={`${h.v}-${h.at}`}>
                <div className="spec-label">
                  <b>v{h.v + 1}</b>
                  <i>{new Date(h.at).toLocaleDateString()}</i>
                </div>
                <div className="spec-text">
                  <p>{h.note || "Edited"}</p>
                  {h.changed.length ? <p className="muted">Changed: {h.changed.join(", ")}</p> : null}
                  {canEdit ? (
                    <button className="btn btn-sm" type="button" onClick={() => void restore(h.v)}>
                      <Icon name="history" size={16} />
                      <span>Roll back to v{h.v + 1}</span>
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {canEdit ? (
        <section className="panel">
          <h2 className="h4">Yours to change</h2>
          <div className="row row-actions">
            {style.visibility === "public" ? (
              <button className="btn" type="button" onClick={() => void publish("private")}>
                <Icon name="lock" />
                <span>Unpublish — take it off Explore</span>
              </button>
            ) : (
              <button className="btn" type="button" onClick={() => void publish("public")}>
                <Icon name="globe" />
                <span>Publish to Explore</span>
              </button>
            )}
            <button className="btn" type="button" onClick={() => void remix("duplicate")}>
              <Icon name="copy" />
              <span>Duplicate</span>
            </button>
            {confirmDelete ? (
              <button className="btn" data-danger type="button" onClick={() => void drop()}>
                <Icon name="trash" />
                <span>Yes — delete it permanently</span>
              </button>
            ) : (
              <button className="btn" type="button" onClick={() => setConfirmDelete(true)}>
                <Icon name="trash" />
                <span>Delete this style</span>
              </button>
            )}
          </div>
          <p className="muted">
            {confirmDelete
              ? "This cannot be undone. The style, its versions and its pictures all go. Anything already generated with it stays in your history."
              : "Deleting is permanent and cannot be undone. Unpublishing is not — it only takes it off Explore."}
          </p>
        </section>
      ) : (
        <section className="panel">
          <h2 className="h4">Something wrong with this style?</h2>
          {reported ? (
            <div className="notice" data-tone="ok">
              <Icon name="check" />
              <p>Reported. The studio owner sees it in their queue and decides whether it stays up.</p>
            </div>
          ) : reporting ? (
            <>
              <div className="pills" role="radiogroup" aria-label="Why are you reporting it">
                {REPORT_REASONS.map((r) => (
                  <button key={r} type="button" className="pill" role="radio" aria-checked={reason === r} onClick={() => setReason(r)}>
                    {r}
                  </button>
                ))}
              </div>
              <textarea className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything that helps (optional)" aria-label="Report notes" />
              <div className="row">
                <button className="btn" type="button" onClick={() => void file()}>
                  <Icon name="flag" />
                  <span>Send the report</span>
                </button>
                <button className="btn btn-sm" type="button" onClick={() => setReporting(false)}>
                  <Icon name="close" size={16} />
                  <span>Cancel</span>
                </button>
              </div>
            </>
          ) : (
            <button className="btn" type="button" onClick={() => setReporting(true)}>
              <Icon name="flag" />
              <span>Report this style</span>
            </button>
          )}
        </section>
      )}

      {related.length ? (
        <section className="section">
          <div className="section-head">
            <h2 className="h3">Similar styles</h2>
          </div>
          <div className="grid">
            {related.map((r) => (
              <StyleCard key={r.id} style={r} onOpen={(rid) => go({ at: "style", id: rid })} />
            ))}
          </div>
        </section>
      ) : null}

      <LoraTruth />
    </>
  );
}
