"use client";

// ---------------------------------------------------------------------------
// Create — the reverse-engineering studio.
//
// Upload → read → refine with the Style Director → PROVE it on three unrelated
// subjects → name it → approve. Nothing becomes a Styleprint until the last
// step: the draft lives in its own table and is never listed, published or
// reachable by anyone else, so "approve before save" is a fact about the data
// and not a flag on a screen.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CATEGORIES, type Category, type FacetDiffLike, type FacetId, type StyleDraft } from "@/lib/image-studio/styleprint/types";
import { PROOF_LABELS, PROOF_SUBJECTS } from "@/lib/image-studio/styleprint/render";
import { filledFacets, specIsUsable } from "@/lib/image-studio/styleprint/spec";
import { imageUrl, refUrl } from "@/lib/image-studio/styleprint/images";
import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Screen } from "./StyleprintApp";
import { Empty, Field, FeatureRail, Lit, ProviderNotice } from "./parts";
import { SpecTable } from "./SpecTable";
import { Icon } from "./icons";

const STEPS = [
  { id: "upload", label: "Upload a reference" },
  { id: "read", label: "Read its look" },
  { id: "refine", label: "Refine with the Director" },
  { id: "proof", label: "Prove it on three subjects" },
  { id: "name", label: "Name it" },
  { id: "share", label: "Private or published" },
  { id: "approve", label: "Approve and save" },
] as const;

async function toDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("That file couldn't be read."));
    reader.readAsDataURL(file);
  });
}

