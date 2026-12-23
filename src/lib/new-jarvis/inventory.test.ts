import { describe as it_, expect, it } from "vitest";

import {
  ago,
  byKind,
  changes,
  describe,
  families,
  size,
  totals,
  type Scan,
  type WeightFile,
} from "./inventory";

/** A file, with the shape the bridge really sends. */
function f(root: string, app: string, rel: string, gb: number, at = "2026-09-21T10:41:00.000Z"): WeightFile {
  const name = rel.split("/").pop() ?? rel;
  return { name, rel, path: `C:\\pinokio\\api\\wan\\app\\ckpts\\${rel.replace(/\//g, "\\")}`, bytes: gb * 1e9, at, root, app };
}

/**
 * The owner's actual laptop on 23 Dec 2026, read off the disk.
 *
 * Fixtures made up by hand would have missed the two cases that matter most
 * here: Viggle's weight sits beside H3's and is named `animate`, and the Qwen
 * folders in WanGP's ckpts are prompt encoders rather than models to chat with.
 */
const REAL: Scan = {
  scannedAt: "2026-12-23T10:00:00.000Z",
  machine: "LOQ",
  apps: ["wan"],
  roots: [],
  files: [
    f("wan:ckpts", "wan", "flux-2-klein-4b_quanto_bf16_int8.safetensors", 4.07),
    f("wan:ckpts", "wan", "flux2_vae.safetensors", 0.34),
    f("wan:ckpts", "wan", "MiniMax-H3-FL2VA-pruned_rank8_int8_convrot.safetensors", 21.06),
    f("wan:ckpts", "wan", "MiniMax-H3-Ref2VA-pruned_rank8_int8_convrot.safetensors", 21.06),
    f("wan:ckpts", "wan", "MiniMax-H3-audio_vae_fp32.safetensors", 0.61),
    f("wan:ckpts", "wan", "minimax_h3/minimax_h3_video_vae_int8_convrot.safetensors", 2.81),
    f("wan:ckpts", "wan", "Viggle-Animate-pruned_rank8_int8_convrot.safetensors", 21.06),
    f("wan:ckpts", "wan", "Wan2.1_VAE.safetensors", 0.51),
    f("wan:ckpts", "wan", "Qwen3/qwen3_quanto_bf16_int8.safetensors", 4.41),
    f("wan:ckpts", "wan", "Qwen3-VL-32B-Instruct/qwen3vl-32B-MiniMax-H3-Q2_K.gguf", 8.49),
    f("wan:ckpts", "wan", "rembg/u2net.onnx", 0.18),
    f("wan:ckpts", "wan", "YuE2_AR/YuE2_AR_int8_convrot.safetensors", 2.93),
    f("wan:loras", "wan", "minimax_h3/minimax_h3_lightx2v_fl2v_turbo_4step_alpha16_v0.1.safetensors", 1.38),
    f("bionic", "bionic", "huihui-ai/Huihui-Qwen3.5-4B-abliterated-GGUF/Huihui-Qwen3.5-4B-abliterated-Q4_K_M.gguf", 2.71),
    f("bionic", "bionic", "The-freezer/Muse-Glimmer-30B-Abliterated-GGUF/Muse-Glimmer-30B-Abliterated-Q4_K_M.gguf", 16.94),
    f("bionic", "bionic", "The-freezer/Muse-Glimmer-30B-Abliterated-GGUF/mmproj-Muse-Glimmer-30B-Abliterated-Q4_K_M.gguf", 1.4),
  ],
};

it_("describe", () => {
  it("files Viggle as itself, not as another H3 weight", () => {
    // Its file lives in H3's folder and never says "viggle animate" together
    // with "h3", so a rule order that checked H3 first would swallow it.
    const d = describe(f("wan:ckpts", "wan", "Viggle-Animate-pruned_rank8_int8_convrot.safetensors", 21));
    expect(d.family).toBe("Viggle Animate");
    expect(d.kind).toBe("video");
    expect(d.role).toBe("main");
  });

  it("calls a VAE a part and a turbo LoRA an add-on", () => {
    expect(describe(f("wan:ckpts", "wan", "flux2_vae.safetensors", 0.3)).role).toBe("part");
    expect(
      describe(f("wan:loras", "wan", "minimax_h3/minimax_h3_lightx2v_fl2v_turbo_4step_alpha16_v0.1.safetensors", 1.4))
        .role,
    ).toBe("addon");
  });

  it("does not offer WanGP's Qwen prompt encoder as a model to chat with", () => {
    // It is the text encoder the video models read through. Listing it under
    // "models you can talk to" would have the owner pick a brain that cannot
    // hold a conversation.
    const d = describe(f("wan:ckpts", "wan", "Qwen3/qwen3_quanto_bf16_int8.safetensors", 4.41));
    expect(d.kind).toBe("tool");
    expect(d.family).toBe("Qwen 3");
  });

  it("names a Bionic model after the folder its author named", () => {
    const d = describe(
      f("bionic", "bionic", "The-freezer/Muse-Glimmer-30B-Abliterated-GGUF/Muse-Glimmer-30B-Abliterated-Q4_K_M.gguf", 17),
    );
    expect(d.family).toBe("Muse Glimmer 30B Abliterated");
    expect(d.kind).toBe("chat");
    expect(d.what).toMatch(/never refuses/);
  });

  it("files an mmproj as the eyes of the model beside it", () => {
    const d = describe(
      f("bionic", "bionic", "The-freezer/Muse-Glimmer-30B-Abliterated-GGUF/mmproj-Muse-Glimmer-30B.gguf", 1.4),
    );
    expect(d.role).toBe("part");
  });

  it("admits it does not know, rather than inventing a description", () => {
    const d = describe(f("wan:ckpts", "wan", "some-new-thing-v3.safetensors", 3));
    expect(d.what).toMatch(/Nothing in Jarvis claims to know/);
  });
});

