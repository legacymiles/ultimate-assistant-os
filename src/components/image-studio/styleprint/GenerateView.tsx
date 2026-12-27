"use client";

// ---------------------------------------------------------------------------
// The generation workspace — a CHAT, not a form.
//
// The owner, 17 Dec 2026: *"the page is like i am filling out a quesiionare
// form instead of a prompt … it is a minimal chat interface where users can
// add images and then u see the image. as u type the chatbar gets bigger …
// there is pretty much 1 way this jarvis chat harness should look."*
//
// What this page used to be: a pinned 530px style card, a chat panel, then
// "The subject" textarea, a Model radio group, a Shape select, a How-many
// select, a negative-prompt input, a file input and a Generate button, each in
// its own labelled row — eight controls stacked down the page before anything
// could happen, with the results in a second column.
//
// What it is now, and what every other chat in the hub should become:
//
//   a slim style chip   — what you are drawing in, 44px tall, scrolling away
//                         with the page. It was sticky and half a screen tall,
//                         which is how it ended up "taking up the page even as
//                         i scroll".
//   one thread          — what you said, what the agent said, and the pictures
//                         themselves, in the order they happened.
//   one composer        — src/components/chat-shell/ChatComposer: a box that
//                         grows as you type, pictures you can see before you
//                         send them, and ONE dock row holding the model
//                         pickers, the shape and the count as chips.
//
// The brain picker is the hub's own <ModelPicker>, reading the one universal
// list in src/lib/new-jarvis/chatModels.ts — so a model the owner adds there
// shows up here, which is the whole point of the complaint that started this.
//
// Sending draws. Attach a picture and the agent reads it into a subject first,
// then draws that; "Write it for me" runs the agent on its own so the words
// can be edited before anything is spent.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import type { Generation, StyleDraft, StyleSpec, Styleprint, StyleprintPreview } from "@/lib/image-studio/styleprint/types";
import { summarise } from "@/lib/image-studio/styleprint/spec";
import { imageUrl } from "@/lib/image-studio/styleprint/images";
import { downscaleToDataUrl } from "@/lib/image-studio/media";
import { DEFAULT_BRAIN, brainCosts, localModelName } from "@/lib/image-studio/styleprint/brains";
import type { DrawerState } from "@/lib/image-studio/styleprint/localDraw";
import { drawOnMyPc, probeAnyDrawer } from "@/lib/images/pcDraw";
import { EngineSwitch } from "../EngineSwitch";
import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import { ModelPicker } from "@/components/new-jarvis/ModelPicker";
import { ChatComposer } from "@/components/chat-shell/ChatComposer";
import { askLocal } from "@/lib/new-jarvis/localLlm";
import type { Screen } from "./StyleprintApp";
import { FeatureRail, ProviderNotice } from "./parts";
import { Icon } from "./icons";
import { lookFor, seedOf, Swatch } from "./Swatch";

type Shot = Generation["images"][number] & { generationId?: string };

/**
 * The look this chat is drawing in — a saved Styleprint, or a Mixer draft.
 *
 * Both reach the same chat bar on purpose (owner, 17 Dec 2026: *"there should
 * only be 1 place to enter a prompt. no questionarre."*). The Mixer used to
 * carry its own "A picture of…" field and its own Draw button, which was a
 * second prompt box with none of the chat's attachments, model picker or
 * thread. Now it links here and this screen knows how to draw a draft.
 */
interface Drawable {
  id: string;
  name: string;
  description: string;
  category: string;
  spec: StyleSpec;
  version: number;
  cover?: StyleprintPreview;
  look?: string;
  /** False for a Mixer draft: it has no public page to link to yet. */
  saved: boolean;
}

const fromStyle = (s: Styleprint): Drawable => ({
  id: s.id,
  name: s.name,
  description: s.description,
  category: s.category,
  spec: s.spec,
  version: s.version,
  cover: s.examples?.[0] ?? s.previews?.[0],
  look: s.look,
  saved: true,
});

