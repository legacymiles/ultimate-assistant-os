"use client";

// ---------------------------------------------------------------------------
// Profiles > how somebody sounds and how they write.
//
// The other half of a profile's identity, next to the photo. Two slots that
// start EMPTY and stay empty until the person fills them, because neither can
// be guessed from anything else on the page:
//
//   A recording of them talking. Made here, kept here. The browser's own
//   speech recognition writes down what was said at the same time (free, no
//   key, nothing leaves the device) - and when the browser has none, the
//   screen says so instead of pretending to have heard.
//
//   Something they wrote, in their own words.
//
// Each sample gets a READ: the arithmetic (always, no key needed) plus prose
// from a model (when there is a key). Both agents use the read when they write
// as this person - see lib/profiles/style `styleBlock`.
//
// Voice cloning is OFF. Granting it is the only thing that lets the recording
// leave this machine, it names the provider, and it is tied to that exact
// recording: a new recording needs a new yes.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, PenLine, Play, Square, Trash2, Wand2 } from "lucide-react";
import type { ProfileNode, StyleMetrics, StyleRead, VoiceSample, WritingSample } from "@/lib/profiles/types";
import type { ProfilesStore } from "@/lib/profiles/useProfiles";
import {
  MIN_VOICE_SECS,
  MIN_WRITING_WORDS,
  canClone,
  enoughVoice,
  enoughWriting,
  fingerprint,
  grantClone,
  readSample,
  revokeClone,
  stale,
} from "@/lib/profiles/style";
import { useDictation } from "@/lib/new-jarvis/useDictation";
import type { Nav } from "./views";

const sty = (o: Record<string, string | number>) => o as React.CSSProperties;

/**
 * The provider a voice would be cloned at. Named in the consent, so "I agreed
 * to this" is never a question about which company has the audio.
 *
 * No provider is CONNECTED on this hub: there is no key for one and the owner
 * has not picked one. So this switch records the permission and nothing else,
 * and the screen says exactly that rather than implying a copy was made. When
 * a provider is wired, `canClone` is the one gate it must pass.
 */
const PROVIDER = "ElevenLabs";
const PROVIDER_CONNECTED = false;

/** Ask the server for the prose half. The read works without it. */
async function readIt(text: string, name: string, spoken: boolean, secs?: number): Promise<StyleRead> {
  try {
    const res = await fetch("/api/profiles/style", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // The words only. The recording is not in this request and never is.
      body: JSON.stringify({ text, name, spoken, secs }),
    });
    if (res.ok) {
      const data = (await res.json()) as { says?: string };
      return readSample(text, data.says, secs);
    }
  } catch {
    /* fall through to the arithmetic, which is the half that always works */
  }
  return readSample(text, undefined, secs);
}

function Measured({ m }: { m: StyleMetrics }) {
  const rows: [string, string][] = [
    ["Words", String(m.words)],
    ["Per sentence", String(m.perSentence)],
    ...(m.pace !== undefined ? ([["Words a second", String(m.pace)]] as [string, string][]) : []),
    ["Contractions", `${m.contractions} per 100`],
    ["Exclamations", `${m.exclamations} per 100`],
    ["Questions", `${m.questions} per 100`],
    ...(m.emoji ? ([["Emoji", `${m.emoji} per 100`]] as [string, string][]) : []),
    ...(m.shouted ? ([["Capitalised", `${m.shouted} per 100`]] as [string, string][]) : []),
    ["Hedges", `${m.hedges} per 100`],
  ];
  return (
    <div className="pf-st-measured">
      {rows.map(([k, v]) => (
        <div key={k}>
          <b>{v}</b>
          <span>{k}</span>
        </div>
      ))}
    </div>
  );
}

function ReadView({ read, onRedo, busy }: { read: StyleRead; onRedo: () => void; busy: boolean }) {
  return (
    <div className="pf-st-read">
      <p className="pf-st-line">{read.line || "Nothing stood out strongly enough to describe."}</p>
      {read.says ? <p className="pf-st-says">{read.says}</p> : <p className="pf-st-hint">No key is set, so this is the arithmetic only. The line above still works.</p>}
      <Measured m={read.measured} />
      <button type="button" className="pf-btn" style={{ minHeight: 44 }} onClick={onRedo} disabled={busy}>
        <Wand2 /> {busy ? "Reading\u2026" : "Read it again"}
      </button>
    </div>
  );
}

// --- how you write ---------------------------------------------------------

