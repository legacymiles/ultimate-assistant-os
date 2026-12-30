import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetPhonon, phononBody, phononHere, phononSpeak, phononUrl, PROBE_MS, speakFirst } from "./localPhonon";

const audio = (type = "audio/wav") => new Response(new Blob(["x"], { type }), { headers: { "content-type": type } });

beforeEach(() => forgetPhonon());

describe("phononBody", () => {
  it("renames voiceId to Phonon's own field — the whole point of the file", () => {
    const out = phononBody({ text: "hi", voiceId: "Easton", speed: 1.1 });
    expect(out).toMatchObject({ text: "hi", voice: "Easton", speed: 1.1, format: "mp3" });
    expect(out.voiceId).toBeUndefined();
  });

  it("leaves the voice out when none was picked, so Phonon uses its default", () => {
    expect(phononBody({ text: "hi", voiceId: "default" }).voice).toBeUndefined();
    expect(phononBody({ text: "hi" }).voice).toBeUndefined();
  });

  it("asks for the format the caller needs (the lip-synced face reads WAV)", () => {
    expect(phononBody({ text: "hi" }, "wav").format).toBe("wav");
  });
});

describe("phononUrl", () => {
  it("is the local server unless this device saved another", () => {
    expect(phononUrl(() => null)).toBe("http://127.0.0.1:8123");
    expect(phononUrl(() => "http://127.0.0.1:9000/")).toBe("http://127.0.0.1:9000");
    expect(phononUrl(() => "nonsense")).toBe("http://127.0.0.1:8123");
  });
});

describe("phononHere", () => {
  it("asks once, then remembers for the probe window", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    let now = 1000;
    expect(await phononHere(() => now, f as unknown as typeof fetch)).toBe(true);
    expect(await phononHere(() => now, f as unknown as typeof fetch)).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
    now += PROBE_MS + 1;
    await phononHere(() => now, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("is false when nothing is listening — a phone, or the server off", async () => {
    const f = vi.fn(async () => {
      throw new Error("Failed to fetch");
    });
    expect(await phononHere(Date.now, f as unknown as typeof fetch)).toBe(false);
  });
});

describe("phononSpeak", () => {
  it("returns the audio Phonon made", async () => {
    const sent: RequestInit[] = [];
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      if (init) sent.push(init);
      return String(url).endsWith("/health") ? new Response("{}") : audio();
    });
    const blob = await phononSpeak({ text: "hi", voiceId: "Easton" }, "mp3", f as unknown as typeof fetch);
    expect(blob).toBeInstanceOf(Blob);
    // The health probe carries no body; the one that does is the sentence.
    const spoken = sent.find((i) => i.body);
    expect(JSON.parse(String(spoken?.body))).toMatchObject({ voice: "Easton" });
  });

  it("is null, never a throw, when there is no Phonon — the next voice must still answer", async () => {
    const f = vi.fn(async () => {
      throw new Error("refused");
    });
    await expect(phononSpeak({ text: "hi" }, "mp3", f as unknown as typeof fetch)).resolves.toBeNull();
  });

  it("is null when it answers an error, and stays available for the next sentence", async () => {
    const f = vi.fn(async (url: string) =>
      String(url).endsWith("/health") ? new Response("{}") : new Response('{"error":"x"}', { status: 500 }),
    );
    expect(await phononSpeak({ text: "hi" }, "mp3", f as unknown as typeof fetch)).toBeNull();
    expect(await phononHere(Date.now, f as unknown as typeof fetch)).toBe(true);
  });
});

describe("speakFirst — Phonon before anything else", () => {
  const route = (url: string) => (url.endsWith("/health") ? "health" : url.endsWith("/v1/tts") ? "phonon" : url);

  it("speaks with Phonon when it is here, and never asks /api/tts", async () => {
    const seen: string[] = [];
    const f = vi.fn(async (url: string) => {
      seen.push(route(url));
      return route(url) === "health" ? new Response("{}") : audio();
    });
    const res = await speakFirst({ text: "hi", voiceId: "Easton" }, { fetcher: f as unknown as typeof fetch });
    expect(res.headers.get("x-voice")).toBe("phonon");
    expect(seen).toEqual(["health", "phonon"]);
  });

  it("falls to /api/tts only when Phonon is not answering", async () => {
    const seen: string[] = [];
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      seen.push(route(url));
      if (route(url) === "health") throw new Error("refused");
      expect(JSON.parse(String(init?.body))).toMatchObject({ text: "hi", voiceId: "Easton" });
      return audio("audio/mpeg");
    });
    const res = await speakFirst({ text: "hi", voiceId: "Easton" }, { fetcher: f as unknown as typeof fetch });
    expect(seen).toEqual(["health", "/api/tts"]);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
  });

  it("answers fallback without a request when the caller knows the server has no voice", async () => {
    const f = vi.fn(async () => {
      throw new Error("refused");
    });
    const res = await speakFirst({ text: "hi" }, { server: false, fetcher: f as unknown as typeof fetch });
    expect(await res.json()).toEqual({ fallback: true });
    expect(f).toHaveBeenCalledTimes(1); // the health probe only
  });
});
