"use client";

import { useEffect, useState } from "react";
import { useKitchen } from "../shell/Kitchen";

/** Drive isn't set up on this website. Says so, and exactly what is missing. */
export function NotYet() {
  const { refreshMe, say } = useKitchen();
  const [site, setSite] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setSite(window.location.origin), []);
  const look = async () => { setBusy(true); await refreshMe(); setBusy(false); say("I looked again. If this note is still here, something on the list is missing."); };
  return (
    <section className="note plan" id="not-yet">
      <h2>Google Drive isn&apos;t switched on yet</h2>
      <p>You can still add and sort photos. They wait on this device until there&apos;s a Drive to put them in. Whoever looks after this website needs to do three things, once:</p>
      <ol className="set3">
        <li>In Google Cloud, switch on the Google Drive API.</li>
        <li>In the same place, add this address to the Google sign-in&apos;s allowed return addresses: <code>{site}/api/images-videos/drive/callback</code></li>
        <li>Save three keys on the website: <code>NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> <code>GOOGLE_OAUTH_CLIENT_SECRET</code> <code>MEDIA_TOKEN_KEY</code></li>
      </ol>
      <div className="row">
        <button className="btn" data-primary disabled={busy} onClick={() => void look()}>{busy ? "Looking…" : "I've done it, look again"}</button>
        <a className="btn line" href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noreferrer">Open Google Cloud</a>
      </div>
    </section>
  );
}
