import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as podModule from "./pod";
import {
  GPU_CHOICES,
  POD_IDLE_SECONDS,
  POD_NAME,
  PodError,
  getPod,
  getPodLive,
  isBilling,
  isConfigured,
  isPending,
  missingSetup,
  pickDataCenter,
  pickVolume,
  hisVolumes,
  isNear,
  pickGpu,
  podEndpoint,
  podEnv,
  podRelay,
  podRequest,
  startPod,
  stopPod,
  turnCredentials,
  type CatalogGpu,
  type Pod,
} from "./pod";
import { POD_BOOT_SCRIPT } from "./podBoot.generated";
import { PAGE_GONE_MS, SETUP_GONE_MS, pageGone } from "./podState";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const pod = (over: Partial<Pod> = {}): Pod => ({
  id: "pod123",
  name: POD_NAME,
  status: "RUNNING",
  cost: 0.89,
  ports: ["8010/http"],
  runtime: null,
  ...over,
});

const wake = {
  bootUrl: "https://hub.example/api/realtime-agent/pod/boot?k=abc",
  sourceUrl: "https://storage.example/alex.mp4",
  turn: { urls: ["turn:199.0.0.1:3478?transport=tcp"], username: "1:rta", credential: "pw" },
};

/** A fake RunPod: answers by method + path, and records every call. */
function fakeRunPod(routes: Record<string, unknown | ((body: unknown) => unknown)>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fn = vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = url.replace("https://api.runpod.io/v2", "").replace(/\?.*$/, "");
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    const hit = routes[`${method} ${path}`];
    if (hit === undefined) return json({ error: "no such route" }, 404);
    const out = typeof hit === "function" ? (hit as (b: unknown) => unknown)(body) : hit;
    return out instanceof Response ? out : json(out);
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

const stock = (id: string, dcs: [string, string][], price = 0.89): CatalogGpu => ({
  id,
  secure: true,
  price: { secure: price },
  dataCenters: dcs.map(([dc, availability]) => ({ id: dc, availability })),
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the destructive call is simply absent", () => {
  it("exports no terminate, delete or destroy, and nothing that touches a volume's life", () => {
    const names = Object.keys(podModule).map((n) => n.toLowerCase());
    for (const banned of ["terminate", "destroy", "deletepod", "remove", "deletevolume"]) {
      expect(names.some((n) => n.includes(banned))).toBe(false);
    }
  });

  it("never sends a DELETE to a network volume", () => {
    const src = readFileSync(new URL("./pod.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/network-volumes\/[^"`]*["`][^)]*DELETE/);
    // Two, and both are pods: the stuck one it replaces, and one left behind in
    // the wrong data centre. Never a drive - that is the owner's data.
    expect(src.match(/method: "DELETE"/g)?.length ?? 0).toBe(2);
  });
});

describe("states", () => {
  it("counts every state that costs compute, and only those", () => {
    expect(["RUNNING", "STARTING", "PROVISIONING"].every((s) => isBilling(s as Pod["status"]))).toBe(true);
    expect(["EXITED", "TERMINATED", "ERROR"].some((s) => isBilling(s as Pod["status"]))).toBe(false);
    expect(isPending("STARTING")).toBe(true);
    expect(isPending("RUNNING")).toBe(false);
  });

  it("talks to him through RunPod's proxy, only once he is running", () => {
    expect(podEndpoint(pod())).toBe("https://pod123-8010.proxy.runpod.net");
    expect(podEndpoint(pod({ status: "STARTING" }))).toBeNull();
  });
});

describe("configuration", () => {
  it("needs only the key: the pod and its drive are made on the first start", () => {
    vi.stubEnv("RUNPOD_API_KEY", "k");
    expect(isConfigured()).toBe(true);
    expect(missingSetup()).toBeNull();
    vi.stubEnv("RUNPOD_API_KEY", "");
    expect(isConfigured()).toBe(false);
    expect(missingSetup()).toContain("RUNPOD_API_KEY");
  });
});

