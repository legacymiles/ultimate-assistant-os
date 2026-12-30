"use client";

// The director, in chat. One harness: askBrain tries the owner's Claude plan on
// their PC first and steps down to the cloud brain, saying so when it does.
// The director's specialism (the workflow's skill) and the production's state
// are the system prompt every turn; its JSON answer is applied by protocol.ts.
// Renders never start from here — a render request becomes a card with a yes.

import { useEffect, useRef, useState } from "react";
import { Check, Clapperboard, Cpu, RotateCcw, X } from "lucide-react";
import { ChatComposer } from "@/components/chat-shell/ChatComposer";
import { isLocal } from "@/lib/new-jarvis/chatModels";
import { readChatModel, useChatModel } from "@/lib/new-jarvis/useChatModel";
import { reportCaught } from "@/lib/site-errors/client";
import { askBrain, cloudBrain, FREE_BRAIN_MODEL, localBrain, planBrain, type WireMessage } from "@/lib/jarvis-brain";
import { DIRECTOR_DOCTRINE, productionContext, skillText, unclearRefs } from "@/lib/video-director/director";
import { applyRefRoles, applyStoryboard, gpuMinutes, parseReply, REPLY_FORMAT, shotByLabel } from "@/lib/video-director/protocol";
import { newId } from "@/lib/video-director/client";
import type { DirectorWorkflow, Production, ProductionTurn } from "@/lib/video-director/types";

export interface ChatHandle {
  /** Send a turn on the owner's behalf (e.g. a review with frames). */
  send: (text: string, images?: string[]) => void;
}

