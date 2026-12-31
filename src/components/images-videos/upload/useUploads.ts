"use client";

import { useEffect, useState } from "react";
import { uploader, type UploadItem } from "@/lib/images-videos/upload";

/** What the uploader is doing right now. Null until it has looked at this device. */
export function useUploads(): UploadItem[] | null {
  const [items, setItems] = useState<UploadItem[] | null>(null);
  useEffect(() => uploader.subscribe(setItems), []);
  // Closing the tab mid-way loses time, not film. The browser asks first.
  const moving = !!items?.some(isMoving);
  useEffect(() => {
    if (!moving) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [moving]);
  return items;
}
export const isMoving = (i: UploadItem) => i.phase === "uploading" || i.phase === "queued" || i.phase === "checking";
