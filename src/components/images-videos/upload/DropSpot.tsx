"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { FileHandle } from "@/lib/images-videos/upload";
import type { Picked } from "./intake";

/** Everything dropped anywhere on the page, folders left out. */
async function dropped(list: DataTransferItemList): Promise<Picked[]> {
  // Both must be asked for before the first await, or the browser empties the drop.
  const items = [...list].filter((i) => i.kind === "file").map((i) => ({
    file: i.webkitGetAsEntry?.()?.isDirectory ? null : i.getAsFile(),
    handle: (i as unknown as { getAsFileSystemHandle?: () => Promise<FileHandle & { kind: string }> }).getAsFileSystemHandle?.().catch(() => null /* no lasting pointer: the file itself is enough */),
  }));
  const out: Picked[] = [];
  for (const i of items) { const h = await i.handle; if (i.file) out.push({ file: i.file, ...(h?.kind === "file" ? { handle: h } : {}) }); }
  return out;
}

export function DropSpot({ onDrop, children }: { onDrop: (p: Picked[]) => void; children: ReactNode }) {
  const [over, setOver] = useState(false);
  const give = useRef(onDrop);
  give.current = onDrop;
  useEffect(() => {
    let deep = 0;
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const on = {
      dragenter: (e: DragEvent) => { if (has(e)) { deep++; setOver(true); } },
      dragleave: (e: DragEvent) => { if (has(e) && --deep <= 0) { deep = 0; setOver(false); } },
      dragover: (e: DragEvent) => { if (has(e)) e.preventDefault(); },
      drop: (e: DragEvent) => {
        if (!has(e)) return;
        e.preventDefault(); deep = 0; setOver(false);
        void dropped(e.dataTransfer!.items).then((p) => give.current(p));
      },
    };
    for (const [k, f] of Object.entries(on)) window.addEventListener(k, f as EventListener);
    return () => { for (const [k, f] of Object.entries(on)) window.removeEventListener(k, f as EventListener); };
  }, []);
  return <div className={`drop${over ? " over" : ""}`}><div>{children}</div></div>;
}
