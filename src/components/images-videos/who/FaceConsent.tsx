"use client";

// The one place that asks before any face is looked at. The words here are what
// the person says yes to; change what they mean and the notice version in the
// `me` route has to go up with them.

import { useState } from "react";
import { api } from "@/lib/images-videos/client";
import type { Me } from "@/lib/images-videos/types";
import { useKitchen } from "../shell/Kitchen";
import "./who.css";

export function FaceConsent({ onAnswer, no = "No, sort by kind and date", primary = true }: { onAnswer: (yes: boolean) => void; no?: string; primary?: boolean }) {
  const { refreshMe, oops } = useKitchen();
  const [busy, setBusy] = useState(false);
  const say = async (faceGrouping: boolean) => {
    setBusy(true);
    try {
      await api.patch<Me>("me", { faceGrouping });
      await refreshMe();
      onAnswer(faceGrouping);
    } catch (e) {
      oops(e, () => void say(faceGrouping));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="note faces" aria-labelledby="iv-faces">
      <h2 id="iv-faces">Shall I put faces together?</h2>
      <ul className="lines">
        <li><div><b>What happens</b>Each face is measured on this device, so photos of one person land in one pile. No picture is sent anywhere to do it.</div></li>
        <li><div><b>What is kept</b>Nothing about a face until you name that person and say I may remember them. Faces you never name are forgotten after 30 days.</div></li>
        <li><div><b>Children</b>A child&apos;s face is only remembered if you are their parent or guardian.</div></li>
        <li><div><b>Changing your mind</b>One switch in Settings turns it off and wipes every saved face.</div></li>
      </ul>
      <div className="row">
        <button type="button" className="btn" data-primary={primary || undefined} disabled={busy} onClick={() => void say(true)}>{busy ? "Saving…" : "Yes, group by face"}</button>
        <button type="button" className="btn line" disabled={busy} onClick={() => void say(false)}>{no}</button>
      </div>
    </section>
  );
}