const fromDraft = (d: StyleDraft): Drawable => ({
  id: d.id,
  name: d.name || "Your mix",
  description: d.description,
  category: d.category,
  spec: d.spec,
  version: d.version,
  cover: d.previews?.[0],
  saved: false,
});

type Turn =
  | { kind: "you"; text: string; shots: string[] }
  | { kind: "agent"; text: string }
  | { kind: "picture"; shot: Shot; lane: string }
  | { kind: "trouble"; text: string };

const MAX_SHOTS = 3;

async function toDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("That file couldn't be read."));
    reader.readAsDataURL(file);
  });
}

/** One compact dropdown for the dock: a label and a value, not a labelled row. */
function Chip({ title, value, onChange, options }: { title: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  // The title is printed above the control, not hidden: a setting nobody can
  // name is the one they never change, and the Clear look labels every one.
  return (
    <span className="sp-field">
      <span className="sp-field-label">{title}</span>
      <label className="sp-chip" title={title}>
        <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={title}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    </span>
  );
}

export function GenerateView({ api, go, id, draft = false }: { api: StyleprintApi; go: (s: Screen) => void; id: string; draft?: boolean }) {
  const [style, setStyle] = useState<Drawable | null>(null);
  const [thread, setThread] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [shots, setShots] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [modelId, setModelId] = useState("");
  const [brain, setBrain] = useState(DEFAULT_BRAIN);
  const [aspect, setAspect] = useState("");
  const [count, setCount] = useState(1);
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  const [sent, setSent] = useState<{ blocks: { label: string; text: string }[]; negative: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const { detail, draft: loadDraft } = api;
  useEffect(() => {
    setStyle(null);
    if (draft) void loadDraft(id).then((out) => out && setStyle(fromDraft(out.draft)));
    else void detail(id).then((out) => out && setStyle(fromStyle(out.style)));
  }, [id, draft, detail, loadDraft]);

  // Ask the owner's own card whether it is awake. This is what decides whether
  // anything can be drawn at all on the live site, so it is asked on arrival
  // and the answer is shown rather than discovered by pressing a dead button.
  useEffect(() => {
    void probeAnyDrawer().then(setDrawer);
  }, []);

  const model = useMemo(() => api.models.find((m) => m.id === modelId) ?? api.models.find((m) => m.ready) ?? api.models[0] ?? null, [api.models, modelId]);

  useEffect(() => {
    if (model && !aspect) setAspect(model.ratios[0]);
    if (model && count > model.maxCount) setCount(model.maxCount);
  }, [model, aspect, count]);

  const push = (t: Turn) => setThread((all) => [...all, t]);

  useEffect(() => {
    requestAnimationFrame(() => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" }));
  }, [thread.length, busy]);

  const attach = async (files: File[]) => {
    const taken: string[] = [];
    for (const f of files) {
      if (f.size > 4_000_000) {
        push({ kind: "trouble", text: `${f.name} is over 4 MB, so it was left out. A screenshot or a smaller export works.` });
        continue;
      }
      try {
        // Shrunk first: a 5 MB phone photo sent whole is what got a Worker
        // killed for memory on 27 Dec 2026. 1600 px is more than a model uses.
        taken.push(await downscaleToDataUrl(f, 1600, 0.86).catch(() => toDataUrl(f)));
      } catch {
        push({ kind: "trouble", text: `${f.name} couldn't be read — save it as a JPG or PNG and add that instead.` });
      }
    }
    if (taken.length) setShots((s) => [...s, ...taken].slice(0, MAX_SHOTS));
  };

  /** The agent turns loose words (and any attached photo) into a real subject. */
  const askAgent = async (said: string, pics: string[]): Promise<string> => {
    if (!style) return said;
    // A Mixer draft has no public page for the agent to be briefed on, so the
    // words go through exactly as typed rather than failing with a reason
    // nobody can act on.
    if (draft) return said;
    setBusy("Reading what you want…");
    const past = thread.filter((t) => t.kind === "you" || t.kind === "agent").slice(-8).map((t) => ({ role: t.kind === "you" ? ("user" as const) : ("agent" as const), text: t.kind === "you" || t.kind === "agent" ? t.text : "" }));

    // A Bionic model lives on 127.0.0.1 and the brief route runs on Cloudflare,
    // so the TAB asks it, exactly as the tab draws the picture. Bionic's models
    // are text-only, so a picture attached with one picked still reaches the
    // DRAWER as a reference -- it just is not described first.
    const onOwnGpu = localModelName(brain);
    if (onOwnGpu) {
      try {
        const answer = await askLocal({
          model: onOwnGpu,
          messages: [
            { role: "system", content: "You turn a few words into ONE vivid sentence naming what a picture should show: the subject, what they are doing, and where. Name every person, animal and object the person asked for. Reply with that sentence and nothing else." },
            { role: "user", content: said || "Describe a simple, ordinary subject for a picture." },
          ],
        });
        const line = answer.text.trim().split("\n").filter(Boolean).pop() || "";
        if (line) {
          push({ kind: "agent", text: line });
          return line;
        }
      } catch (err) {
        push({ kind: "trouble", text: err instanceof Error ? err.message : "Bionic didn't answer. Your own words are being used as the subject." });
      }
      return said;
    }

    const out = await api.brief({ styleprintId: style.id, message: said || "Make something from the picture I attached.", past, images: pics, brain });
    if (!out) {
      push({ kind: "trouble", text: "The agent didn't answer. Nothing was spent — your own words are being used as the subject." });
      return said;
    }
    push({ kind: "agent", text: out.reply });
    return out.subject || said;
  };

  /**
   * One picture, end to end.
   *
   * The free lane lives on the owner's own card and only this TAB can reach
   * it, so a local draw is: ask the server what to draw, draw it here, hand
   * the bytes back to be stored. Anything else is one call as before.
   */
  const drawOne = async (subject: string, variant: number, refs: string[] = []): Promise<boolean> => {
    if (!style || !model) return false;
    const live = await probeAnyDrawer(variant === 0);
    setDrawer(live);
    const base = {
      ...(draft ? { draftId: style.id } : { styleprintId: style.id }),
      prompt: subject,
      variant,
      localReady: live.up ? 1 : 0,
      // Telling the route a reference is attached changes the PROMPT it writes:
      // render() adds "keep the subject's identity and the composition it
      // shows". That line has existed all along behind `hasReference` and was
      // never once switched on, because this field was never sent.
      ...(refs[0] ? { reference: refs[0] } : {}),
      settings: { modelId: model.id, aspect, count: 1, negative: "" },
    };

    if (live.up) {
      const plan = await api.planDraw(base);
      if (!plan) return false;
      if (plan.model.lane === "local") {
        setBusy(`Drawing on your card${count > 1 ? ` — ${variant + 1} of ${count}` : ""}…`);
        let drawn: { image: string; label: string };
        try {
          // gflow (Nano Banana) first, Flux 2 Klein for a draw that carries a
          // photo or when gflow can't answer -- see src/lib/images/pcDraw.ts.
          const out = await drawOnMyPc({ prompt: plan.prompt.prompt, negative: plan.draw.negative, width: plan.draw.width, height: plan.draw.height, seed: plan.draw.seed, refs });
          if (!out) throw new Error(live.why || "The drawer on your PC isn't answering.");
          drawn = out;
          if (out.note) push({ kind: "agent", text: out.note });
        } catch (err) {
          push({ kind: "trouble", text: err instanceof Error ? err.message : "The picture couldn't be drawn." });
          return false;
        }
        setBusy("Keeping it…");
        const kept = await api.generate({ ...base, image: drawn.image, drawnBy: drawn.label });
        if (!kept) return false;
        setSent(kept.prompt);
        push({ kind: "picture", shot: { ...kept.image, generationId: kept.generation?.id }, lane: kept.lane });
        return true;
      }
    }

    setBusy(`Drawing${count > 1 ? ` — ${variant + 1} of ${count}` : ""}…`);
    const out = await api.generate(base);
    if (!out) return false;
    setSent(out.prompt);
    push({ kind: "picture", shot: { ...out.image, generationId: out.generation?.id }, lane: out.lane });
    if (out.note) push({ kind: "agent", text: out.note });
    return true;
  };

  const send = async () => {
    const said = text.trim();
    const pics = shots;
    if ((!said && !pics.length) || busy || !style) return;
    setText("");
    setShots([]);
    push({ kind: "you", text: said || "This, in this style.", shots: pics });

    // What gets drawn, and from what.
    //
    // The attached pictures now go to the DRAWER as references (see drawOne),
    // which is what carries a likeness. The reader is only asked to fill in a
    // subject when the person gave no words of their own -- it used to run
    // whenever a picture was attached and its answer REPLACED what they typed,
    // so "a man walking with a monkey" plus a photo came back as the reader's
    // description of the photo, with no monkey anywhere in it.
    const subject = said || (pics.length ? await askAgent("", pics) : "");
    if (!subject) {
      setBusy("");
      return;
    }
    for (let n = 0; n < count; n += 1) {
      const ok = await drawOne(subject, n, pics);
      if (!ok) break;
    }
    setBusy("");
  };

  const writeItForMe = async () => {
    if (busy || !style) return;
    const subject = await askAgent(text.trim(), shots);
    setBusy("");
    if (subject) setText(subject);
  };

  if (!style) {
    return (
      <div className="panel">
        <div className="shimmer" style={{ height: 240 }} />
      </div>
    );
  }

  const cover = style.cover;
  const costs = brainCosts(brain);
  const blocked = !model?.ready && !drawer?.up;

  return (
    <>
      {/* The style you are drawing in: a chip, not a poster. It scrolls away
          with everything else — it used to be sticky and half the viewport. */}
      <div className="sp-stylebar">
        <button
          type="button"
          className="sp-stylebar-id"
          onClick={() => go(style.saved ? { at: "style", id: style.id } : { at: "mixer", seed: style.id })}
          title={style.saved ? "See the full spec" : "Back to the Mixer"}
        >
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl(cover.src, draft ? { draft: style.id } : { style: style.id })} alt="" style={{ background: cover.tint }} />
          ) : (
            <Swatch look={lookFor(style)} seed={seedOf(style.id)} className="sw-chip" />
          )}
          <span>
            <b>{style.name}</b>
            <small>v{style.version} · {style.description || summarise(style.spec)}</small>
          </span>
        </button>
        <div className="sp-stylebar-do">
          <button className="btn btn-sm" type="button" onClick={() => go({ at: "explore" })}>
            <Icon name="explore" size={16} />
            <span>Different style</span>
          </button>
          <button className="btn btn-sm" type="button" onClick={() => go({ at: "mixer", seed: style.id })}>
            <Icon name="mixer" size={16} />
            <span>Mix</span>
          </button>
        </div>
      </div>

      <FeatureRail
        page="generate"
        features={[
          { icon: "spark", label: "Say it, get it", line: "Type what you want and press send — the style does the look" },
          { icon: "upload", label: "Add a picture", line: "Attach a photo and it draws what is in it, in this style" },
          { icon: "eye", label: "See what gets sent", line: "The exact prompt, under the thread" },
          { icon: "history", label: "History", line: "Every picture, re-runnable", onClick: () => go({ at: "history" }) },
        ]}
      />

      <ProviderNotice me={api.me} />

      {/* The one honest line about whether anything can be drawn at all. This
          page used to fail at the button with a 503 and no explanation. */}
      {blocked ? (
        <div className="notice">
          <Icon name="warn" />
          <p>{drawer?.why || model?.why || "Nothing can draw right now."}</p>
        </div>
      ) : null}

      <section className="panel sp-chat">
        <div className="sp-thread" ref={box}>
          {!thread.length ? (
            <div className="sp-welcome">
              <Icon name="spark" size={22} />
              <p>
                Say what you want a picture of — <b>&ldquo;my dog on a skateboard&rdquo;</b> — and press send. Or attach a photo and say &ldquo;this&rdquo;, and it draws what is in
                it. <b>{style.name}</b> decides the light, the lens, the colour and the grain; you decide what is in the frame.
              </p>
            </div>
          ) : null}

          {thread.map((t, i) => {
            if (t.kind === "you") {
              return (
                <div className="sp-turn sp-you" key={i}>
                  {t.shots.length ? (
                    <span className="sp-turn-shots">
                      {t.shots.map((src, n) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={n} src={src} alt="" />
                      ))}
                    </span>
                  ) : null}
                  <p>{t.text}</p>
                </div>
              );
            }
            if (t.kind === "agent") {
              return (
                <div className="sp-turn sp-agent" key={i}>
                  <p>{t.text}</p>
                </div>
              );
            }
            if (t.kind === "trouble") {
              return (
                <div className="sp-turn sp-trouble" key={i}>
                  <p>
                    <Icon name="warn" size={14} /> {t.text}
                  </p>
                </div>
              );
            }
            return (
              <figure className="sp-made" key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={t.shot.generationId ? imageUrl(t.shot.src, { generation: t.shot.generationId }) : imageUrl(t.shot.src, draft ? { draft: style.id } : { style: style.id })}
                  alt={t.shot.subject}
                  style={{ background: t.shot.tint }}
                />
                <figcaption>{t.lane}</figcaption>
              </figure>
            );
          })}

          {busy ? (
            <div className="sp-turn sp-agent is-thinking">
              <p>{busy}</p>
            </div>
          ) : null}
        </div>

        <ChatComposer
          value={text}
          onChange={setText}
          onSend={() => void send()}
          busy={Boolean(busy)}
          attachLabel="Add a photo to work from"
          attachments={shots}
          onAttach={(files) => void attach(files)}
          onRemoveAttachment={(n) => setShots(shots.filter((_, i) => i !== n))}
          maxAttachments={MAX_SHOTS}
          placeholder={`What should ${style.name} draw? A woman stepping out of a taxi outside a chip shop…`}
          label={`What should ${style.name} draw?`}
          sendLabel="Generate"
          layout="clear"
          clear={{
            ask: "Say what you want a picture of",
            askHint: `${style.name} does the look`,
            settings: "Settings",
            settingsHint: "Fine as they are",
          }}
          controls={
            <div className="sp-dock">
              {/* NOT cloudOnly. That flag is for a surface the SERVER runs, and it is
                  what hid the owner's two Bionic models after they asked for
                  them twice. This page is different: a local pick is answered
                  in the tab through the PC bridge (askAgent), exactly as the
                  free draw happens in the tab. */}
              <ModelPicker value={brain} onChange={setBrain} up triggerLabel="Brain" />
              <EngineSwitch />
              {api.models.length > 1 ? (
                <Chip
                  title="Which model draws it"
                  value={model?.id ?? ""}
                  onChange={setModelId}
                  options={api.models.map((m) => ({ value: m.id, label: (m.lane === "local" ? "Free on your PC" : m.name) + (m.ready || (m.lane === "local" && drawer?.up) ? "" : " (off)") }))}
                />
              ) : null}
              {model ? <Chip title="Shape" value={aspect} onChange={setAspect} options={model.ratios.map((r) => ({ value: r, label: r }))} /> : null}
              {model ? (
                <Chip
                  title="How many"
                  value={String(count)}
                  onChange={(v) => setCount(Number(v))}
                  options={Array.from({ length: model.maxCount }, (_, i) => ({ value: String(i + 1), label: `×${i + 1}` }))}
                />
              ) : null}
              <button type="button" className="sp-chip sp-chip-btn" onClick={() => void writeItForMe()} disabled={Boolean(busy)} title="Let the agent write the subject, then edit it">
                Write it for me
              </button>
            </div>
          }
          footnote={
            <>
              {drawer?.up
                ? "Drawn free on your own card. Nothing is charged."
                : model?.lane === "local"
                  ? "Your PC isn't reachable from here, so nothing can be drawn yet — open Pinokio and start WanGP on this computer."
                  : `Charged to today's AI allowance — ${api.me?.plan.aiUsedToday ?? 0} used so far today.`}
              {costs ? " The brain you picked costs money per message; the free ones above it do the same job." : ""}
            </>
          }
        />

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
    </>
  );
}