describe("picking the card", () => {
  it("takes the best-stocked choice in the drive's data centre, earlier choices winning a tie", () => {
    const cat = [
      stock(GPU_CHOICES[0], [["US-IL-1", "LOW"]]),
      stock(GPU_CHOICES[1], [["US-IL-1", "LOW"]]),
      stock(GPU_CHOICES[2], [["EUR-IS-2", "HIGH"]]),
    ];
    expect(pickGpu(cat, "US-IL-1")?.id).toBe(GPU_CHOICES[0]);
    expect(pickGpu(cat, "EUR-IS-2")?.id).toBe(GPU_CHOICES[2]);
    expect(pickGpu(cat, "US-TX-3")).toBeNull();
    cat[1].dataCenters![0].availability = "HIGH";
    expect(pickGpu(cat, "US-IL-1")?.id).toBe(GPU_CHOICES[1]);
  });

  it("puts a new drive where a card is actually free, North America first", () => {
    expect(pickDataCenter([stock(GPU_CHOICES[0], [["US-IL-1", "LOW"]])])).toBe("US-IL-1");
    // This is live video relayed through the pod, so distance costs more than
    // price does: with both free, it must not cross the Atlantic.
    expect(pickDataCenter([stock(GPU_CHOICES[0], [["US-IL-1", "LOW"], ["EU-RO-1", "HIGH"]])])).toBe("US-IL-1");
    // Europe is still there to land on when no American card is free at all.
    expect(pickDataCenter([stock(GPU_CHOICES[0], [["EU-RO-1", "LOW"]])])).toBe("EU-RO-1");
    expect(pickDataCenter([])).toBeNull();
  });

  it("uses a near drive even when a far one is already set up", () => {
    const far = { id: "v1", name: "realtime-agent-alex", dataCenter: "EU-RO-1", size: 30 };
    const near = { id: "v2", name: "realtime-agent-alex-us-il-1", dataCenter: "US-IL-1", size: 30 };
    // A drive cannot move, so the set-up far one is worth less than the latency
    // it would lock in: this is what made the owner's try still come from Romania.
    expect(pickVolume([far, near])?.id).toBe("v2");
    expect(pickVolume([near])?.id).toBe("v2");
    // Nothing near: say so, and let startPod decide whether to fall back.
    expect(pickVolume([far])).toBeNull();
    expect(pickVolume([])).toBeNull();
  });

  it("knows which drives are his, and which are close enough", () => {
    const mine = hisVolumes([
      { id: "a", name: "realtime-agent-alex", dataCenter: "EU-RO-1", size: 30 },
      { id: "b", name: "realtime-agent-alex-us-il-1", dataCenter: "US-IL-1", size: 30 },
      { id: "c", name: "someone-elses-drive", dataCenter: "US-IL-1", size: 30 },
    ]);
    expect(mine.map((v) => v.id)).toEqual(["a", "b"]);
    expect(isNear({ dataCenter: "US-KS-2" })).toBe(true);
    expect(isNear({ dataCenter: "CA-MTL-1" })).toBe(true);
    expect(isNear({ dataCenter: "EU-RO-1" })).toBe(false);
    expect(isNear({})).toBe(false);
  });

  it("ignores a card it never chose", () => {
    expect(pickGpu([stock("NVIDIA H100 80GB HBM3", [["US-IL-1", "HIGH"]])], "US-IL-1")).toBeNull();
  });
});