export function DirectorChat({
  production,
  workflow,
  planReachable,
  gpuReady,
  autoStart,
  update,
  onRender,
  handle,
}: {
  production: Production;
  workflow: DirectorWorkflow;
  planReachable: boolean;
  gpuReady: boolean | null;
  autoStart: boolean;
  update: (fn: (p: Production) => Production) => Production;
  onRender: (labels: string[]) => void;
  handle: React.MutableRefObject<ChatHandle | null>;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  // The one model pick every Jarvis chat shares. Empty = the plan, then free.
  const { model, setModel } = useChatModel();
  const [note, setNote] = useState("");
  /** The last message that got no answer — one press sends it again. */
  const [failed, setFailed] = useState<{ say: string; images: string[] } | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [production.turns.length, busy]);

  const send = async (words: string, images: string[] = []) => {
    const say = words.trim();
    if (!say || busy) return;
    const mine: ProductionTurn = { id: newId("t"), role: "you", text: images.length ? `${say}\n(${images.length} frames attached)` : say, at: new Date().toISOString() };
    const p = update((x) => ({ ...x, turns: [...x.turns, mine] }));
    setText("");
    setBusy(true);
    setNote("");
    const system = [DIRECTOR_DOCTRINE, skillText(workflow, workflow.skill, p.mode), productionContext(p, workflow), REPLY_FORMAT].join("\n\n");
    const history: WireMessage[] = p.turns.slice(-24).map((t, i, all) => {
      const last = i === all.length - 1;
      if (last && images.length) return { role: "user", content: [{ type: "text", text: say }, ...images.map((url) => ({ type: "image_url", image_url: { url } }))] } as WireMessage;
      return { role: t.role === "you" ? "user" : "assistant", content: t.text };
    });
    try {
      // Your Claude plan on the PC first; when it can't, a FREE model — never the
      // paid cloud default (owner's rule: no OpenRouter spend without asking). A
      // model picked in the router goes first; read from the store, because the
      // opening brief is sent before the hook has loaded the pick.
      const pick = readChatModel();
      const answer = await askBrain({
        model: pick || FREE_BRAIN_MODEL,
        prefer: pick ? undefined : "plan",
        planReachable,
        // The small models on the PC read words only, so frames skip them.
        localReachable: isLocal(pick) && !images.length,
        local: localBrain({ system, messages: history, maxTokens: 9000 }),
        onNote: setNote,
        plan: planBrain({ system, messages: history, raw: true, timeoutMs: 240_000, maxTokens: 9000 }),
        cloud: cloudBrain({ body: { system, raw: true, maxTokens: 9000, model: FREE_BRAIN_MODEL }, messages: history, timeoutMs: 180_000 }),
      });
      const reply = parseReply(String(answer.text ?? ""));
      if (reply.malformed) reportCaught(`the director answered in broken JSON (${String(answer.text ?? "").length} chars)`, "video-director/chat");
      // A cut-off answer can still read as sensible words ("storyboard below") while the
      // storyboard itself never arrived. Saying so, with the same Try again button, is the
      // difference between a dead end and a retry. Measured live 2026-12-18.
      setFailed(reply.malformed && !reply.storyboard ? { say, images } : null);
      update((x) => {
        let next = x;
        if (reply.storyboard) next = applyStoryboard(next, reply.storyboard);
        next = applyRefRoles(next, reply.refRoles);
        if (reply.review) {
          const sh = shotByLabel(next, reply.review.shot);
          if (sh) next = { ...next, scenes: next.scenes.map((sc) => ({ ...sc, shots: sc.shots.map((s) => (s.id === sh.id ? { ...s, score: reply.review!.score, note: reply.review!.notes, status: reply.review!.score < 7 ? "fix" : s.status } : s)) })) };
        }
        const valid = reply.render?.shots.filter((l) => shotByLabel(next, l)) ?? [];
        const shots = valid.map((l) => shotByLabel(next, l)!);
        const body = [reply.say, ...reply.questions.map((q) => `• ${q}`)].filter(Boolean).join("\n\n");
        const turn: ProductionTurn = {
          id: newId("t"),
          role: "director",
          text: [body, reply.malformed && !reply.storyboard ? "⚠︎ That answer was cut off before the storyboard arrived — press Try again." : ""].filter(Boolean).join("\n\n") || "(The director answered with nothing to say.)",
          at: new Date().toISOString(),
          ...(valid.length
            ? { card: { kind: "render" as const, title: `Render ${valid.length} shot${valid.length === 1 ? "" : "s"}: ${valid.join(", ")}`, detail: `${reply.render!.why ? reply.render!.why + " · " : ""}about ${gpuMinutes(shots)} min on your GPU · free`, args: { shots: valid }, status: "waiting" as const } }
            : reply.storyboard
              ? { card: { kind: "storyboard" as const, title: `Storyboard: ${next.scenes.length} scene${next.scenes.length === 1 ? "" : "s"}, ${next.scenes.flatMap((s) => s.shots).length} shots`, status: "done" as const } }
              : {}),
        };
        return { ...next, turns: [...next.turns, turn] };
      });
      if (answer.note) setNote(answer.note);
    } catch (e) {
      reportCaught(e, "video-director/chat");
      setFailed({ say, images });
      update((x) => ({ ...x, turns: [...x.turns, { id: newId("t"), role: "director", text: `I couldn't answer: ${e instanceof Error ? e.message : "no brain answered."}`, at: new Date().toISOString() }] }));
    } finally {
      setBusy(false);
    }
  };

  handle.current = { send: (t, imgs) => void send(t, imgs) };

  useEffect(() => {
    if (autoStart && !started.current && production.turns.length === 0) {
      started.current = true;
      void send("Here's my brief. Take it from here — plan the production with me.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  const decide = (turnId: string, yes: boolean) => {
    const t = production.turns.find((x) => x.id === turnId);
    const labels = (t?.card?.args?.shots as string[] | undefined) ?? [];
    update((x) => ({ ...x, turns: x.turns.map((u) => (u.id === turnId && u.card ? { ...u, card: { ...u.card, status: yes ? "done" : "declined" } } : u)) }));
    if (yes && labels.length) onRender(labels);
  };

  const unclear = unclearRefs(production);

  return (
    <section className="vd-chat" aria-label="Director chat">
      <div className="vd-chat-log" ref={log}>
        {production.turns.length === 0 && !busy && (
          <div className="vd-turn director">
            <header>
              <Clapperboard size={16} aria-hidden /> {workflow.name} director
            </header>
            Tell me what you want to change, or ask me to plan, cast, storyboard or render. I&apos;ll ask before anything renders.
          </div>
        )}
        {production.turns.map((t) => (
          <div key={t.id} className={`vd-turn ${t.role}`}>
            {t.role === "director" && (
              <header>
                <Clapperboard size={16} aria-hidden /> {workflow.name} director
              </header>
            )}
            {/* A reply saved raw (a model that answered in an odd JSON shape) still reads as words. */}
            {t.role === "director" && t.text.trimStart().startsWith("{") ? parseReply(t.text).say || t.text : t.text}
            {t.card?.kind === "render" && (
              <div className="vd-act">
                <b>{t.card.title}</b>
                <p>{t.card.detail}</p>
                {t.card.status === "waiting" ? (
                  <div className="vd-act-row">
                    <button type="button" className="vd-btn solid" onClick={() => decide(t.id, true)} disabled={gpuReady !== true}>
                      <Check size={16} aria-hidden /> Yes, render
                    </button>
                    <button type="button" className="vd-btn" onClick={() => decide(t.id, false)}>
                      <X size={16} aria-hidden /> Not now
                    </button>
                    {gpuReady === false && <span className="vd-note">The local renderer isn&apos;t running on this PC.</span>}
                    {gpuReady == null && <span className="vd-note">Checking the renderer on your PC…</span>}
                  </div>
                ) : (
                  <span className="vd-status">{t.card.status === "done" ? "Approved — rendering is on the storyboard." : "Declined."}</span>
                )}
              </div>
            )}
            {t.card?.kind === "storyboard" && (
              <div className="vd-act">
                <b>{t.card.title}</b>
                <p style={{ margin: 0 }}>It&apos;s on the Storyboard tab. Edit a shot by telling me what to change.</p>
              </div>
            )}
          </div>
        ))}
        {failed && !busy && (
          <div className="vd-act-row">
            <button type="button" className="vd-btn solid" onClick={() => { const f = failed; setFailed(null); void send(f.say, f.images); }}>
              <RotateCcw size={16} aria-hidden /> Try again
            </button>
          </div>
        )}
        {busy && (
          <div className="vd-turn director">
            <span className="vd-thinking">
              <i />
              <i />
              <i /> Directing…
            </span>
          </div>
        )}
        {note && <p className="vd-note">{note}</p>}
      </div>
      {unclear.length > 0 && (
        <p className="vd-warnbox" style={{ margin: "0 16px 10px" }}>
          {unclear.length} reference{unclear.length === 1 ? " has" : "s have"} no role yet — I won&apos;t guess. Set it on the References tab, or tell me what {unclear.length === 1 ? "it is" : "they are"}.
        </p>
      )}
      <div className="vd-chat-box">
        <ChatComposer
          value={text}
          onChange={setText}
          onSend={() => void send(text)}
          busy={busy}
          placeholder="Plan it, change shot 1.2, make it moodier, swap Maya for…"
          label="Message the director"
          model={{ value: model, onChange: setModel }}
        />
      </div>
      <p className="vd-status" style={{ margin: "0 18px 14px" }}>
        <Cpu size={15} aria-hidden /> Thinks on {model ? "the model you picked, free model as backup" : planReachable ? "your Claude plan (PC), free model as backup" : "a free model (your PC's Claude isn't reachable)"} · renders on {gpuReady ? "your GPU" : gpuReady === false ? "your GPU (offline)" : "your GPU"}
      </p>
    </section>
  );
}