function WritingSlot({ store, node, nav, primary }: { store: ProfilesStore; node: ProfileNode; nav: Nav; primary: boolean }) {
  const saved = node.writing;
  const [draft, setDraft] = useState("");
  const [from, setFrom] = useState("");
  const [busy, setBusy] = useState(false);
  const { ok, need } = enoughWriting(draft);

  const save = async () => {
    setBusy(true);
    const text = draft.trim();
    const read = await readIt(text, node.name, false);
    const writing: WritingSample = { text, at: new Date().toISOString(), read, ...(from.trim() ? { from: from.trim() } : {}) };
    store.apply([{ op: "patch_node", node: node.id, patch: { writing } }], `Saved a writing sample for ${node.name}`);
    setBusy(false);
    setDraft("");
    setFrom("");
    nav.toast(`Read it. ${node.name}'s writing style is on file.`, "last");
  };

  const redo = async () => {
    if (!saved) return;
    setBusy(true);
    const read = await readIt(saved.text, node.name, false);
    store.apply([{ op: "patch_node", node: node.id, patch: { writing: { ...saved, read } } }], `Re-read ${node.name}'s writing`);
    setBusy(false);
  };

  const remove = () => {
    store.apply([{ op: "patch_node", node: node.id, patch: { writing: undefined } }], `Removed ${node.name}'s writing sample`);
    nav.toast("Removed. The sample and what was read out of it are both gone.", "last");
  };

  if (saved) {
    return (
      <div className="pf-st-slot">
        <div className="pf-st-slot-h">
          <PenLine />
          <div>
            <b>How {node.name} writes</b>
            <small>
              {saved.from ? `From ${saved.from}. ` : ""}
              {saved.text.trim().split(/\s+/).length} words, saved {new Date(saved.at).toLocaleDateString()}
            </small>
          </div>
          <button type="button" className="pf-btn danger" style={{ minHeight: 44 }} onClick={remove}>
            <Trash2 /> Remove
          </button>
        </div>
        {stale(saved) ? <p className="pf-st-hint">The sample changed since this was read. Read it again.</p> : null}
        <blockquote className="pf-st-quote">{saved.text.slice(0, 400)}{saved.text.length > 400 ? "\u2026" : ""}</blockquote>
        {saved.read ? <ReadView read={saved.read} onRedo={redo} busy={busy} /> : null}
      </div>
    );
  }

  return (
    <div className="pf-st-slot pf-st-empty">
      <div className="pf-st-slot-h">
        <PenLine />
        <div>
          <b>How {node.name} writes — nothing yet</b>
          <small>Paste something they actually wrote. An email, a message, a post. Then anything written for them sounds like them instead of like an assistant.</small>
        </div>
      </div>
      <textarea
        className="pf-st-area"
        rows={6}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={`Paste ${MIN_WRITING_WORDS} words or more of their own writing\u2026`}
        aria-label={`Something ${node.name} wrote`}
      />
      <div className="pf-st-row">
        <input className="pf-st-in" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Where is it from? (optional)" aria-label="Where the sample is from" />
        <button type="button" className="pf-btn go" {...(primary ? { "data-primary": true } : {})} style={sty({ minHeight: 48, minWidth: 180 })} disabled={!ok || busy} onClick={() => void save()}>
          <Wand2 /> {busy ? "Reading\u2026" : "Save and read it"}
        </button>
      </div>
      <p className="pf-st-hint">{ok ? "Long enough. Nothing is sent anywhere until you press the button." : `Another ${need} ${need === 1 ? "word" : "words"} and there is enough to read.`}</p>
    </div>
  );
}

// --- how you sound ---------------------------------------------------------