describe("the pod it makes", () => {
  it("boots from the hub, mounts the drive, opens its ports, and carries the minute rule", () => {
    const req = podRequest(GPU_CHOICES[0], { id: "vol1", dataCenter: "US-IL-1" }, wake);
    expect(req.name).toBe(POD_NAME);
    expect(req.cloud).toBe("SECURE");
    expect(req.ports).toEqual(["8010/http", "8011/http", "3478/tcp"]);
    expect(req.mounts).toEqual({ network: [{ volumeId: "vol1", path: "/workspace" }] });
    expect(req.dataCenterIds).toEqual(["US-IL-1"]);
    expect(req.env.POD_IDLE_SECONDS).toBe(String(POD_IDLE_SECONDS));
    expect(POD_IDLE_SECONDS).toBe(60);
    expect(req.env.TURN_URLS).toContain("transport=tcp");
    expect(req.cmd.join(" ")).toContain("$BOOT_URL");
  });

  it("runs its own relay when there is none elsewhere, with this start's secret", () => {
    const own = podRequest(GPU_CHOICES[0], { id: "vol1", dataCenter: "US-IL-1" }, { ...wake, turn: null, turnSecret: "sek" });
    expect(own.env.TURN_SECRET).toBe("sek");
    expect(own.env.TURN_URLS).toBeUndefined();
    // A relay elsewhere wins: the pod is not told to run one.
    const req = podRequest(GPU_CHOICES[0], { id: "vol1", dataCenter: "US-IL-1" }, { ...wake, turnSecret: "sek" });
    expect(req.env.TURN_SECRET).toBeUndefined();
    expect(POD_BOOT_SCRIPT).toContain("turnserver --listening-port 3478");
    expect(POD_BOOT_SCRIPT).toContain('--static-auth-secret "$TURN_SECRET"');
  });

  it("hands the browser the pod's relay only once RunPod has given it a public address", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    const tcp = { private: 3478, public: 40123, type: "tcp", ip: "203.0.113.7" };
    expect(podRelay(pod({ runtime: { ports: [tcp] } }), "sek", now)?.urls).toEqual(["turn:203.0.113.7:40123?transport=tcp"]);
    expect(podRelay(pod({ runtime: { ports: [{ ...tcp, public: null }] } }), "sek", now)).toBeNull();
    expect(podRelay(pod({ runtime: null }), "sek", now)).toBeNull();
    expect(podRelay(pod({ status: "STARTING", runtime: { ports: [tcp] } }), "sek", now)).toBeNull();
    expect(podRelay(pod({ runtime: { ports: [tcp] } }), "", now)).toBeNull();
  });

  it("reads a running pod again by id for its live ports", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "k");
    const tcp = { private: 3478, public: 40123, type: "tcp", ip: "203.0.113.7" };
    const rp = fakeRunPod({ "GET /pods": { pods: [pod()] }, "GET /pods/pod123": pod({ runtime: { ports: [tcp] } }) });
    expect((await getPodLive(rp.fn))?.runtime?.ports).toEqual([tcp]);
    const off = fakeRunPod({ "GET /pods": { pods: [pod({ status: "EXITED" })] } });
    expect((await getPodLive(off.fn))?.status).toBe("EXITED");
    expect(off.calls).toHaveLength(1);
  });

  it("is booted by a script that writes the face server and stops itself when nobody talks", () => {
    expect(POD_BOOT_SCRIPT).toContain("cat > /workspace/rta/serve.py");
    expect(POD_BOOT_SCRIPT).toContain("def pod_watchdog");
    expect(POD_BOOT_SCRIPT).toContain("--model musetalk");
    expect(POD_BOOT_SCRIPT).toContain('POD_IDLE_SECONDS="${POD_IDLE_SECONDS:-60}"');
    // A setup that fails or hangs stops the pod itself.
    expect(POD_BOOT_SCRIPT).toMatch(/fail\(\) \{[\s\S]*?stop_me[\s\S]*?sleep infinity/);
    expect(POD_BOOT_SCRIPT).toContain("POD_BOOT_LIMIT:-3600");
    // Weights over many connections: one was too slow to be usable on a pod.
    expect(POD_BOOT_SCRIPT).toContain("-x16 -s16");
    // MuseTalk imports face_recognition, which LiveTalking does not declare.
    expect(POD_BOOT_SCRIPT).toContain("pip install -q dlib-bin face-recognition-models");
    expect(POD_BOOT_SCRIPT).toContain("--no-deps face_recognition");
    expect(POD_BOOT_SCRIPT).toContain('[ ! -f "$WORK/.face-deps" ]');
    // The quiet clock only counts once somebody has actually reached him.
    expect(POD_BOOT_SCRIPT).toContain("POD_FIRST_CONNECT_SECONDS");
    expect(POD_BOOT_SCRIPT).toContain("POD_IDLE if _talked else max(POD_IDLE, POD_FIRST_CONNECT)");
    // Haru, pinned to revisions that were checked to resolve before they were written down.
    expect(POD_BOOT_SCRIPT).toContain("higurashi-ai/Haru-4B");
    expect(POD_BOOT_SCRIPT).toContain("HARU_REV=8d6e83bcd3701a76fc27a764965665da1df7da78");
    expect(POD_BOOT_SCRIPT).toContain("HARU_SRC=69442f20726c72d72c43e8ed09328dfe2aec1772");
  });

  // Alex answered on Dec 6 with no Haru at all, so Haru is the part that may go
  // wrong: a 10.5 GB download, a git clone and a pip install, any of which can
  // fail on a given day. None of them may take the working agent down with them.
  it("never lets Haru stop the pod", () => {
    const haru = POD_BOOT_SCRIPT.slice(
      POD_BOOT_SCRIPT.indexOf("Haru, his voice"),
      POD_BOOT_SCRIPT.indexOf("------ Alex"),
    );
    expect(haru.length).toBeGreaterThan(200);
    // `fail` stops the pod, and `hf` calls it. Haru calls neither - matched as
    // calls, not as the word, because the comment above it talks about failing.
    expect(haru).not.toMatch(/\|\| fail /);
    expect(haru).not.toMatch(/^[ \t]*fail /m);
    expect(haru).not.toMatch(/^[ \t]*hf /m);
    // Both ways it can go wrong say so and carry on.
    expect(haru).toContain("carrying on without him");
    // The marker is written only after the import proved it works, so a half
    // install is retried next start instead of being remembered as done.
    expect(haru).toMatch(/import haru[\s\S]*?touch "\$WORK\/\.haru-\$HARU_SRC"/);
  });
});

