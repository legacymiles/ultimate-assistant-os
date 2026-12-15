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
import { CircleAlert, Crop, ImagePlus, Loader2, Sparkles, Upload, Users } from "lucide-react";

import {
  BUILD_GIVE_UP_MS,
  BUILD_POLL_MS,
  buildingLine,
  checkPhoto,
  limitsLine,
  type Avatar,
} from "@/lib/realtime-agent/avatar";
import {
  checkSize,
  hasWarnings,
  notesFor,
  squareCrop,
  type PhotoNote,
  type PhotoRead,
} from "@/lib/realtime-agent/photoCheck";
import type { Presents } from "@/lib/realtime-agent/voices";

const URL_BASE = "/api/realtime-agent/anam/avatar";
const CHECK_URL = "/api/realtime-agent/photo/check";
/** Notes are kept per face so the checks still show after a reload. Words only, never the photo. */
const NOTES_KEY = (id: string) => `realtime-agent:photo-notes:${id}`;

/** The pixel size of a picture, read in the browser. */
async function sizeOf(file: Blob): Promise<{ w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(file);
    const px = { w: bmp.width, h: bmp.height };
    bmp.close();
    return px;
  } catch {
    return null;
  }
}

/** A small JPEG copy for the picture model: longest side 512 px. */
async function smallCopy(file: Blob): Promise<string | null> {
  try {
    const bmp = await createImageBitmap(file);
    const { w, h } = checkSize(bmp.width, bmp.height);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d")?.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    return c.toDataURL("image/jpeg", 0.85);
  } catch {
    return null;
  }
}

/** Squared from the top and scaled to Anam's 1152 x 1152, as a JPEG. */
async function squared(file: File): Promise<File | null> {
  try {
    const bmp = await createImageBitmap(file);
    const cut = squareCrop(bmp.width, bmp.height);
    const c = document.createElement("canvas");
    c.width = cut.out;
    c.height = cut.out;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, cut.sx, cut.sy, cut.side, cut.side, 0, 0, cut.out, cut.out);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.92));
    if (!blob) return null;
    return new File([blob], file.name.replace(/\.[a-z0-9]+$/i, "") + "-square.jpg", { type: "image/jpeg" });
  } catch {
    return null;
  }
}