function VoiceSlot({ store, node, nav, hue, primary }: { store: ProfilesStore; node: ProfileNode; nav: Nav; hue: number; primary: boolean }) {
  const saved = node.voice;
  const [said, setSaid] = useState("");
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const [clip, setClip] = useState<{ src: string; mime: string; secs: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const rec = useRef<MediaRecorder | null>(null);
  const started = useRef(0);
  const dictation = useDictation(
    useCallback(() => "", []),
    setSaid,
  );

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setSecs(Math.round((Date.now() - started.current) / 1000)), 250);
    return () => clearInterval(t);
  }, [recording]);

  const start = async () => {
    setErr("");
    setClip(null);
    setSaid("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onstop = () => {
        for (const track of stream.getTracks()) track.stop();
        const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
        const took = Math.round((Date.now() - started.current) / 1000);
        const fr = new FileReader();
        fr.onload = () => setClip({ src: String(fr.result), mime: blob.type, secs: took });
        fr.readAsDataURL(blob);
      };
      rec.current = r;
      started.current = Date.now();
      setSecs(0);
      r.start();
      setRecording(true);
      if (dictation.supported && !dictation.on) dictation.toggle();
    } catch {
      setErr("The microphone is blocked. Allow it for this site in your browser, then try again.");
    }
  };

  const stop = () => {
    rec.current?.stop();
    rec.current = null;
    dictation.stop();
    setRecording(false);
  };

  const save = async () => {
    if (!clip) return;
    setBusy(true);
    const words = said.trim();
    const read = words ? await readIt(words, node.name, true, clip.secs) : undefined;
    const voice: VoiceSample = {
      src: clip.src,
      mime: clip.mime,
      secs: clip.secs,
      at: new Date().toISOString(),
      ...(words ? { said: words } : {}),
      ...(read ? { read } : {}),
    };
    // A new recording is not the one anybody authorized. Consent goes with it.
    const patch = node.voiceClone?.granted ? { voice, voiceClone: revokeClone() } : { voice };
    store.apply([{ op: "patch_node", node: node.id, patch }], `Saved a voice recording for ${node.name}`);
    setBusy(false);
    setClip(null);
    setSaid("");
    nav.toast(node.voiceClone?.granted ? "Saved. Cloning was switched off, because this is a new recording." : "Saved. It stays on this device.", "last");
  };

  const redo = async () => {
    if (!saved?.said) return;
    setBusy(true);
    const read = await readIt(saved.said, node.name, true, saved.secs);
    store.apply([{ op: "patch_node", node: node.id, patch: { voice: { ...saved, read } } }], `Re-read ${node.name}'s voice`);
    setBusy(false);
  };

  const remove = () => {
    store.apply([{ op: "patch_node", node: node.id, patch: { voice: undefined, voiceClone: undefined } }], `Removed ${node.name}'s voice recording`);
    nav.toast("Removed. The recording, what was read out of it, and the cloning permission are all gone.", "last");
  };

  const enough = enoughVoice(clip?.secs ?? secs);

  return (
    <div className={`pf-st-slot${saved ? "" : " pf-st-empty"}`}>
      <div className="pf-st-slot-h">
        <Mic />
        <div>
          <b>How {node.name} sounds{saved ? "" : " \u2014 nothing yet"}</b>
          <small>
            {saved
              ? `${saved.secs}s, recorded ${new Date(saved.at).toLocaleDateString()}. Kept on this device.`
              : `Read anything out loud for ${MIN_VOICE_SECS} seconds or more. It stays on this device unless you say otherwise.`}
          </small>
        </div>
        {saved ? (
          <button type="button" className="pf-btn danger" style={{ minHeight: 44 }} onClick={remove}>
            <Trash2 /> Remove
          </button>
        ) : null}
      </div>

      {saved ? (
        <>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption -- the transcript is shown below it */}
          <audio className="pf-st-audio" controls src={saved.src} />
          {saved.said ? <blockquote className="pf-st-quote">{saved.said.slice(0, 400)}{saved.said.length > 400 ? "\u2026" : ""}</blockquote> : <p className="pf-st-hint">This browser could not write down what was said, so there is a recording but nothing to read. Chrome, Edge or Safari can.</p>}
          {stale(saved) ? <p className="pf-st-hint">The transcript changed since this was read. Read it again.</p> : null}
          {saved.read ? <ReadView read={saved.read} onRedo={redo} busy={busy} /> : null}
        </>
      ) : (
        <>
          <div className="pf-st-row">
            {recording ? (
              <button type="button" className="pf-btn danger" {...(primary ? { "data-primary": true } : {})} style={sty({ minHeight: 48, minWidth: 180 })} onClick={stop}>
                <Square /> Stop at {secs}s
              </button>
            ) : (
              <button type="button" className="pf-btn go" {...(primary ? { "data-primary": true } : {})} style={sty({ minHeight: 48, minWidth: 180, "--h": hue })} onClick={() => void start()}>
                <Mic /> Record {clip ? "again" : "yourself"}
              </button>
            )}
            {clip && !recording ? (
              <button type="button" className="pf-btn" style={{ minHeight: 44 }} disabled={busy || !enough.ok} onClick={() => void save()}>
                <Play /> {busy ? "Reading\u2026" : "Keep this one"}
              </button>
            ) : null}
          </div>
          {said ? <blockquote className="pf-st-quote">{said}</blockquote> : null}
          {err ? <p className="pf-st-hint">{err}</p> : null}
          {clip && !enough.ok ? <p className="pf-st-hint">That is {clip.secs}s. Another {enough.need}s and there is enough to read.</p> : null}
          {!dictation.supported && !err ? <p className="pf-st-hint">This browser cannot write down what you say. The recording will still be kept, with nothing read out of it.</p> : null}
          {dictation.error ? <p className="pf-st-hint">{dictation.error}</p> : null}
        </>
      )}
    </div>
  );
}