describe("the voice Haru speaks in", () => {
  // Optional on purpose: his face is required to build him at all, but a voice
  // that will not upload must leave him talking the way he always has.
  it("is only in the pod's settings when there is one", () => {
    const base = { bootUrl: "b", sourceUrl: "s", turn: null };
    expect(podEnv(base)).not.toHaveProperty("HARU_VOICE_URL");
    expect(podEnv({ ...base, voiceUrl: null })).not.toHaveProperty("HARU_VOICE_URL");
    expect(podEnv({ ...base, voiceUrl: "https://x/alex-voice.wav" }).HARU_VOICE_URL).toBe(
      "https://x/alex-voice.wav",
    );
  });

  it("is never asked for unless Haru actually installed", () => {
    const boot = POD_BOOT_SCRIPT;
    // Both conditions on one line: the hub sent a voice AND the marker is there.
    expect(boot).toMatch(/\[ -n "\$\{HARU_VOICE_URL:-\}" \] && \[ -f "\$WORK\/\.haru-\$HARU_SRC" \]/);
    // A download that fails clears the half file and says so, rather than stopping.
    expect(boot).toContain("could not download his voice");
    expect(boot).not.toMatch(/\|\| fail "could not download his voice/);
  });
});

describe("start", () => {
  it("makes the drive and a pod the first time, on a card in stock", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "secret");
    const rp = fakeRunPod({
      "GET /pods": { pods: [] },
      "GET /catalog/gpus": { gpus: [stock(GPU_CHOICES[0], [["US-IL-1", "LOW"]])] },
      "GET /network-volumes": { networkVolumes: [] },
      "POST /network-volumes": (b: unknown) => ({ id: "vol1", ...(b as object) }),
      "POST /pods": (b: unknown) => ({ id: "newpod", status: "PROVISIONING", cost: 0.89, ...(b as object) }),
    });
    const out = await startPod(wake, rp.fn);
    expect(out.created).toBe(true);
    expect(out.pod.id).toBe("newpod");
    const vol = rp.calls.find((c) => c.method === "POST" && c.path === "/network-volumes")!.body as Record<string, unknown>;
    // Named after where it lives, so a far drive of his is left alone rather
    // than clashing with the near one that replaces it.
    expect(vol).toMatchObject({ name: "realtime-agent-alex-us-il-1", dataCenter: "US-IL-1" });
    const made = rp.calls.find((c) => c.method === "POST" && c.path === "/pods")!.body as Record<string, unknown>;
    expect(made).toMatchObject({ gpu: { id: GPU_CHOICES[0], count: 1 } });
    expect(rp.calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("resumes a stopped pod with this start's boot link", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "secret");
    const rp = fakeRunPod({
      "GET /pods": { pods: [pod({ status: "EXITED", dataCenter: "US-IL-1" })] },
      "GET /catalog/gpus": { gpus: [stock(GPU_CHOICES[0], [["US-IL-1", "LOW"]])] },
      "GET /network-volumes": { networkVolumes: [{ id: "vol1", name: "realtime-agent-alex-us-il-1", dataCenter: "US-IL-1", size: 30 }] },
      "PATCH /pods/pod123": {},
      "POST /pods/pod123/action": {},
    });
    const out = await startPod(wake, rp.fn);
    expect(out).toMatchObject({ created: false, pod: { status: "STARTING" } });
    const patch = rp.calls.find((c) => c.method === "PATCH")!;
    expect((patch.body as { env: Record<string, string> }).env.BOOT_URL).toBe(wake.bootUrl);
    expect(rp.calls.find((c) => c.path === "/pods/pod123/action")!.body).toEqual({ action: "start" });
    expect(rp.calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("lets go of a pod left behind in the wrong data centre", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "secret");
    const rp = fakeRunPod({
      // His old pod and drive are in Romania; a near drive exists now.
      "GET /pods": { pods: [pod({ status: "EXITED", dataCenter: "EU-RO-1" })] },
      "GET /catalog/gpus": { gpus: [stock(GPU_CHOICES[0], [["US-IL-1", "LOW"]])] },
      "GET /network-volumes": {
        networkVolumes: [
          { id: "old", name: "realtime-agent-alex", dataCenter: "EU-RO-1", size: 30 },
          { id: "new", name: "realtime-agent-alex-us-il-1", dataCenter: "US-IL-1", size: 30 },
        ],
      },
      "DELETE /pods/pod123": {},
      "POST /pods": (b: unknown) => ({ id: "newpod", status: "PROVISIONING", cost: 0.89, ...(b as object) }),
    });
    const out = await startPod(wake, rp.fn);
    expect(out).toMatchObject({ created: true, pod: { id: "newpod" } });
    // The pod goes, because it cannot move. The far DRIVE is left alone.
    expect(rp.calls.filter((c) => c.method === "DELETE").map((c) => c.path)).toEqual(["/pods/pod123"]);
    const made = rp.calls.find((c) => c.method === "POST" && c.path === "/pods")!.body as Record<string, unknown>;
    expect(made).toMatchObject({ dataCenterIds: ["US-IL-1"], mounts: { network: [{ volumeId: "new", path: "/workspace" }] } });
  });

  it("replaces a pod whose machine has no free card, on the same drive", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "secret");
    const rp = fakeRunPod({
      "GET /pods": { pods: [pod({ status: "EXITED" })] },
      "PATCH /pods/pod123": {},
      "POST /pods/pod123/action": json({ detail: "There are not enough free GPUs on the host machine" }, 400),
      "DELETE /pods/pod123": {},
      "GET /catalog/gpus": { gpus: [stock(GPU_CHOICES[1], [["US-IL-1", "LOW"]])] },
      "GET /network-volumes": { networkVolumes: [{ id: "vol1", name: "realtime-agent-alex", dataCenter: "US-IL-1", size: 30 }] },
      "POST /pods": (b: unknown) => ({ id: "newpod", status: "PROVISIONING", ...(b as object) }),
    });
    const out = await startPod(wake, rp.fn);
    expect(out.created).toBe(true);
    expect(rp.calls.some((c) => c.method === "POST" && c.path === "/network-volumes")).toBe(false);
    expect(rp.calls.filter((c) => c.method === "DELETE").map((c) => c.path)).toEqual(["/pods/pod123"]);
  });

  it("does nothing to a pod that is already up", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "secret");
    const rp = fakeRunPod({ "GET /pods": { pods: [pod()] } });
    expect((await startPod(wake, rp.fn)).created).toBe(false);
    expect(rp.calls).toHaveLength(1);
  });

  it("says plainly when the balance is empty, and never tries to replace the pod over it", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "secret");
    const rp = fakeRunPod({
      "GET /pods": { pods: [pod({ status: "EXITED", dataCenter: "US-IL-1" })] },
      "GET /catalog/gpus": { gpus: [stock(GPU_CHOICES[0], [["US-IL-1", "LOW"]])] },
      "GET /network-volumes": { networkVolumes: [{ id: "vol1", name: "realtime-agent-alex-us-il-1", dataCenter: "US-IL-1", size: 30 }] },
      "PATCH /pods/pod123": {},
      "POST /pods/pod123/action": json({ detail: "Insufficient balance" }, 400),
    });
    await expect(startPod(wake, rp.fn)).rejects.toThrow(/balance is too low/);
    expect(rp.calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("says when no card is free anywhere", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "secret");
    const rp = fakeRunPod({ "GET /pods": { pods: [] }, "GET /catalog/gpus": { gpus: [] }, "GET /network-volumes": { networkVolumes: [] } });
    await expect(startPod(wake, rp.fn)).rejects.toThrow(/No suitable GPU/);
  });
});

