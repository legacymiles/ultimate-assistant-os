"use client";

// ---------------------------------------------------------------------------
// A code block, and the editor that is the same block with a textarea behind
// it. Both live here because the two must agree on font metrics exactly — a
// textarea whose lines do not land on the highlighted lines behind it is worse
// than no highlighting at all.
// ---------------------------------------------------------------------------

import { useCallback, useState } from "react";
import { highlight, LANG_LABEL } from "./highlight";
import type { Lang } from "@/lib/ea-world/types";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1400);
    } catch {
      // Clipboard refused (insecure context, or permission). Saying so beats a
      // button that silently does nothing.
      setDone(false);
      window.prompt("Copy failed — take it from here:", text.slice(0, 2000));
    }
  }, [text]);

  return (
    <button
      onClick={copy}
      className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-faint transition hover:border-ink-faint hover:text-ink"
    >
      {done ? "Copied" : label}
    </button>
  );
}

export function CodeBlock({
  code,
  lang,
  title,
  maxHeight = 460,
}: {
  code: string;
  lang: Lang;
  title?: string;
  maxHeight?: number;
}) {
  const lines = code.replace(/\n$/, "").split("\n");

  return (
    <figure className="m-0 overflow-hidden rounded-md border border-line bg-canvas">
      <figcaption className="flex items-center gap-2 border-b border-line bg-panel px-2 py-1">
        <span className="font-mono text-[10px] uppercase tracking-wide text-ink-faint">
          {title ?? LANG_LABEL[lang]}
        </span>
        <span className="ml-auto font-mono text-[10px] tabular-nums text-ink-faint">
          {lines.length} lines
        </span>
        <CopyButton text={code} />
      </figcaption>

      {/* The key is the code itself, so the scanline replays when the block
          shows different code — which is the moment it means something. */}
      <div key={code.slice(0, 64) + lines.length} className="eaw-code flex" style={{ maxHeight }}>
        <div className="eaw-gutter shrink-0 text-[11.5px] leading-[1.65]" aria-hidden>
          {lines.map((_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
        <pre className="min-w-0 flex-1">
          <code dangerouslySetInnerHTML={{ __html: highlight(code, lang) }} />
        </pre>
      </div>
    </figure>
  );
}

/**
 * The editor. A plain textarea on purpose — it is the only thing that gets
 * native undo, native caret handling, and a soft keyboard on the phone right.
 * Tab is captured so indenting code does not walk the focus out of the field.
 */
export function CodeEditor({
  value,
  lang,
  onChange,
  rows = 18,
  placeholder,
}: {
  value: string;
  lang: Lang;
  onChange: (v: string) => void;
  rows?: number;
  placeholder?: string;
}) {
  return (
    <div className="overflow-hidden rounded-md border border-line bg-canvas focus-within:border-brand">
      <div className="flex items-center gap-2 border-b border-line bg-panel px-2 py-1">
        <span className="font-mono text-[10px] uppercase tracking-wide text-ink-faint">
          {LANG_LABEL[lang]} · editing
        </span>
        <span className="ml-auto font-mono text-[10px] tabular-nums text-ink-faint">
          {value ? value.split("\n").length : 0} lines
        </span>
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        spellCheck={false}
        placeholder={placeholder}
        onKeyDown={(e) => {
          if (e.key !== "Tab") return;
          e.preventDefault();
          const el = e.currentTarget;
          const { selectionStart: a, selectionEnd: b } = el;
          const next = `${value.slice(0, a)}   ${value.slice(b)}`;
          onChange(next);
          // Restoring the caret after React re-renders the controlled value.
          requestAnimationFrame(() => el.setSelectionRange(a + 3, a + 3));
        }}
        className="block w-full resize-y bg-transparent px-3 py-2 font-mono text-[11.5px] leading-[1.65] text-ink outline-none placeholder:text-ink-faint"
      />
    </div>
  );
}