// --- cloning ---------------------------------------------------------------

function CloneRow({ store, node, nav, hue }: { store: ProfilesStore; node: ProfileNode; nav: Nav; hue: number }) {
  const [confirm, setConfirm] = useState(false);
  const on = Boolean(node.voiceClone?.granted);
  const live = canClone(node);
  const voice = node.voice;

  const set = (yes: boolean) => {
    if (!voice?.src) return;
    store.apply(
      [{ op: "patch_node", node: node.id, patch: { voiceClone: yes ? grantClone(PROVIDER, voice.src) : revokeClone() } }],
      yes ? `Authorized voice cloning for ${node.name} at ${PROVIDER}` : `Withdrew voice cloning for ${node.name}`,
    );
    setConfirm(false);
    nav.toast(
      yes
        ? PROVIDER_CONNECTED
          ? `Authorized. The recording can now be sent to ${PROVIDER}, and nowhere else.`
          : `Authorized for ${PROVIDER}. No provider is connected yet, so nothing has left this device.`
        : "Withdrawn. The recording stays on this device.",
      "last",
    );
  };

  return (
    <div className="pf-field" style={{ alignItems: "flex-start" }}>
      <span>
        Let {PROVIDER} make a copy of this voice
        <small>
          {!voice?.src
            ? "There is no recording yet, so there is nothing to copy."
            : on && !live
              ? `Switched on for an older recording. The one on file now has not been authorized \u2014 switch it off and on again to authorize this one.`
              : on
                ? PROVIDER_CONNECTED
                  ? `On. The recording may be sent to ${PROVIDER} to build a synthetic voice. Nothing else may send it anywhere.`
                  : `On \u2014 the permission is recorded. No voice provider is connected to this hub yet, so nothing has been sent and nothing can be. When one is connected it may use this recording, and only this one.`
                : `Off. The recording stays on this device. Nothing is sent to ${PROVIDER} or anywhere else.`}
        </small>
      </span>
      <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
        {confirm ? (
          <>
            <button type="button" className="pf-btn go" style={sty({ minHeight: 44, "--h": hue })} onClick={() => set(true)}>
              {PROVIDER_CONNECTED ? `Yes, send it to ${PROVIDER}` : `Yes, allow ${PROVIDER}`}
            </button>
            <button type="button" className="pf-btn" style={{ minHeight: 44 }} onClick={() => setConfirm(false)}>
              No
            </button>
          </>
        ) : (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={`Let ${PROVIDER} make a copy of ${node.name}'s voice`}
            className="pf-switch"
            style={sty({ "--h": hue })}
            disabled={!voice?.src}
            onClick={() => (on ? set(false) : setConfirm(true))}
          />
        )}
      </span>
    </div>
  );
}

// --- the section -----------------------------------------------------------

/** True where a voice and a writing style mean something: people and businesses. */
export function hasVoiceAndWriting(node: ProfileNode): boolean {
  return node.kind === "person" || /business|company|brand|shop|studio/i.test(`${node.label} ${node.sub}`);
}

export function StyleSection({ store, node, nav, hue }: { store: ProfilesStore; node: ProfileNode; nav: Nav; hue: number }) {
  return (
    <section className="pf-group pf-rise pf-st" style={sty({ "--i": 1.6 })}>
      <h3>Voice and writing</h3>
      <p className="pf-st-intro">
        Two things nobody can work out from the rest of this page. Give either one and anything written or spoken for {node.name} sounds like them — in Jarvis and in Claude Code both.
      </p>
      {/* One primary per screen (house standard). The empty slot nearest the
          top is the thing to do next; once both are filled, neither is. */}
      <VoiceSlot store={store} node={node} nav={nav} hue={hue} primary={!node.voice} />
      <WritingSlot store={store} node={node} nav={nav} primary={Boolean(node.voice) && !node.writing} />
      <CloneRow store={store} node={node} nav={nav} hue={hue} />
      <p className="pf-st-hint">
        A sample is only ever read as words. The recording itself is sent nowhere unless you switch cloning on above. Fingerprint {node.voice?.src ? fingerprint(node.voice.src).slice(0, 8) : "\u2014"}.
      </p>
    </section>
  );
}