describe("stop", () => {
  it("stops rather than terminates, and keeps the drive", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "secret");
    const rp = fakeRunPod({ "GET /pods": { pods: [pod()] }, "POST /pods/pod123/action": {} });
    expect((await stopPod(rp.fn))?.status).toBe("EXITED");
    expect(rp.calls[1]).toMatchObject({ method: "POST", path: "/pods/pod123/action", body: { action: "stop" } });
  });

  it("leaves a pod that isn't running alone", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "secret");
    const rp = fakeRunPod({ "GET /pods": { pods: [pod({ status: "EXITED" }), { id: "other", name: "music-creator", status: "RUNNING" }] } });
    await stopPod(rp.fn);
    expect(rp.calls).toHaveLength(1);
  });
});

describe("getPod", () => {
  it("finds the agent's pod by name and nobody else's", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "secret");
    const rp = fakeRunPod({ "GET /pods": { pods: [{ id: "x", name: "LiveAvatar-Agent-Pro", status: "EXITED" }, pod({ cost: 0 })] } });
    const got = await getPod(rp.fn);
    expect(got?.id).toBe("pod123");
    expect(got?.cost).toBe(0);
  });

  it("explains a rejected key and a dead network without echoing either", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "secret");
    await expect(getPod(fakeRunPod({ "GET /pods": json({}, 401) }).fn)).rejects.toThrow(/rejected the API key/);
    const down = vi.fn().mockRejectedValue(new Error("ECONNRESET")) as unknown as typeof fetch;
    await expect(getPod(down)).rejects.toThrow(PodError);
    await expect(getPod(down)).rejects.toThrow(/Could not reach RunPod/);
  });
});

