"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/** A slip of paper over the page. Escape and "Never mind" both put it away. */
export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const dlg = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => {
    if (open && !dlg.current?.open) dlg.current?.showModal();
    if (!open && dlg.current?.open) dlg.current.close();
  }, [open]);
  return (
    <dialog ref={dlg} className="dlg" aria-labelledby={id} onClose={() => { if (open) onClose(); }}>
      {open && <><h2 id={id}>{title}</h2>{children}</>}
    </dialog>
  );
}