async function readPhoto(body: { image?: string; url?: string }): Promise<PhotoRead | null> {
  try {
    const res = await fetch(CHECK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const out = (await res.json()) as { read?: PhotoRead | null };
    return out.read ?? null;
  } catch {
    return null;
  }
}

function saveNotes(id: string, notes: PhotoNote[]) {
  try {
    localStorage.setItem(NOTES_KEY(id), JSON.stringify(notes));
  } catch {
    /* a full or blocked storage only costs the badges after a reload */
  }
}

function loadNotes(id: string): PhotoNote[] | null {
  try {
    const raw = localStorage.getItem(NOTES_KEY(id));
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(v) ? (v as PhotoNote[]) : null;
  } catch {
    return null;
  }
}

/** A photo that has been checked and is waiting for the owner's say-so. */
interface Pending {
  file: File;
  notes: PhotoNote[];
  presents: Presents;
  enlarged: boolean;
}

interface Chosen {
  id: string;
  name: string;
  image: string | null;
}

export function AnamFacePicker({
  onChosen,
  dropped,
  onTook,
  onRead,
  tall = false,
}: {
  onChosen: () => void;
  /**
   * Told how a face reads once it is the one he wears — used by the "Your own
   * face" agent to pick a matching voice. Left out, no read is asked for a
   * ready-made face.
   */
  onRead?: (faceId: string, presents: Presents) => void;
  /** The tall column layout: a large face with the checks pinned over it. */
  tall?: boolean;
  /** A photo dropped on the page, handed down rather than re-picked here. */
  dropped?: File | null;
  /** Said once the dropped photo has been taken, so the page can let it go. */
  onTook?: () => void;
}) {
  const [faces, setFaces] = useState<Avatar[] | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<"check" | "upload" | "build" | "pick" | null>(null);
  const [since, setSince] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [notes, setNotes] = useState<PhotoNote[] | null>(null);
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

  // The checks made when this face was built, if they were made on this device.
  useEffect(() => {
    if (pending) return;
    setNotes(chosen ? loadNotes(chosen.id) : null);
  }, [chosen, pending]);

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

  /** Send a photo the owner has already seen the checks for. */
  const send = useCallback(
    async (file: File, checked: { notes: PhotoNote[]; presents: Presents } | null) => {
      setPending(null);
      setError(null);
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
        if (checked) {
          saveNotes(body.avatar.id, checked.notes);
          setNotes(checked.notes);
          onRead?.(body.avatar.id, checked.presents);
        }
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
    [load, onChosen, onRead, waitForBuild],
  );

  /**
   * Check a photo before it becomes a face: its size here, its smile, crop and
   * background by a picture model reading a small copy. A clean photo goes
   * straight on; one with something worth fixing waits with the reasons and
   * the buttons that fix them — the owner can still build it as it is.
   */
  const upload = useCallback(
    async (file: File, enlarged = false) => {
      const wrong = checkPhoto({ type: file.type, size: file.size, name: file.name });
      if (wrong) {
        setError(wrong);
        return;
      }
      setError(null);
      if (preview_.current) URL.revokeObjectURL(preview_.current);
      setPreview(URL.createObjectURL(file));
      setBusy("check");
      const [px, copy] = await Promise.all([sizeOf(file), smallCopy(file)]);
      const read = copy ? await readPhoto({ image: copy }) : null;
      const found = notesFor(px, read);
      if (enlarged) {
        found.push({ id: "enlarged", ok: false, text: "Enlarged to fit — a bigger original will look sharper" });
      }
      setBusy(null);
      const checked = { notes: found, presents: read?.presents ?? ("unsure" as Presents) };
      setNotes(found);
      if (hasWarnings(found)) {
        setPending({ file, ...checked, enlarged });
        return;
      }
      await send(file, checked);
    },
    [send],
  );

  const fixSize = useCallback(async () => {
    if (!pending) return;
    const file = await squared(pending.file);
    if (!file) {
      setError("That photo couldn't be resized here. Try a different one.");
      return;
    }
    const px = await sizeOf(pending.file);
    await upload(file, Boolean(px && Math.min(px.w, px.h) < 1152));
  }, [pending, upload]);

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
        // A ready-made face has no photo here, only Anam's still: read that,
        // so a woman's face from the gallery gets a woman's voice too.
        if (onRead) {
          const read = a.image ? await readPhoto({ url: a.image }) : null;
          onRead(a.id, read?.presents ?? "unsure");
        }
      } finally {
        setBusy(null);
      }
    },
    [onChosen, onRead],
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
  const shownNotes = pending?.notes ?? notes;
  const line =
    busy === "check"
      ? "Checking the photo — smile, crop, background and size…"
      : busy === "build"
        ? buildingLine(since)
        : busy === "upload"
          ? "Sending your photo to Anam…"
          : pending
            ? "A couple of things will make him look more like you. Fix them, or build it as it is."
            : limitsLine();

  const badges = shownNotes && shownNotes.length > 0 && (
    <ul className="rta-checks" aria-label="Photo check">
      {shownNotes.map((n) => (
        <li key={n.id} className="rta-check" data-ok={n.ok} data-fix={Boolean(n.fix)}>
          <span className="rta-check-dot" aria-hidden />
          <span className="rta-check-text">
            <span className="rta-sr">{n.ok ? "Fine: " : "Worth fixing: "}</span>
            {n.text}
          </span>
          {pending && n.fix === "resize" && (
            <button className="rta-btn" data-size="sm" onClick={() => void fixSize()} disabled={working}>
              <Crop size={16} aria-hidden /> Fix it
            </button>
          )}
          {n.fix === "new" && (pending || !working) && (
            <button className="rta-btn" data-size="sm" onClick={() => input.current?.click()} disabled={working}>
              <ImagePlus size={16} aria-hidden /> New photo
            </button>
          )}
        </li>
      ))}
    </ul>
  );

  const acts = (
    <div className="rta-face-acts">
      {pending ? (
        <button
          className="rta-btn"
          data-kind="strong"
          onClick={() => void send(pending.file, { notes: pending.notes, presents: pending.presents })}
          disabled={working}
        >
          <Upload size={17} aria-hidden /> Build it as it is
        </button>
      ) : (
        <button className="rta-btn" data-kind="strong" onClick={() => input.current?.click()} disabled={working}>
          {working ? <Loader2 size={17} className="rta-spin" aria-hidden /> : <ImagePlus size={17} aria-hidden />}
          {busy === "check"
            ? "Checking the photo"
            : busy === "build"
              ? "Building his face"
              : chosen
                ? "Upload a different photo"
                : "Upload a photo"}
        </button>
      )}
      <button className="rta-btn" onClick={() => setOpen((v) => !v)} disabled={working}>
        <Users size={17} aria-hidden />
        {open ? "Hide the faces" : `Pick a ready-made face${faces?.length ? ` (${faces.length})` : ""}`}
      </button>
    </div>
  );

  const fileInput = (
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
  );

  const grid = open && (
    <div className="rta-face-grid" aria-label="Faces in this Anam account">
      {faces === null ? (
        <p className="rta-face-line">Reading the faces in your Anam account…</p>
      ) : faces.length === 0 ? (
        <p className="rta-face-line">There are no faces in this Anam account yet — uploading a photo makes the first one.</p>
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
  );

  const errorLine = error && (
    <p className="rta-face-error" role="alert">
      <CircleAlert size={16} aria-hidden /> {error}
    </p>
  );

  const picture = shown ? (
    // eslint-disable-next-line @next/next/no-img-element -- a blob URL or Anam's own expiring still; neither can be optimised
    <img src={shown} alt={chosen && !pending ? `The face he'll wear: ${chosen.name}` : "The photo you picked"} />
  ) : (
    <Sparkles size={28} aria-hidden />
  );

  if (tall) {
    return (
      <div className="rta-faces" data-tall>
        <div className="rta-face-tall" data-has={Boolean(shown)}>
          {picture}
          {busy === "check" && (
            <span className="rta-face-scan" role="status">
              <Loader2 size={18} className="rta-spin" aria-hidden /> Checking the photo
            </span>
          )}
          {badges}
        </div>
        <p className="rta-face-line">{line}</p>
        {acts}
        {fileInput}
        {errorLine}
        {grid}
      </div>
    );
  }

  return (
    <div className="rta-faces">
      <div className="rta-faces-main">
        <div className="rta-face-preview" data-has={Boolean(shown)}>
          {picture}
        </div>

        <div className="rta-face-words">
          <h3 className="rta-face-title">{chosen && !pending ? `He'll wear ${chosen.name}` : "Give him your own face"}</h3>
          <p className="rta-face-line">{line}</p>
          {acts}
          {fileInput}
        </div>
      </div>
      {badges}
      {errorLine}
      {grid}
    </div>
  );
}
