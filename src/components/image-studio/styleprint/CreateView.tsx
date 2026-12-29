"use client";

// ---------------------------------------------------------------------------
// Create — one chat you talk a style into.
//
// The owner, 26 Dec 2026: *"change the 'create' tab i want it to have my
// universal jarvis chat. i also change it so i can talk to my website about
// the style that i want i can accept or keep talking to the ai in the chat and
// telling what i mean instead."*
//
// What this replaced: seven numbered steps, a drop zone, a separate "what do
// you like about it?" box, a hand-written textarea for the Director and a name
// form at the bottom — four places to type on one screen, which is the
// questionnaire the owner has asked twice to be rid of.
//
// What it is now:
//
//   left   THE conversation, in the one composer every chat here uses
//          (chat-shell/ChatComposer — the same component, the same growing
//          box, the same attach button with WORDS on it, the same brain
//          dropdown as the Generate screen beside it).
//   right  the style itself, filling in as you talk, with Accept on it.
//
// One box decides what a turn means from what it carries, not from a step
// anybody is "on" — src/lib/image-studio/styleprint/createChat.ts, which is
// pure and tested. A picture is read. Words change the style. Words with no
// style yet START one, so a look can be talked into existence with no upload
// at all. And when it asks what to call it, the next thing said is the name.
//
// Accepting is still the only thing that writes a style anyone else could see:
// the draft lives in its own table and is never listed, published or reachable
// until then.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChatComposer } from "@/components/chat-shell/ChatComposer";
import { CATEGORIES, type Category, type FacetDiffLike, type FacetId, type StyleDraft } from "@/lib/image-studio/styleprint/types";
import { PROOF_LABELS, PROOF_SUBJECTS } from "@/lib/image-studio/styleprint/render";
import { acceptIntent, actionFor, busyLine, canAccept, hintFrom } from "@/lib/image-studio/styleprint/createChat";
import { filledFacets, specIsUsable } from "@/lib/image-studio/styleprint/spec";
import { imageUrl, refUrl } from "@/lib/image-studio/styleprint/images";
import { DEFAULT_BRAIN } from "@/lib/image-studio/styleprint/brains";
import { failureLine } from "@/lib/image-studio/styleprint/failureWords";
import { downscaleToDataUrl } from "@/lib/image-studio/media";
import { reportCaught } from "@/lib/site-errors/client";
import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Screen } from "./StyleprintApp";
import { Field, FeatureRail, Lit, ProviderNotice } from "./parts";
import { ModelPicker } from "../../new-jarvis/ModelPicker";
import { SpecTable } from "./SpecTable";
import { Icon } from "./icons";

/** One line of the conversation, as it is drawn. */
interface Msg {
  role: "you" | "ai";
  text: string;
  /** Facets this answer moved, so the chat says what changed without a form. */
  changed?: string[];
  /** Pictures sent on this turn, as data URLs. */
  pics?: string[];
  /** A creative read: the signature traits, shown as chips under the words. */
  traits?: string[];
  /** A failure's way out: the same thing again, with one press. */
  retry?: { label: string; run: () => void };
}

/**
 * The longest side a picture is sent at.
 *
 * 27 Dec 2026: a 5 MB phone photo went to the server whole, was copied several
 * times while it was read, and the Worker was killed for memory — about one
 * read in five. The model only needs to SEE the look; 1600 px is more than it
 * uses, and a picture that size is a few hundred KB.
 */
const SEND_PX = 1600;