export function CreateView({ api, go, draftId }: { api: StyleprintApi; go: (s: Screen) => void; draftId?: string }) {
  const [draft, setDraft] = useState<StyleDraft | null>(null);
  const [files, setFiles] = useState<{ name: string; dataUrl: string }[]>([]);
  const [hint, setHint] = useState("");
  const [scrubbed, setScrubbed] = useState<string[]>([]);
  const [warning, setWarning] = useState("");
  const [diff, setDiff] = useState<FacetDiffLike[]>([]);
  const [chat, setChat] = useState("");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [editing, setEditing] = useState(false);
  const [proofing, setProofing] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const { draft: loadDraft } = api;
  useEffect(() => {
    if (!draftId) return;
    void loadDraft(draftId).then((out) => {
      if (out) setDraft(out.draft);
    });
  }, [draftId, loadDraft]);

  const step = useMemo(() => {
    if (!draft) return files.length ? "read" : "upload";
    if (!specIsUsable(draft.spec)) return "read";
    if (draft.previews.length >= PROOF_SUBJECTS.length) return draft.name ? "approve" : "name";
    if (draft.chat.length) return "proof";
    return "refine";
  }, [draft, files]);

  const stepIndex = STEPS.findIndex((s) => s.id === step);

  const pick = useCallback(async (list: FileList | null) => {
    if (!list?.length) return;
    const out: { name: string; dataUrl: string }[] = [];
    for (const file of Array.from(list).slice(0, 4)) {
      if (!file.type.startsWith("image/")) continue;
      out.push({ name: file.name, dataUrl: await toDataUrl(file) });
    }
    setFiles((prev) => [...prev, ...out].slice(0, 4));
  }, []);

  const analyse = async () => {
    const out = await api.analyse(files.map((f) => f.dataUrl), hint, draft?.id);
    if (!out) return;
    setDraft(out.draft);
    setScrubbed(out.scrubbed ?? []);
    setWarning(out.warning ?? "");
    setFiles([]);
  };

  const send = async () => {
    if (!draft || !chat.trim()) return;
    const instruction = chat.trim();
    setChat("");
    const out = await api.direct({ draftId: draft.id, instruction });
    if (!out?.draft) return;
    setDraft(out.draft);
    setDiff(out.diff ?? []);
    setWarning(out.warning ?? "");
  };

  const proof = async (n: number) => {
    if (!draft) return;
    setProofing(n);
    const out = await api.generate({ draftId: draft.id, proof: n, settings: { modelId: api.models.find((m) => m.ready)?.id } });
    setProofing(null);
    if (out?.draft) setDraft(out.draft);
  };

  const save = async (field: Partial<StyleDraft>) => {
    if (!draft) return;
    const next = { ...draft, ...field } as StyleDraft;
    setDraft(next);
    await api.saveDraft({ id: draft.id, ...field });
  };

  const approve = async () => {
    if (!draft) return;
    const out = await api.approve({ draftId: draft.id, name: draft.name, description: draft.description, category: draft.category, visibility });
    if (out) go({ at: "style", id: out.style.id });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Create a Styleprint</p>
          <h1 className="h1">Read a picture&rsquo;s look into a style you can reuse</h1>
          <p className="lede">
            Upload something whose look you want. Styleprint reads fourteen characteristics out of it — light, contrast, colour, camera, lens, composition, texture, technique and the
            rest — and writes them as a spec you can apply to any subject. It takes the aesthetics, never the photograph.
          </p>
        </div>
      </div>

      <FeatureRail
        page="create"
        features={[
          { icon: "upload", label: "Upload a reference", line: "Up to four pictures of the same look", onClick: () => input.current?.click() },
          { icon: "wand", label: "Style Director", line: "Change it by saying what you want" },
          { icon: "eye", label: "Proof on three subjects", line: "See it work on something unrelated" },
          { icon: "check", label: "Approve before it saves", line: "Nothing is kept until you say so" },
        ]}
      />

      <ol className="steps" aria-label="Where you are">
        {STEPS.map((s, i) => (
          <li className="step" key={s.id} data-state={i < stepIndex ? "done" : i === stepIndex ? "now" : "next"}>
            <b>{i + 1}</b>
            <span>{s.label}</span>
          </li>
        ))}
      </ol>

      <ProviderNotice me={api.me} />

      {warning ? (
        <div className="notice" data-tone="warn">
          <Icon name="warn" />
          <p>{warning}</p>
        </div>
      ) : null}

      <div className="split-wide">
        <div>
          {/* ----- upload ------------------------------------------------- */}
          <section className="panel">
            <h2 className="h4">1 · The reference</h2>
            <Lit label="reference-drop">
            <button
              type="button"
              className="drop"
              data-primary={files.length ? undefined : ""}
              onClick={() => input.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void pick(e.dataTransfer.files);
              }}
            >
              <Icon name="upload" size={30} />
              <b>Drop a picture here, or choose a file</b>
              <span>JPG, PNG or WebP, up to 12&nbsp;MB. Four at once if they are all the same look.</span>
            </button>
            </Lit>
            <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => void pick(e.target.files)} />

            {files.length ? (
              <>
                <div className="refs">
                  {files.map((f) => (
                    <figure key={f.name}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={f.dataUrl} alt={f.name} />
                      <figcaption>{f.name}</figcaption>
                    </figure>
                  ))}
                </div>
                <Field label="What do you like about it?" hint="optional — it is a hint, not an instruction">
                  <input className="input" value={hint} onChange={(e) => setHint(e.target.value)} placeholder="The hard flash and the shadow on the wall" />
                </Field>
                <button className="btn" data-primary type="button" onClick={() => void analyse()} disabled={api.busy === "analyse"}>
                  <Icon name="spark" />
                  <span>{api.busy === "analyse" ? "Reading the look…" : "Read its look"}</span>
                </button>
              </>
            ) : null}

            {draft?.referenceIds.length ? (
              <>
                <p className="muted" style={{ marginTop: 14 }}>
                  <Icon name="lock" size={14} /> Your reference {draft.referenceIds.length === 1 ? "picture stays" : "pictures stay"} private forever. Publishing a style publishes its
                  spec — never the picture it was read from.
                </p>
                <div className="refs">
                  {draft.referenceIds.map((r) => (
                    <figure key={r}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={refUrl(r, true)} alt="Your reference" />
                      <figcaption>Private</figcaption>
                    </figure>
                  ))}
                </div>
              </>
            ) : null}
          </section>

          {/* ----- the spec ----------------------------------------------- */}
          {draft ? (
            <section className="panel">
              <div className="section-head">
                <h2 className="h4">2 · What it found</h2>
                <div className="row">
                  <span className="tag">
                    {filledFacets(draft.spec).length} of 14 described · v{draft.version}
                  </span>
                  <button type="button" className="btn btn-sm" onClick={() => setEditing((e) => !e)}>
                    <Icon name="wand" size={16} />
                    <span>{editing ? "Done editing" : "Edit by hand"}</span>
                  </button>
                </div>
              </div>

              {scrubbed.length ? (
                <div className="notice">
                  <Icon name="info" />
                  <p>
                    <b>Subject details were taken out.</b> A Styleprint describes a look, not a photograph, so {scrubbed.length === 1 ? "this phrase was" : "these phrases were"}{" "}
                    removed: {scrubbed.map((s) => `“${s}”`).join(", ")}.
                  </p>
                </div>
              ) : null}

              <SpecTable
                spec={draft.spec}
                diff={diff}
                editable={editing}
                onEdit={(facet: FacetId, text) => {
                  const next = { ...draft, spec: { ...draft.spec, facets: { ...draft.spec.facets, [facet]: text } } };
                  setDraft(next);
                }}
              />
              {editing ? (
                <button className="btn" type="button" onClick={() => void save({ spec: draft.spec })}>
                  <Icon name="check" />
                  <span>Save these edits</span>
                </button>
              ) : null}
            </section>
          ) : null}

          {/* ----- the proof ---------------------------------------------- */}
          {draft && specIsUsable(draft.spec) ? (
            <section className="panel">
              <div className="section-head">
                <h2 className="h4">4 · Does it transfer?</h2>
                <p className="muted">Three subjects that have nothing to do with your reference. If the look holds on all three, it is a style and not a copy.</p>
              </div>
              <Lit label="proof-on-three">
              <div className="grid grid-3">
                {PROOF_SUBJECTS.map((subject, n) => {
                  const shot = draft.previews.find((p) => p.subject === subject);
                  return (
                    <figure className="proof" key={subject}>
                      {shot ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={imageUrl(shot.src, { draft: draft.id })} alt={subject} style={{ background: shot.tint }} />
                      ) : proofing === n ? (
                        <div className="shimmer" style={{ aspectRatio: "3 / 4" }} />
                      ) : (
                        <div className="proof-empty">
                          <Icon name="eye" size={26} />
                          <p>{PROOF_LABELS[n]}</p>
                        </div>
                      )}
                      <figcaption>
                        <span>{subject}</span>
                        <button className="btn btn-sm" type="button" onClick={() => void proof(n)} disabled={proofing !== null}>
                          <Icon name="spark" size={16} />
                          <span>{shot ? "Draw again" : proofing === n ? "Drawing…" : "Draw this one"}</span>
                        </button>
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
              </Lit>
            </section>
          ) : null}

          {/* ----- naming and approval ------------------------------------ */}
          {draft && specIsUsable(draft.spec) ? (
            <section className="panel">
              <h2 className="h4">5 · Name it and approve it</h2>
              <Field label="Name" hint="2–4 words is plenty">
                <input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} onBlur={() => void save({ name: draft.name })} placeholder="Direct Flash Night" />
              </Field>
              <Field label="What it does to a picture" hint="one sentence">
                <textarea
                  className="textarea"
                  rows={2}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  onBlur={() => void save({ description: draft.description })}
                  placeholder="Hard on-camera flash at night: blown highlights, a shadow on the wall, everything past two metres in black."
                />
              </Field>
              <Field label="Category">
                <select className="select" value={draft.category} onChange={(e) => void save({ category: e.target.value as Category })}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>

              <div className="choice" role="radiogroup" aria-label="Who can see it">
                <button type="button" className="choice-item" aria-checked={visibility === "private"} role="radio" onClick={() => setVisibility("private")}>
                  <Icon name="lock" />
                  <b>Keep it private</b>
                  <span>Only you. It still works everywhere in the app — generate, mix, remix.</span>
                </button>
                <button type="button" className="choice-item" aria-checked={visibility === "public"} role="radio" onClick={() => setVisibility("public")}>
                  <Icon name="globe" />
                  <b>Publish to Explore</b>
                  <span>Anyone can use it and remix it. Your reference pictures stay private either way.</span>
                </button>
              </div>

              <button className="btn" data-primary type="button" onClick={() => void approve()} disabled={!draft.name.trim() || api.busy === "approve"}>
                <Icon name="check" />
                <span>{api.busy === "approve" ? "Saving…" : `Approve and save${visibility === "public" ? " — published" : " — private"}`}</span>
              </button>
              <p className="muted">
                {draft.previews.length < PROOF_SUBJECTS.length
                  ? `You can save without proofing it, but ${PROOF_SUBJECTS.length - draft.previews.length} of the three test subjects ${
                      PROOF_SUBJECTS.length - draft.previews.length === 1 ? "has" : "have"
                    } not been drawn yet.`
                  : "All three test subjects drew cleanly."}
              </p>
            </section>
          ) : null}
        </div>

        {/* ----- the Director ---------------------------------------------- */}
        <aside>
          <section className="panel panel-sticky">
            <h2 className="h4">3 · Style Director</h2>
            {!draft ? (
              <Empty
                title="The Director edits a style in words — and it can see your picture"
                line="Once a reference has been read, the Director looks at it with you. Ask it “what do you see?”, or say “colder, and lose the flash”, “you missed the grain”, “fill in the fields you left blank” — it changes only the fields you meant, and shows you which ones moved."
                icon="wand"
                primary={false}
              />
            ) : (
              <>
                <div className="chat">
                  {draft.chat.length === 0 ? (
                    <div className="msg" data-role="director">
                      <div className="bubble">
                        <p>
                          I read your reference into {filledFacets(draft.spec).length} of 14 characteristics
                          {draft.referenceIds.length ? ", and I can still see the picture" : ""}. Tell me what to change — the light, the colour, the grain, the framing — or ask me
                          what I see and I will read a field straight off it. I change only the fields you meant, and show you exactly what moved.
                        </p>
                      </div>
                    </div>
                  ) : null}
                  {draft.chat.map((turn, i) => (
                    <div className="msg" data-role={turn.role} key={`${turn.at}-${i}`}>
                      <div className="bubble">
                        <p>{turn.text}</p>
                        {turn.changed?.length ? <p className="changed">Changed: {turn.changed.join(", ")}</p> : null}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="composer">
                  <textarea
                    className="textarea"
                    rows={2}
                    value={chat}
                    onChange={(e) => setChat(e.target.value)}
                    placeholder={draft.referenceIds.length ? "What do you see in my picture? — or: colder, keep the grain" : "Colder, and keep the grain"}
                    aria-label="Tell the Style Director what to change, or ask it about your picture"
                  />
                  <button className="btn" type="button" onClick={() => void send()} disabled={!chat.trim() || api.busy === "direct"}>
                    <Icon name="wand" />
                    <span>{api.busy === "direct" ? "Changing…" : "Change the style"}</span>
                  </button>
                </div>
                {draft.referenceIds.length ? (
                  <p className="muted">
                    <Icon name="eye" size={14} /> Your reference {draft.referenceIds.length === 1 ? "picture is" : "pictures are"} attached to every message, so you can talk about
                    what is actually in {draft.referenceIds.length === 1 ? "it" : "them"}.
                  </p>
                ) : null}
                {draft.history.length ? (
                  <div className="history">
                    <b>Versions</b>
                    {draft.history.slice(0, 5).map((h) => (
                      <p key={`${h.v}-${h.at}`}>
                        v{h.v + 1} · {h.note || "edited"} {h.changed.length ? <i>({h.changed.join(", ")})</i> : null}
                      </p>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
