"use client";

// ---------------------------------------------------------------------------
// One box, one paste, and he talks.
//
// The alternative was the usual one: open the hosting dashboard, add an
// environment variable, redeploy, come back. Personas Studio already removed
// that for its platform keys, and this is the same removal — the key is kept
// server-side and read only by the route that calls Anam, so pasting it here
// works on the next press with no deploy.
//
// The key goes one way. Nothing on this screen can read it back: the server
// returns only its last four characters, which is enough to say which key is
// in use and useless to anyone who gets it.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, ExternalLink, KeyRound, Loader2 } from "lucide-react";

const URL = "/api/realtime-agent/anam/key";

interface KeyView {
  set: boolean;
  source: "env" | "saved" | null;
  tail: string;
  line: string;
}

export function AnamKeyBox({ onSaved }: { onSaved: () => void }) {
  const [view, setView] = useState<KeyView | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void fetch(URL)
      .then((r) => r.json())
      .then((v: KeyView) => setView(v))
      .catch(() => setView(null));
  }, []);

  // The box is the only thing on screen worth doing, so put the cursor in it.
  useEffect(() => {
    if (view && !view.set) box.current?.focus();
  }, [view]);

  const save = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
      });
      const body = (await res.json().catch(() => ({}))) as KeyView & { error?: string };
      if (!res.ok) {
        setError(body.error || "That key couldn't be saved.");
        return;
      }
      setView(body);
      // Let go of it as soon as it is saved: there is no reason for the key to
      // sit in this page's memory afterwards.
      setKey("");
      onSaved();
    } catch {
      setError("That key couldn't be saved — check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }, [busy, key, onSaved]);

  const remove = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch(URL, { method: "DELETE" });
      setView((await res.json()) as KeyView);
      onSaved();
    } catch {
      /* leaving it in place is the safe failure */
    } finally {
      setBusy(false);
    }
  }, [onSaved]);

  if (!view) return null;

  // Already set on the host: nothing to paste, and offering a box would invite
  // pasting a key that the environment would then override anyway.
  if (view.set && view.source === "env") {
    return <p className="rta-key-note">{view.line}</p>;
  }

  if (view.set) {
    return (
      <p className="rta-key-note">
        {view.line}{" "}
        <button className="rta-key-link" onClick={() => void remove()} disabled={busy}>
          Use a different one
        </button>
      </p>
    );
  }

  return (
    <div className="rta-key">
      <label className="rta-key-label" htmlFor="anam-key">
        <KeyRound size={13} aria-hidden /> Paste your Anam key
      </label>
      <div className="rta-key-row">
        <input
          id="anam-key"
          ref={box}
          className="rta-key-input"
          type="password"
          value={key}
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste it here"
          onChange={(e) => {
            setKey(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
          }}
        />
        {/* The screen's one filled accent action while there is no key: there
            is nothing else here worth doing. */}
        <button className="rta-btn" data-kind="primary" data-primary onClick={() => void save()} disabled={busy || !key.trim()}>
          {busy ? <Loader2 size={13} className="rta-spin" aria-hidden /> : null}
          {busy ? "Saving" : "Save and start"}
        </button>
      </div>
      {error ? (
        <p className="rta-key-error" role="alert">
          <CircleAlert size={12} aria-hidden /> {error}
        </p>
      ) : (
        <p className="rta-key-note">
          Haven&apos;t got one?{" "}
          <a href="https://lab.anam.ai/api-keys" target="_blank" rel="noreferrer noopener" className="rta-key-link">
            Anam Lab › API keys <ExternalLink size={11} aria-hidden />
          </a>{" "}
          — the free plan needs no card. It&apos;s kept on the server, never in this page.
        </p>
      )}
    </div>
  );
}
