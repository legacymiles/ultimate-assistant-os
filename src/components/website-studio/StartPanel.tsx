"use client";

// ---------------------------------------------------------------------------
// The start — three ways in, one surface.
//
// The owner's rule when this replaced three apps: starting a website should
// feel like one app with three ways in, not three apps behind a switcher. So
// there is ONE slab. The mode chips under it change what the slab asks for —
// a description, or an address — and the design skills ride along either way
// because the look is a decision about the build, not about how it started.
//
// Both modes end in the same place: an App Builder project, which is what the
// rest of the road (Felix, the feature list, the mockups, the harness build,
// the client link) already runs on. Nothing new is invented to carry a start.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { ACCEPT, MAX_ITEMS, prepare, type PreparedMedia } from "@/lib/app-builder/media";
import { handRedesignToAppBuilder } from "@/lib/app-builder/fromRedesigner";
import { normalizeSiteUrl } from "@/lib/app-builder/redesign";
import { useChatModel } from "@/lib/new-jarvis/useChatModel";
import { readStart } from "@/lib/website-studio/redirects";
import { combine, studioSkills, toggleSkill } from "@/lib/website-studio/skills";
import { ChatComposer } from "../chat-shell/ChatComposer";
import { DesignSlash } from "./DesignSlash";
import { SkillsMenu } from "./SkillsMenu";

export type StartMode = "prompt" | "redesign";

interface Props {
  /** Start a new build from a description plus any reference pictures. */
  onPrompt: (idea: string, media: PreparedMedia[], skills: string[]) => Promise<void> | void;
  /** A redesign project has been made; open it. */
  onRedesign: (draftId: string, warning?: string) => void;
  busy: boolean;
}

const SKILLS = studioSkills();

export function StartPanel({ onPrompt, onRedesign, busy }: Props) {
  const { model, setModel } = useChatModel();
  const [mode, setMode] = useState<StartMode>("prompt");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [picks, setPicks] = useState<string[]>([]);
  const [media, setMedia] = useState<PreparedMedia[]>([]);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);

  // An old Redesigner link lands here as ?start=redesign&url=…, and a Showcase
  // idea as ?idea=… — read once, so the start opens already filled in.
  useEffect(() => {
    const s = readStart(window.location.search);
    if (s.mode === "redesign") setMode("redesign");
    if (s.url) setUrl(s.url);
    if (s.idea) setText(s.idea);
  }, []);

  const addFiles = useCallback((list: File[]) => {
    if (!list.length) return;
    setError("");
    const room = MAX_ITEMS - media.length;
    const files = list.slice(0, Math.max(0, room));
    if (!files.length) {
      setError(`That's the most references at once (${MAX_ITEMS}).`);
      return;
    }
    for (const f of files) {
      void prepare(f)
        .then((p) => setMedia((m) => (m.length >= MAX_ITEMS ? m : [...m, p])))
        .catch(() => setError(`Couldn't read ${f.name}. Try a picture or a short clip.`));
    }
  }, [media.length]);

  const go = useCallback(async () => {
    setError("");
    if (mode === "prompt") {
      if (!text.trim() && !media.length) {
        box.current?.focus();
        return;
      }
      await onPrompt(text.trim(), media, picks);
      setText("");
      setMedia([]);
      return;
    }
    const clean = normalizeSiteUrl(url);
    if (!clean) {
      setError("Paste the site's address, like https://example.com.");
      return;
    }
    setReading(true);
    try {
      const out = await handRedesignToAppBuilder({ url: clean, note: note.trim(), skills: combine(picks, SKILLS).order });
      onRedesign(out.id, out.warning);
      setUrl("");
      setNote("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setReading(false);
    }
  }, [mode, text, media, picks, url, note, onPrompt, onRedesign]);

  const working = busy || reading;
  const combo = combine(picks, SKILLS);

  return (
    <div className="ws-start">
      {mode === "redesign" && (
        <div className="ws-slab">
          <div className="ws-url-row">
            <span className="ws-url-scheme" aria-hidden>https://</span>
            <input
              className="ws-slab-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void go()}
              placeholder="the-site-you-want-redesigned.com"
              aria-label="The website to redesign"
              spellCheck={false}
              disabled={working}
            />
          </div>
        </div>
      )}
      {mode === "prompt" ? (
        <ChatComposer
          value={text}
          onChange={setText}
          onSend={() => void go()}
          textareaRef={box}
          busy={working}
          canSend={Boolean(text.trim() || media.length)}
          sendLabel={working ? "Starting…" : "Start building"}
          placeholder="A booking site for a mobile dog groomer, with payments and a before-and-after gallery. Press / for a skill."
          label="What should this website be?"
          model={{ value: model, onChange: setModel }}
          accept={ACCEPT}
          maxAttachments={MAX_ITEMS}
          attachments={media.map((m) => ({ src: m.thumb, name: m.name }))}
          onAttach={addFiles}
          onRemoveAttachment={(n) => setMedia((x) => x.filter((_, i) => i !== n))}
          // `/` lists the design skills, here as well as in the workspaces: the
          // pick is ticked in the Skills menu too.
          above={
            <DesignSlash
              text={text}
              onText={setText}
              onPick={(name) => setPicks((p) => (p.includes(name) ? p : toggleSkill(p, name, SKILLS)))}
            />
          }
        />
      ) : (
        <ChatComposer
          value={note}
          onChange={setNote}
          onSend={() => void go()}
          busy={working}
          canSend={Boolean(url.trim())}
          sendLabel={working ? "Reading the site…" : "Redesign it"}
          placeholder="What should change? Everything it does today is kept."
          label="What should change about it"
          model={{ value: model, onChange: setModel }}
        />
      )}
      {error && <p className="ws-error" role="alert">{error}</p>}

      <div className="ws-modes" role="tablist" aria-label="How to start">
        <button role="tab" aria-selected={mode === "prompt"} className={mode === "prompt" ? "on" : ""} onClick={() => setMode("prompt")}>
          Build from a prompt
        </button>
        <button role="tab" aria-selected={mode === "redesign"} className={mode === "redesign" ? "on" : ""} onClick={() => setMode("redesign")}>
          Redesign a website
        </button>
      </div>
      <SkillsMenu picks={picks} onChange={setPicks} skills={SKILLS} compact />

      <p className="ws-start-foot">
        {combo.base} owns the look{combo.order.length > 2 ? `, with ${combo.order.length - 2} more stacked on it` : ""} ·{" "}
        {mode === "prompt" ? "Felix asks what it's for, then you approve the mockups" : "everything the site does today is kept"}
      </p>
    </div>
  );
}
