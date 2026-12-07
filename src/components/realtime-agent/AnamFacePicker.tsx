"use client";

// ---------------------------------------------------------------------------
// Choose the face he wears, before you start him.
//
// It sits on the start screen rather than behind a settings cog, because that
// is the moment the question is live: you are about to open a session, and
// which face answers is part of starting it.
//
// The photograph never touches this app's storage. It goes straight to Anam,
// Anam builds an avatar from it and hands back an id and its own hosted still,
// and the id is what the session uses. Nothing is written here, so there is no
// second copy of somebody's face to leak.
//
// Building takes about a minute, so this polls and says so rather than
// freezing — and when Anam refuses a photo it says which thing to change,
// because "upload failed" would throw away the only useful half of the answer.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, ImagePlus, Loader2, Sparkles, Users } from "lucide-react";

import {
  BUILD_GIVE_UP_MS,
  BUILD_POLL_MS,
  buildingLine,
  checkPhoto,
  limitsLine,
  type Avatar,
} from "@/lib/realtime-agent/avatar";

const URL_BASE = "/api/realtime-agent/anam/avatar";

interface Chosen {
  id: string;
  name: string;
  image: string | null;
}

export function AnamFacePicker({
  onChosen,
  dropped,
  onTook,
}: {
  onChosen: () => void;
  /** A photo dropped on the page, handed down rather than re-picked here. */
  dropped?: File | null;
  /** Said once the dropped photo has been taken, so the page can let it go. */
  onTook?: () => void;
}) {
  const [faces, setFaces] = useState<Avatar[] | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<"upload" | "build" | "pick" | null>(null);
  const [since, setSince] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const preview_ = useRef<string | null>(null);

  // The object URL is a handle on memory, not a string: letting it go is this
  // component's job and nobody else's.
  useEffect(() => {
    preview_.current = preview;
  }, [preview]);
  useEffect(
    () => () => {
      if (preview_.current) URL.revokeObjectURL(preview_.current);
    },
    [],
  );

  const load = useCallback(async () => {
    try {
      const res = await fetch(URL_BASE);
      const body = (await res.json()) as { avatars?: Avatar[]; chosen?: Chosen | null; error?: string };
      if (!res.ok) return;
      setFaces(body.avatars ?? []);
      setChosen(body.chosen ?? null);
    } catch {
      setFaces([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Keep asking whether the new face has finished building. */
  const waitForBuild = useCallback(
    async (id: string) => {
      const began = Date.now();
      setBusy("build");
      for (;;) {
        await new Promise((r) => setTimeout(r, BUILD_POLL_MS));
        setSince(Date.now() - began);
        try {
          const res = await fetch(`${URL_BASE}?id=${encodeURIComponent(id)}`);
          const body = (await res.json()) as { avatar?: Avatar };
          if (body.avatar?.ready) break;
        } catch {
          /* a dropped poll is not a failed build; keep asking */
        }
        if (Date.now() - began > BUILD_GIVE_UP_MS) {
          // Not a failure: Anam has it, it is simply slower than their own
          // stated time. Say that rather than implying the photo was rejected.
          setError("His face is still building at Anam. It'll be in the list shortly — you can start him then.");
          break;
        }
      }
      setBusy(null);
      setSince(0);
      await load();
      onChosen();
    },
    [load, onChosen],
  );

  const upload = useCallback(
    async (file: File) => {
      const wrong = checkPhoto({ type: file.type, size: file.size, name: file.name });
      if (wrong) {
        setError(wrong);
        return;
      }
      setError(null);
      if (preview_.current) URL.revokeObjectURL(preview_.current);
      setPreview(URL.createObjectURL(file));
      setBusy("upload");
      try {
        const form = new FormData();
        form.set("photo", file);
        form.set("name", file.name.replace(/\.[a-z0-9]+$/i, "") || "My face");
        const res = await fetch(URL_BASE, { method: "POST", body: form });
        const body = (await res.json().catch(() => ({}))) as { avatar?: Avatar; error?: string };
        if (!res.ok || !body.avatar) {
          setError(body.error || "Anam refused that photo.");
          setBusy(null);
          return;
        }
        setChosen({ id: body.avatar.id, name: body.avatar.name, image: body.avatar.image });
        if (body.avatar.ready) {
          setBusy(null);
          await load();
          onChosen();
        } else {
          await waitForBuild(body.avatar.id);
        }
      } catch {
        setError("That photo didn't reach Anam. Check the connection and try again.");
        setBusy(null);
      }
    },
    [load, onChosen, waitForBuild],
  );

  const choose = useCallback(
    async (a: Avatar) => {
      setBusy("pick");
      setError(null);
      try {
        const res = await fetch(URL_BASE, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: a.id, name: a.name, image: a.image }),
        });
        const body = (await res.json().catch(() => ({}))) as { chosen?: Chosen; error?: string };
        if (!res.ok) {
          setError(body.error || "That face couldn't be chosen.");
          return;
        }
        setChosen(body.chosen ?? { id: a.id, name: a.name, image: a.image });
        onChosen();
      } finally {
        setBusy(null);
      }
    },
    [onChosen],
  );

  // A photo dropped on the page is the same upload as one chosen here. It is
  // taken once - `onTook` lets the page drop its reference - and never while
  // another upload is already running, or the second would race the first.
  const took = useRef<File | null>(null);
  useEffect(() => {
    if (!dropped || busy !== null || took.current === dropped) return;
    took.current = dropped;
    void upload(dropped);
    onTook?.();
  }, [dropped, busy, upload, onTook]);

  const working = busy !== null;
  const shown = preview || chosen?.image || null;

  return (
    <div className="rta-faces">
      <div className="rta-faces-main">
        <div className="rta-face-preview" data-has={Boolean(shown)}>
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element -- a blob URL or Anam's own expiring still; neither can be optimised
            <img src={shown} alt={chosen ? `The face he'll wear: ${chosen.name}` : "The photo you picked"} />
          ) : (
            <Sparkles size={28} aria-hidden />
          )}
        </div>

        <div className="rta-face-words">
          <h3 className="rta-face-title">{chosen ? `He'll wear ${chosen.name}` : "Give him your own face"}</h3>
          <p className="rta-face-line">
            {busy === "build"
              ? buildingLine(since)
              : busy === "upload"
                ? "Sending your photo to Anam…"
                : limitsLine()}
          </p>

          <div className="rta-face-acts">
            <button
              className="rta-btn"
              data-kind="strong"
              onClick={() => input.current?.click()}
              disabled={working}
            >
              {working ? <Loader2 size={17} className="rta-spin" aria-hidden /> : <ImagePlus size={17} aria-hidden />}
              {busy === "build" ? "Building his face" : chosen ? "Upload a different photo" : "Upload a photo"}
            </button>
            <button className="rta-btn" onClick={() => setOpen((v) => !v)} disabled={working}>
              <Users size={17} aria-hidden />
              {open ? "Hide the faces" : `Pick a ready-made face${faces?.length ? ` (${faces.length})` : ""}`}
            </button>
          </div>

          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="rta-face-file"
            aria-label="Choose a photo of the face he should wear"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
        </div>
      </div>

      {error && (
        <p className="rta-face-error" role="alert">
          <CircleAlert size={16} aria-hidden /> {error}
        </p>
      )}

      {open && (
        <div className="rta-face-grid" aria-label="Faces in this Anam account">
          {faces === null ? (
            <p className="rta-face-line">Reading the faces in your Anam account…</p>
          ) : faces.length === 0 ? (
            <p className="rta-face-line">
              There are no faces in this Anam account yet — uploading a photo makes the first one.
            </p>
          ) : (
            faces.map((a) => (
              <button
                key={a.id}
                className="rta-face-tile"
                data-on={chosen?.id === a.id}
                disabled={working}
                onClick={() => void choose(a)}
              >
                {a.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Anam's own expiring still
                  <img src={a.image} alt="" />
                ) : (
                  <span className="rta-face-tile-blank" aria-hidden />
                )}
                <span className="rta-face-tile-name">{a.name}</span>
                {!a.ready && <span className="rta-face-tile-busy">still building</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