it_("families", () => {
  it("folds six H3 files into one model", () => {
    const h3 = families(REAL).find((x) => x.name === "MiniMax H3");
    expect(h3).toBeDefined();
    expect(h3!.mains).toBe(2);
    expect(h3!.parts).toBe(2);
    expect(h3!.addons).toBe(1);
    expect(Math.round(h3!.bytes / 1e9)).toBe(47);
  });

  it("lists the biggest file first, so the model reads before its parts", () => {
    const h3 = families(REAL).find((x) => x.name === "MiniMax H3")!;
    expect(h3.files[0].role).toBe("main");
  });

  it("takes the newest file as when the family last changed", () => {
    const scan: Scan = {
      ...REAL,
      files: [
        f("wan:ckpts", "wan", "flux-2-klein-4b.safetensors", 4, "2026-09-20T22:33:00.000Z"),
        f("wan:ckpts", "wan", "flux2_vae.safetensors", 0.3, "2026-11-02T09:00:00.000Z"),
      ],
    };
    expect(families(scan)[0].newestAt).toBe("2026-11-02T09:00:00.000Z");
  });

  it("is empty for a PC that has not been scanned, and does not throw", () => {
    expect(families(null)).toEqual([]);
    expect(byKind(families(null))).toEqual([]);
  });
});

it_("byKind", () => {
  it("leads with video, because that is what the owner makes", () => {
    expect(byKind(families(REAL))[0].kind).toBe("video");
  });

  it("never shows an empty group", () => {
    const groups = byKind(families(REAL));
    expect(groups.every((g) => g.items.length > 0)).toBe(true);
  });

  it("separates the chat models from the video engines", () => {
    const chat = byKind(families(REAL)).find((g) => g.kind === "chat");
    expect(chat!.items.map((i) => i.name).sort()).toEqual([
      "Huihui Qwen3.5 4B abliterated",
      "Muse Glimmer 30B Abliterated",
    ]);
  });
});

it_("changes", () => {
  it("says what left, which is the whole promise of this page", () => {
    // The owner deleted Qwen 2511 and expected the Router to notice by itself.
    const before: Scan = { ...REAL, files: [...REAL.files, f("bionic", "bionic", "x/Qwen-2511-GGUF/q.gguf", 5)] };
    const diff = changes(before, REAL);
    expect(diff.gone).toEqual(["Qwen 2511"]);
    // And the models that are still there are untouched.
    expect(diff.added).toEqual([]);
    expect(families(REAL).some((x) => x.name === "Flux 2 Klein")).toBe(true);
  });

  it("reports an added model too", () => {
    const after: Scan = { ...REAL, files: [...REAL.files, f("wan:ckpts", "wan", "ltx2/ltxv-13b.safetensors", 13)] };
    expect(changes(REAL, after).added).toEqual(["LTX Video"]);
  });
});

it_("totals and formatting", () => {
  it("counts models, not files", () => {
    const t = totals(families(REAL));
    expect(t.files).toBe(REAL.files.length);
    expect(t.models).toBeLessThan(t.files);
  });

  it("writes sizes the way a person reads them", () => {
    expect(size(21.06e9)).toBe("21 GB");
    expect(size(4.07e9)).toBe("4.1 GB");
    expect(size(180e6)).toBe("180 MB");
    expect(size(0)).toBe("0");
  });

  it("says how long ago a scan was true, never a bare stamp", () => {
    const now = new Date("2026-12-23T12:00:00.000Z");
    expect(ago("2026-12-23T11:58:00.000Z", now)).toBe("2 min ago");
    expect(ago("2026-12-23T09:00:00.000Z", now)).toBe("3 hours ago");
    expect(ago("2026-12-20T12:00:00.000Z", now)).toBe("3 days ago");
    expect(ago("not a date", now)).toBe("unknown");
  });
});
