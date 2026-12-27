"use client";

// ---------------------------------------------------------------------------
// The chat on the confirmation page.
//
// The owner's ask: "have a chatbot so users can tell the ai what to change
// about the editing style on confirmation page if they do not like it and it
// will try again."
//
// So: say what is wrong in your own words, the mix changes, the preview above
// re-cuts, and the old attempt stays in the history so nothing is lost.
//
// It asks the server first, which uses a model when a key is set. With no key —
// or no network — it falls back to tune.ts, which is pure and tested, so the
// box always answers. A chat that goes dead without an API key would make this
// whole page untrustworthy.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import type { MixSpec } from "@/lib/seedance/create/mix";
import { interpretTune } from "@/lib/seedance/create/tune";

interface Line {
  id: string;
  who: "you" | "jarvis";
  text: string;
}

interface Props {
  spec: MixSpec;
  presets: DirectorPreset[];
  bpm: number;
  /** Apply a new choice. The preview and the history react to this. */
  onSpec: (spec: MixSpec) => void;
}

const uid = () => Math.random().toString(36).slice(2, 9);

const HINTS = ["make it faster", "let it breathe", "half and half", "swap them over"];

export function TuneChat({ spec, presets, bpm, onSpec }: Props) {
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [lines.length, busy]);

  const send = async (text: string) => {
    const said = text.trim();
    if (!said || busy) return;
    setDraft("");
    setLines((l) => [...l, { id: uid(), who: "you", text: said }]);
    setBusy(true);

    // The offline reading is computed first and always: it is the answer when
    // the server has no key, and the fallback when the request fails.
    const offline = interpretTune(said, spec, presets, bpm);
    let result = offline;
    try {
      const res = await fetch("/api/seedance/tune", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: said, spec, bpm, presetIds: presets.map((p) => p.id) }),
      });
      if (res.ok) {
        const json = (await res.json()) as { spec?: MixSpec; said?: string; changed?: boolean };
        // Only trust a reply that names styles we actually have. The model
        // never gets to invent a ninth director.
        const ok =
          json.spec &&
          presets.some((p) => p.id === json.spec!.a) &&
          (!json.spec.b || presets.some((p) => p.id === json.spec!.b)) &&
          typeof json.spec.blend === "number" &&
          json.spec.blend >= 0 &&
          json.spec.blend <= 1;
        if (ok && json.said) result = { spec: json.spec!, said: json.said, changed: json.changed !== false };
      }
    } catch {
      // Keep the offline reading. Nothing to report: the user gets an answer.
    }

    setLines((l) => [...l, { id: uid(), who: "jarvis", text: result.said }]);
    setBusy(false);
    if (result.changed) onSpec(result.spec);
  };

  return (
    <div className="mvc-tune">
      <p className="mvc-plab">Not right? Say what to change</p>

      <div className="mvc-tlines">
        {lines.length === 0 && (
          <p className="mvc-thint">
            Tell it in your own words — &ldquo;too choppy&rdquo;, &ldquo;more of the first one&rdquo;, &ldquo;70% Velvet Noir&rdquo; — and the preview above re-cuts. Every version you try is kept.
          </p>
        )}
        {lines.map((l) => (
          <p key={l.id} className={l.who === "you" ? "mvc-tyou" : "mvc-tjar"}>
            {l.text}
          </p>
        ))}
        {busy && (
          <p className="mvc-tjar is-wait" role="status">
            Re-cutting…
          </p>
        )}
        <div ref={end} />
      </div>

      {lines.length === 0 && (
        <div className="mvc-tchips">
          {HINTS.map((h) => (
            <button type="button" key={h} onClick={() => void send(h)} disabled={busy}>
              {h}
            </button>
          ))}
        </div>
      )}

      <form
        className="mvc-tform"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="What should change in the VFX editing style?"
          aria-label="What should change in the VFX editing style?"
          disabled={busy}
        />
        <button type="submit" aria-label="Send" disabled={busy || !draft.trim()}>
          ↑
        </button>
      </form>
    </div>
  );
}
