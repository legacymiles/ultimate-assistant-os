"use client";

// "Use my own video" — the page half. Talks to Jarvis's PC helper on this PC
// (tools/jarvis-bridge, 127.0.0.1:42020) the way useFace/launch.ts already do:
// `probe` to see it, `call` for the JSON routes. The upload is the one
// exception: it sends the raw video bytes straight to the helper with an XHR,
// for upload progress — so the video goes from this browser to this PC and
// never to the website's server or any cloud.

import { useCallback, useEffect, useRef, useState } from "react";
import { autoPair, BRIDGE_URL, BridgeError, call, connectPc, probe, readToken } from "@/lib/new-jarvis/bridge";
import { checkVideo, helperProblem, isWorking, uploadType, type OwnStatus, type Wear } from "./ownVideo";

export type HelperState = "checking" | "connected" | "offline" | "old";

export interface OwnVideo {
  /** Whether Jarvis's PC helper can be reached from this page. */
  helper: HelperState;
  /** Why it can't, in words — shown as is. */
  helperWhy: string;
  /** The last answer from the helper, or null before the first. */
  status: OwnStatus | null;
  /** 0–1 while the bytes are going to the PC, null otherwise. */
  uploaded: number | null;
  /** Why the last send or switch was refused, or "". */
  error: string;
  /** Usable-but-not-ideal note about the chosen clip, or "". */
  hint: string;
  /** Send a clip to the PC and start making the face. */
  send: (file: File) => Promise<boolean>;
  /** Which face the Local agent wears. Restarts him when he is live. */
  wear: (choice: Wear) => Promise<boolean>;
  /** Look again (after starting the helper, say). */
  refresh: () => void;
  /** The "Connect to my PC" press: opens the relay window and pairs. Call from a click. */
  connect: () => Promise<void>;
  /** A switch is on its way to the PC. */
  switching: boolean;
}

const POLL_MS = 2_000;

/** How long the clip is, as the browser reads it; null when it can't tell. */
function readSeconds(file: File): Promise<number | null> {
  return new Promise((done) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    let settled = false;
    const end = (n: number | null) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      v.removeAttribute("src");
      done(n);
    };
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => end(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => end(null);
    setTimeout(() => end(null), 6_000);
    v.src = url;
  });
}

/** The raw upload. Resolves with the helper's answer, or a BridgeError. */
function put(file: File, token: string, onProgress: (f: number) => void): Promise<OwnStatus> {
  return new Promise((done, fail) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${BRIDGE_URL}/face/own/upload`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("Content-Type", uploadType(file.type, file.name));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let data: { error?: string } & Partial<OwnStatus> = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        /* the status code still says enough */
      }
      if (xhr.status >= 200 && xhr.status < 300) done(data as OwnStatus);
      else fail(new BridgeError(data.error ?? `The PC helper answered ${xhr.status}.`, xhr.status));
    };
    xhr.onerror = () => fail(new BridgeError("The video couldn't reach your PC.", 0));
    xhr.onabort = () => fail(new BridgeError("The upload was stopped.", 0));
    xhr.send(file);
  });
}

export function useOwnVideo(opts: { onReady?: () => void } = {}): OwnVideo {
  const [helper, setHelper] = useState<HelperState>("checking");
  const [helperWhy, setHelperWhy] = useState("");
  const [status, setStatus] = useState<OwnStatus | null>(null);
  const [uploaded, setUploaded] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [switching, setSwitching] = useState(false);
  const [look, setLook] = useState(0);
  const onReady = useRef(opts.onReady);
  onReady.current = opts.onReady;
  const wasWorking = useRef(false);

  // A build finishing is the moment the page wants to know about.
  useEffect(() => {
    const working = isWorking(status?.state);
    if (wasWorking.current && !working && status?.state === "ready") onReady.current?.();
    wasWorking.current = working;
  }, [status?.state]);

  const readStatus = useCallback(async (): Promise<boolean> => {
    try {
      const s = await call<OwnStatus>("face/own/status");
      setStatus(s);
      setHelper("connected");
      setHelperWhy("");
      return true;
    } catch (e) {
      const err = e as BridgeError;
      setHelper(err.status === 404 ? "old" : "offline");
      setHelperWhy(helperProblem(err.status ?? 0, err.message));
      return false;
    }
  }, []);

  // Look once on open, and again whenever asked.
  useEffect(() => {
    let dead = false;
    void (async () => {
      setHelper("checking");
      const health = await probe();
      if (dead) return;
      if (!health.up || !health.paired) {
        setHelper("offline");
        setHelperWhy(health.problem ?? "Jarvis's PC helper isn't running on this computer.");
        return;
      }
      await readStatus();
    })();
    return () => {
      dead = true;
    };
  }, [look, readStatus]);

  // Follow a build every 2 s while it runs.
  const working = isWorking(status?.state);
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => void readStatus(), POLL_MS);
    return () => clearInterval(t);
  }, [working, readStatus]);

  const send = useCallback(
    async (file: File) => {
      setError("");
      setHint("");
      const seconds = await readSeconds(file);
      const check = checkVideo(file, seconds);
      if (!check.ok) {
        setError(check.problem ?? "That video can't be used.");
        return false;
      }
      setHint(check.hint ?? "");

      let token = readToken();
      if (!token && (await autoPair())) token = readToken();
      if (!token) {
        setError(helperProblem(401, ""));
        return false;
      }
      setUploaded(0);
      try {
        let answer: OwnStatus;
        try {
          answer = await put(file, token, setUploaded);
        } catch (e) {
          // A stale token (the helper was reinstalled) re-pairs once.
          if ((e as BridgeError).status === 401 && (await autoPair()) && readToken() !== token) {
            setUploaded(0);
            answer = await put(file, readToken(), setUploaded);
          } else throw e;
        }
        setStatus(answer);
        return true;
      } catch (e) {
        const err = e as BridgeError;
        if (err.status === 0) {
          // Most likely the browser blocked the direct route; the relay window can't carry a video.
          setError("Your video couldn't reach your PC. Make sure Jarvis's PC helper is running and this site is allowed to reach your PC, then try again.");
        } else {
          setError(helperProblem(err.status ?? 0, err.message));
        }
        void readStatus();
        return false;
      } finally {
        setUploaded(null);
      }
    },
    [readStatus],
  );

  const wear = useCallback(async (choice: Wear) => {
    setError("");
    setSwitching(true);
    try {
      const s = await call<OwnStatus>("face/own/wear", { wear: choice });
      setStatus(s);
      return true;
    } catch (e) {
      const err = e as BridgeError;
      setError(helperProblem(err.status ?? 0, err.message));
      return false;
    } finally {
      setSwitching(false);
    }
  }, []);

  const refresh = useCallback(() => setLook((n) => n + 1), []);

  const connect = useCallback(async () => {
    await connectPc();
    setLook((n) => n + 1);
  }, []);

  return { helper, helperWhy, status, uploaded, error, hint, send, wear, refresh, connect, switching };
}
