"use client";

// What people say in a video, line by line. Honest about who has listened yet.

import { useMemo, useState, type ReactNode, type RefObject } from "react";
import { clock } from "@/lib/images-videos/format";
import type { FileDetail } from "@/lib/images-videos/types";

function lit(line: string, q: string): ReactNode {
  const i = q ? line.toLowerCase().indexOf(q.toLowerCase()) : -1;
  return i < 0 ? line : <>{line.slice(0, i)}<mark>{line.slice(i, i + q.length)}</mark>{line.slice(i + q.length)}</>;
}

export function Inside({ file, now, pcOn, start, box, jump, reload }: { file: FileDetail; now: number; pcOn: boolean; start: string; box: RefObject<HTMLInputElement | null>; jump: (ms: number) => void; reload: () => Promise<void> }) {
  const [q, setQ] = useState(start);
  const [looking, setLooking] = useState(false);
  const term = q.trim();
  const lines = useMemo(() => file.transcript.filter((t) => t.body.toLowerCase().includes(term.toLowerCase())), [file.transcript, term]);
  const wait: Partial<Record<FileDetail["listening"], [string, string]>> = {
    waiting_pc: ["Waiting for your PC", pcOn ? "Your PC writes down what people say in new videos. This one is in line." : "Your PC writes down what people say when it's switched on. Search the names and words on it until then."],
    working: ["Still listening to this one", "Your PC is writing down what they say right now."],
    failed: ["We couldn't make out this one", "The sound was too rough to write down. Names, words and notes still find it."],
    none: ["Nobody has listened to this one", "There are no words from inside it yet. Names, words and notes still find it."],
    done: ["Nobody talks in this one", "Your PC listened all the way through and heard no words."],
  };
  if (!file.transcript.length) {
    const [title, line] = wait[file.listening]!;
    return (
      <section className="note talk"><h2>Inside this video</h2><h3>{title}</h3><p>{line}</p>
        {file.listening !== "done" && <button type="button" className="btn line" style={{ marginTop: 14 }} disabled={looking} onClick={async () => { setLooking(true); await reload(); setLooking(false); }}>{looking ? "Looking…" : "Look again"}</button>}
      </section>
    );
  }
  return (
    <section className="note talk"><h2>Inside this video</h2>
      <input ref={box} className="field" type="search" aria-label="Search what they say" placeholder="Search what they say" value={q} onChange={(e) => setQ(e.target.value)} />
      {lines.length
        ? <ol aria-label="What they say">{lines.map((t) => <li key={t.id} className={now >= t.startMs && now < t.endMs ? "now" : undefined}><button type="button" onClick={() => jump(t.startMs)}><b>{clock(t.startMs)}</b><span>{lit(t.body, term)}</span></button></li>)}</ol>
        : <p role="status">Nobody says &ldquo;{term}&rdquo; in this one.</p>}
    </section>
  );
}