const OPENING =
  "Tell me the look you want and I will write it as a style — or drop a picture and I will read one out of it. Say it any way you like: “a 90s disposable camera”, “colder, keep the grain”, “what do you see in my picture?”. Nothing is saved until you accept it.";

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
  const [log, setLog] = useState<Msg[]>([{ role: "ai", text: OPENING }]);
  const [text, setText] = useState("");
  const [pics, setPics] = useState<string[]>([]);
  const [scrubbed, setScrubbed] = useState<string[]>([]);
  const [warning, setWarning] = useState("");
  const [diff, setDiff] = useState<FacetDiffLike[]>([]);
  const [awaitingName, setAwaitingName] = useState(false);
  const [brain, setBrain] = useState(DEFAULT_BRAIN);
  // Public by default: the owner's rule (27 Dec 2026) — a style made here goes to
  // Explore on Accept, and Private is the one deliberate choice, not the default.
  const [visibility, setVisibility] = useState<"private" | "public">("public");
  const [editing, setEditing] = useState(false);
  const [proofing, setProofing] = useState<number | null>(null);
  const [recipe, setRecipe] = useState(false);
  const foot = useRef<HTMLDivElement>(null);

  const { draft: loadDraft } = api;
  useEffect(() => {
    if (!draftId) return;
    void loadDraft(draftId).then((out) => {
      if (!out) return;
      setDraft(out.draft);
      // Coming back to a draft shows the conversation it already had, rather
      // than an empty chat over a half-written style.
      setLog([
        { role: "ai", text: OPENING },
        ...out.draft.chat.map((t) => ({ role: t.role === "user" ? ("you" as const) : ("ai" as const), text: t.text, changed: t.changed })),
      ]);
    });
  }, [draftId, loadDraft]);

  const busy = api.busy === "analyse" || api.busy === "direct" || api.busy === "start" || api.busy === "approve";
  const filled = draft ? filledFacets(draft.spec).length : 0;
  const usable = Boolean(draft && specIsUsable(draft.spec));
  const action = actionFor({ text, pictures: pics.length, hasDraft: Boolean(draft), awaitingName, busy, usable });
  // With no overview the recipe IS the style, so it shows; editing needs it.
  const recipeOpen = recipe || editing || !draft?.spec.overview;

  const say = useCallback((m: Msg) => setLog((prev) => [...prev, m]), []);

  useEffect(() => {
    foot.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [log.length, busy]);

  const attach = useCallback(
    async (files: File[]) => {
      const out: string[] = [];
      const unopened: string[] = [];
      for (const file of files.slice(0, 4)) {
        if (!file.type.startsWith("image/")) continue;
        try {
          out.push(await downscaleToDataUrl(file, SEND_PX, 0.86));
        } catch {
          // Some formats (HEIC from an iPhone, in most browsers) cannot be
          // opened here. A small file is still fine to send as it is; a big
          // one is not, and sending it is how a read gets killed.
          if (file.size <= 1.5 * 1024 * 1024) {
            try {
              out.push(await toDataUrl(file));
              continue;
            } catch (err) {
              reportCaught(err, "styleprint/create-attach");
            }
          }
          unopened.push(file.name || "that picture");
        }
      }
      if (out.length) setPics((prev) => [...prev, ...out].slice(0, 4));
      if (unopened.length) {
        say({
          role: "ai",
          text: `I couldn't open ${unopened.join(", ")} here — this browser can't read that picture format (an iPhone HEIC, usually). Save or export it as a JPG or PNG, or take a screenshot of it, and add that instead.`,
        });
      }
    },
    [say],
  );

  /**
   * A failure, said properly: the reason in words, what is still safe, a
   * button to try again, and a line in the error log so nobody has to ask what
   * broke. (27 Dec 2026: the old line was "That didn't go through." — a read
   * had been killed on the server and the screen knew nothing of it.)
   */
  const failed = (what: "read" | "change" | "save" | "start", where: string, retry?: () => void) => {
    const reason = api.lastError();
    reportCaught(new Error(reason || "no reason given"), `styleprint/create-${where}`);
    say({
      role: "ai",
      text: failureLine(reason, what) + (what === "read" ? " You can also just tell me the look in words." : ""),
      retry: retry ? { label: "Try again", run: retry } : undefined,
    });
  };

  const readPictures = async (sent: string[], said: string) => {
    const out = await api.analyse(sent, hintFrom(said), draft?.id, brain);
    if (!out) {
      failed("read", "read", () => void readPictures(sent, said));
      return;
    }
    setDraft(out.draft);
    setScrubbed(out.scrubbed ?? []);
    setWarning(out.warning ?? "");
    setDiff([]);
    const n = filledFacets(out.draft.spec).length;
    const ov = out.draft.spec.overview;
    say(
      out.warning
        ? { role: "ai", text: `${out.warning} Ask me what I can see and I will read the rest off the picture with you.`, retry: { label: "Read it again", run: () => void readPictures(sent, said) } }
        : ov
          ? {
              // The creative read leads: the name and what makes the look
              // itself. The fourteen-field recipe is on the card beside it.
              role: "ai",
              text: `${out.draft.name || "This look"}${ov.subtitle ? ` — ${ov.subtitle}` : ""}. ${ov.description} Keep what you love and tell me what to push — or accept it as it is.`,
              traits: ov.traits,
            }
          : { role: "ai", text: `I read it into ${n} of 14 characteristics, and I can still see the picture. Tell me what to change, or ask me what I see.` },
    );
  };

  const changeStyle = async (target: StyleDraft, said: string) => {
    const out = await api.direct({ draftId: target.id, instruction: said, brain });
    if (!out) {
      failed("change", "change", () => void changeStyle(target, said));
      return;
    }
    if (out.draft) setDraft(out.draft);
    setDiff(out.diff ?? []);
    setWarning(out.warning ?? "");
    say({ role: "ai", text: out.reply, changed: out.changed });
  };

  const send = async () => {
    const said = text.trim();
    if (action === "nothing") return;
    setText("");

    if (action === "read") {
      const sent = pics;
      setPics([]);
      say({ role: "you", text: said || "Read this picture.", pics: sent });
      await readPictures(sent, said);
      return;
    }

    if (action === "name") {
      setAwaitingName(false);
      say({ role: "you", text: said });
      const saved = await api.saveDraft({ id: draft!.id, name: said });
      const named = saved?.draft ?? ({ ...draft!, name: said } as StyleDraft);
      setDraft(named);
      const out = await api.approve({ draftId: named.id, name: said, description: named.description, category: named.category, visibility });
      if (out) landed(out.style.id, visibility);
      else failed("save", "save", () => void accept());
      return;
    }

    say({ role: "you", text: said });

    if (action === "accept") {
      // "save it", "perfect, make it public", "save it as Lunar Fable" — the
      // yes is said in the chat, where the style was talked into being.
      const intent = acceptIntent(said) ?? {};
      if (intent.visibility) setVisibility(intent.visibility);
      await accept(intent);
      return;
    }

    let target = draft;
    if (action === "start") {
      // A style talked into being, with no picture: the screen used to be
      // unusable until something was uploaded.
      const started = await api.startDraft({});
      if (!started) {
        failed("start", "start", () => void send());
        return;
      }
      target = started.draft;
      setDraft(started.draft);
    }
    if (!target) return;
    await changeStyle(target, said);
  };

  // A published style lands where it was published to: Explore, with a line
  // saying so. Only a private one opens its own page, because Explore will not
  // list it and "where did it go" is exactly the question that raised this.
  const landed = (id: string, as: "private" | "public") => go(as === "public" ? { at: "explore", published: id } : { at: "style", id });

  const accept = async (asked: { name?: string; visibility?: "private" | "public" } = {}) => {
    if (!draft || !usable) return;
    const as = asked.visibility ?? visibility;
    let current = draft;
    if (asked.name) {
      const saved = await api.saveDraft({ id: draft.id, name: asked.name });
      current = saved?.draft ?? ({ ...draft, name: asked.name } as StyleDraft);
      setDraft(current);
    }
    if (!current.name.trim()) {
      setAwaitingName(true);
      say({ role: "ai", text: "Good. What should I call it? Two to four words is plenty — the next thing you say becomes its name and I will save it." });
      return;
    }
    const out = await api.approve({ draftId: current.id, name: current.name, description: current.description, category: current.category, visibility: as });
    if (out) {
      landed(out.style.id, as);
      return;
    }
    // A save that failed used to leave the button sitting there with no word
    // of what happened. The style is untouched, so say so and offer the retry.
    failed("save", "save", () => void accept(asked));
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
    setDraft({ ...draft, ...field } as StyleDraft);
    await api.saveDraft({ id: draft.id, ...field });
  };

  const placeholder = useMemo(() => {
    if (awaitingName) return "Its name — “Direct Flash Night”";
    if (!draft) return "The look you want — “a 90s disposable camera at a house party”";
    if (usable) return "Colder, keep the grain — or “save it” when it's right";
    return draft.referenceIds.length ? "What do you see in my picture? — or: colder, keep the grain" : "Colder, and keep the grain";
  }, [awaitingName, draft, usable]);

  const lastAi = (() => {
    for (let i = log.length - 1; i >= 0; i -= 1) if (log[i].role === "ai") return i;
    return -1;
  })();

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Create a Styleprint</p>
          <h1 className="h1">Talk a look into a style you can reuse</h1>
          <p className="lede">
            Say the look you want, or drop a picture and have it read. Styleprint writes fourteen characteristics — light, contrast, colour, camera, lens, composition, texture,
            technique and the rest — and you keep talking until they are right. It takes the aesthetics, never the photograph.
          </p>
        </div>
      </div>

      <FeatureRail
        page="create"
        features={[
          { icon: "wand", label: "Say what you want", line: "A picture is optional — words are enough" },
          { icon: "eye", label: "Ask what it sees", line: "Your picture rides on every message" },
          { icon: "check", label: "Accept when it's right", line: "Or keep talking — nothing saves until you do" },
          { icon: "spark", label: "Prove it on three subjects", line: "See it work on something unrelated" },
        ]}
      />

      <ProviderNotice me={api.me} />

      {warning ? (
        <div className="notice" data-tone="warn">
          <Icon name="warn" />
          <p>{warning}</p>
        </div>
      ) : null}

      <div className="split split-wide">
        {/* ----- the conversation ------------------------------------------ */}
        <div>
          <section className="panel">
            <Lit label="style-chat">
              <div className="chat" aria-live="polite">
                {log.map((m, i) => (
                  <div className={`msg msg-${m.role === "you" ? "you" : "ai"}`} key={`${i}-${m.text.slice(0, 18)}`}>
                    <i aria-hidden>{m.role === "you" ? "You" : "S"}</i>
                    <div className="bubble">
                      {m.pics?.length ? (
                        <div className="refs">
                          {m.pics.map((src, n) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={n} src={src} alt="What you sent" />
                          ))}
                        </div>
                      ) : null}
                      <p>{m.text}</p>
                      {m.traits?.length ? (
                        <ul className="sig-traits">
                          {m.traits.map((t) => (
                            <li key={t}>{t}</li>
                          ))}
                        </ul>
                      ) : null}
                      {m.changed?.length ? <p className="changed">Changed: {m.changed.join(", ")}</p> : null}
                      {m.retry && i === lastAi && !busy ? (
                        <div className="accept-row" data-component="retry-in-answer">
                          <button className="btn" data-primary type="button" onClick={m.retry.run}>
                            <Icon name="spark" />
                            <span>{m.retry.label}</span>
                          </button>
                        </div>
                      ) : null}
                      {m.role === "ai" && i === lastAi && usable && !awaitingName ? (
                        <div className="accept-row" data-component="accept-in-answer">
                          <button className="btn" data-primary type="button" onClick={() => void accept()} disabled={api.busy === "approve"}>
                            <Icon name="check" />
                            <span>
                              {api.busy === "approve"
                                ? "Saving…"
                                : draft?.name.trim()
                                  ? `Accept — ${visibility === "public" ? "publish" : "save"} ${draft.name.trim()}`
                                  : "Accept this style"}
                            </span>
                          </button>
                          <div className="seg" role="radiogroup" aria-label="Who can use it">
                            <button type="button" role="radio" aria-checked={visibility === "private"} onClick={() => setVisibility("private")}>
                              <Icon name="lock" size={14} /> Private
                            </button>
                            <button type="button" role="radio" aria-checked={visibility === "public"} onClick={() => setVisibility("public")}>
                              <Icon name="globe" size={14} /> Public — in Explore
                            </button>
                          </div>
                          <span className="muted">or just say “save it” — or keep talking. Nothing is kept until you accept.</span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
                {busy ? (
                  <div className="msg msg-ai">
                    <i aria-hidden>S</i>
                    <div className="bubble">
                      <p className="muted">{busyLine(api.busy === "approve" ? "accept" : action === "nothing" ? (api.busy === "analyse" ? "read" : "change") : action)}</p>
                    </div>
                  </div>
                ) : null}
                <div ref={foot} />
              </div>
            </Lit>

            <ChatComposer
              value={text}
              onChange={setText}
              onSend={() => void send()}
              busy={busy}
              placeholder={placeholder}
              label="Tell it the look you want"
              sendLabel={awaitingName ? "Name it" : action === "accept" ? "Save it" : "Send"}
              attachLabel="Add a picture to read"
              attachments={pics}
              onAttach={(files) => void attach(files)}
              onRemoveAttachment={(n) => setPics(pics.filter((_, i) => i !== n))}
              maxAttachments={4}
              accept="image/*"
              layout="clear"
              clear={{ ask: "Say the look you want", askHint: "a picture is optional", settings: "Brain", settingsHint: "free unless you change it" }}
              controls={<ModelPicker value={brain} onChange={setBrain} up triggerLabel="Brain" />}
            />

            {draft?.referenceIds.length ? (
              <p className="muted" style={{ marginTop: 12 }}>
                <Icon name="lock" size={14} /> Your reference {draft.referenceIds.length === 1 ? "picture stays" : "pictures stay"} private forever, and {draft.referenceIds.length === 1 ? "is" : "are"}{" "}
                attached to every message so you can talk about what is actually in {draft.referenceIds.length === 1 ? "it" : "them"}. Publishing a style publishes its spec — never
                the picture it was read from.
              </p>
            ) : null}
          </section>

          {/* ----- the proof ---------------------------------------------- */}
          {usable && draft ? (
            <section className="panel">
              <div className="section-head">
                <h2 className="h4">Does it transfer?</h2>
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
        </div>

        {/* ----- the style, as it stands ------------------------------------ */}
        <aside>
          <section className="panel panel-sticky">
            <div className="section-head">
              <h2 className="h4">The style, right now</h2>
              {draft ? (
                <div className="row">
                  <span className="tag">
                    {filled} of 14 described · v{draft.version}
                  </span>
                  <button type="button" className="btn btn-sm" onClick={() => setEditing((e) => !e)}>
                    <Icon name="wand" size={16} />
                    <span>{editing ? "Done editing" : "Edit by hand"}</span>
                  </button>
                </div>
              ) : null}
            </div>

            {!draft ? (
              <p className="muted">
                Nothing yet. Say the look you want in the chat — or drop a picture there and it will be read. The fourteen characteristics appear here as they are written, and this
                is where you accept them.
              </p>
            ) : (
              <>
                {scrubbed.length ? (
                  <div className="notice">
                    <Icon name="info" />
                    <p>
                      <b>Subject details were taken out.</b> A Styleprint describes a look, not a photograph, so {scrubbed.length === 1 ? "this phrase was" : "these phrases were"}{" "}
                      removed: {scrubbed.map((s) => `“${s}”`).join(", ")}.
                    </p>
                  </div>
                ) : null}

                {draft.spec.overview ? (
                  <Lit label="style-overview">
                    <div className="sig-overview">
                      {draft.spec.overview.subtitle ? <p className="kicker">{draft.spec.overview.subtitle}</p> : null}
                      <h3 className="sig-name">{draft.name || "Unnamed look"}</h3>
                      <p className="sig-text">{draft.spec.overview.description}</p>
                      {draft.spec.overview.keywords?.length ? (
                        <ul className="sig-keywords" aria-label="What this style is, in artistic terms">
                          {draft.spec.overview.keywords.map((k) => (
                            <li key={k}>{k}</li>
                          ))}
                        </ul>
                      ) : null}
                      {/* The deliverable (28 Dec 2026): the Styleprint is a
                          reusable creative prompt, so it is the thing on
                          screen. The fourteen characteristics stay underneath,
                          behind the toggle, as the analysis that produced it. */}
                      {draft.spec.overview.prompt ? (
                        <div className="sig-prompt">
                          <p className="kicker">The prompt — point it at anything</p>
                          <p className="sig-prompt-text">{draft.spec.overview.prompt}</p>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => void navigator.clipboard?.writeText(draft.spec.overview?.prompt ?? "")}
                          >
                            <Icon name="copy" size={16} />
                            <span>Copy the prompt</span>
                          </button>
                        </div>
                      ) : null}
                      {draft.spec.overview.traits.length ? (
                        <ul className="sig-traits" aria-label="Signature characteristics">
                          {draft.spec.overview.traits.map((t) => (
                            <li key={t}>{t}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </Lit>
                ) : null}

                {/* The recipe the image model follows. Open by itself when there
                    is no overview to read yet, or when editing by hand. */}
                <button type="button" className="btn btn-sm sig-recipe-toggle" onClick={() => setRecipe((r) => !r)} aria-expanded={recipeOpen}>
                  <Icon name={recipeOpen ? "eye" : "wand"} size={16} />
                  <span>{recipeOpen ? "Hide the recipe" : `How it was read — ${filled} of 14 characteristics underneath the prompt`}</span>
                </button>
                {recipeOpen ? (
                  <SpecTable
                    spec={draft.spec}
                    diff={diff}
                    editable={editing}
                    onEdit={(facet: FacetId, value) => setDraft({ ...draft, spec: { ...draft.spec, facets: { ...draft.spec.facets, [facet]: value } } })}
                  />
                ) : null}
                {editing ? (
                  <button className="btn" type="button" onClick={() => void save({ spec: draft.spec })}>
                    <Icon name="check" />
                    <span>Save these edits</span>
                  </button>
                ) : null}

                {draft.referenceIds.length ? (
                  <div className="refs">
                    {draft.referenceIds.map((r) => (
                      <figure key={r}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={refUrl(r, true)} alt="Your reference" />
                        <figcaption>Private</figcaption>
                      </figure>
                    ))}
                  </div>
                ) : null}

                <Field label="Name" hint="or let it ask you when you accept">
                  <input
                    className="input"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    onBlur={() => void save({ name: draft.name })}
                    placeholder="Direct Flash Night"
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
                    <span>Only you. It still works everywhere — generate, mix, remix.</span>
                  </button>
                  <button type="button" className="choice-item" aria-checked={visibility === "public"} role="radio" onClick={() => setVisibility("public")}>
                    <Icon name="globe" />
                    <b>Publish to Explore</b>
                    <span>Anyone can use it and remix it. Your reference pictures stay private either way.</span>
                  </button>
                </div>

                {/* A disabled button with no reason beside it is a dead end, so a
                    style that is not describable enough yet SAYS so instead of
                    greying out and leaving the person guessing. */}
                {usable ? (
                  <button className="btn" data-primary type="button" onClick={() => void accept()} disabled={api.busy === "approve"}>
                    <Icon name="check" />
                    <span>{api.busy === "approve" ? "Saving…" : visibility === "public" ? "Accept and publish to Explore" : "Accept and keep it private"}</span>
                  </button>
                ) : (
                  <p className="muted">
                    <Icon name="info" size={14} /> Not enough described to save yet — {filled} of 14. Tell it more in the chat, or drop a picture there and it will read the rest.
                  </p>
                )}
                <p className="muted">
                  {draft.previews.length < PROOF_SUBJECTS.length
                    ? `You can save without proofing it, but ${PROOF_SUBJECTS.length - draft.previews.length} of the three test subjects ${
                        PROOF_SUBJECTS.length - draft.previews.length === 1 ? "has" : "have"
                      } not been drawn yet.`
                    : "All three test subjects drew cleanly."}
                </p>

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
