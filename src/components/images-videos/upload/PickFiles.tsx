"use client";

import { useRef } from "react";
import { asFailure } from "../shell/Kitchen";
import type { Picked } from "./intake";
import type { FileHandle } from "@/lib/images-videos/upload";

type Open = (o: { multiple: boolean }) => Promise<FileHandle[]>;

/**
 * "Pick files". Desktop Chrome hands over a lasting pointer to each file, so a
 * reload can carry on by itself; everywhere else it is the ordinary picker.
 */
export function PickFiles({ label, onPick, one, primary, line, disabled }: { label: string; onPick: (p: Picked[]) => void; one?: boolean; primary?: boolean; line?: boolean; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const go = async () => {
    const open = (window as unknown as { showOpenFilePicker?: Open }).showOpenFilePicker;
    if (!open || one) return input.current?.click();
    try {
      const handles = await open.call(window, { multiple: true });
      onPick(await Promise.all(handles.map(async (handle) => ({ handle, file: await handle.getFile() }))));
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // closed the picker: a choice
      asFailure(e, "images-videos/upload/pick");
      input.current?.click();
    }
  };
  return (
    <>
      <input ref={input} type="file" hidden multiple={!one} accept="video/*,image/*,.mxf,.mts,.m2ts,.mkv,.avi" aria-label={label} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) onPick(f.map((file) => ({ file }))); }} />
      <button type="button" className={`btn${line ? " line" : ""}`} data-primary={primary || undefined} disabled={disabled} onClick={() => void go()}>{label}</button>
    </>
  );
}