describe("the video relay login", () => {
  it("is the standard TURN REST kind the relay can check, and expires", () => {
    const now = Date.UTC(2026, 11, 2);
    const c = turnCredentials(["turn:h:3478?transport=tcp"], "s3cret", now, 3600)!;
    expect(c.username).toBe(`${now / 1000 + 3600}:rta`);
    expect(c.credential).toBe(createHmac("sha1", "s3cret").update(c.username).digest("base64"));
    expect(turnCredentials([], "s", now)).toBeNull();
    expect(turnCredentials(["turn:h"], "", now)).toBeNull();
  });
});

describe("the minute check", () => {
  it("stops a pod whose page has gone quiet, and only then", () => {
    const s = { active: true, lastSeen: 1_000, startedAt: 1_000, bootKey: "k", turnSecret: "", ready: true };
    expect(pageGone(s, 1_000 + PAGE_GONE_MS - 1)).toBe(false);
    expect(pageGone(s, 1_000 + PAGE_GONE_MS + 1)).toBe(true);
    expect(pageGone({ ...s, active: false }, 10 ** 9)).toBe(false);
  });

  it("waits longer while he is still setting up: a background tab's timers slow right down", () => {
    const s = { active: true, lastSeen: 1_000, startedAt: 1_000, bootKey: "k", turnSecret: "", ready: false };
    expect(SETUP_GONE_MS).toBeGreaterThan(PAGE_GONE_MS);
    expect(pageGone(s, 1_000 + PAGE_GONE_MS + 1)).toBe(false);
    expect(pageGone(s, 1_000 + SETUP_GONE_MS + 1)).toBe(true);
  });
});

describe("the packed boot script", () => {
  it("is current with boot.sh and serve.py", async () => {
    const { generated } = await import("../../../tools/runpod-agent/pack.mjs");
    const have = readFileSync(new URL("./podBoot.generated.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    expect(have).toBe(generated());
  });
});
