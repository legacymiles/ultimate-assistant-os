// glb.mjs — the "Three.js" step of the 3d-builds pipeline.
//
// Turns a 3D Builds CAD export (`$cad <root>/project --built FILE.json`) into:
//   • model.glb  — one named node per body, Y-up, metres, each node placed at its own centre so the
//                  3D Assets viewer (src/components/three-d-assets/GlbViewer.tsx) can slide it out
//                  along `extras.explode_mm`. Spread is WIDE on purpose (owner, 2026-12-26: "the
//                  pieces are exploded needs to be separated more than that").
//   • parts.json — the parts list the app shows: one row per part file, with count, real size,
//                  material and colour, and the overall size.
//
// No dependencies; writes glTF 2.0 binary by hand.

import fs from "node:fs";

const f32 = (b64) => { const b = Buffer.from(b64, "base64"); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
const u32 = (b64) => { const b = Buffer.from(b64, "base64"); return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4); };

/** Column-major 4×4 unless the translation is plainly in the last column of a row-major one. */
function readMatrix(m) {
  if (!m || m.length !== 16) return null;
  const rowMajor = (m[3] || m[7] || m[11]) && !(m[12] || m[13] || m[14]);
  return rowMajor ? [m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14], m[3], m[7], m[11], m[15]] : m;
}
const apply = (m, x, y, z, w) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
// CAD is Z-up in mm with the front toward -Y; glTF is Y-up in metres with the front toward +Z.
const toGl = ([x, y, z]) => [x, z, -y];

const METAL = /alumin|6061|7075|titan|steel|stainless|316|brass|bronze|copper|chrome|nickel|gold|foil|iron|metal/i;
const CLEAR = /acrylic|glass|polycarb|sapphire|lens/i;
const hexRgb = (h) => { const n = parseInt(String(h || "#999999").replace("#", "").slice(0, 6), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((c) => Math.pow(c, 2.2)); };

export function builtToGlb(built) {
  const bodies = built.bodies || [];
  const pieces = [];
  for (const b of bodies) {
    const s = built.shapes?.[b.shape];
    if (!s?.positions || !s?.indices) continue;
    const m = readMatrix(b.matrix) || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const P = f32(s.positions), N = s.normals ? f32(s.normals) : null, I = u32(s.indices);
    const pos = new Float32Array(P.length), nor = N ? new Float32Array(N.length) : null;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const cadLo = [Infinity, Infinity, Infinity], cadHi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) {
      const w = apply(m, P[i], P[i + 1], P[i + 2], 1);
      for (let k = 0; k < 3; k++) { cadLo[k] = Math.min(cadLo[k], w[k]); cadHi[k] = Math.max(cadHi[k], w[k]); }
      const g = toGl(w).map((v) => v / 1000);
      pos.set(g, i);
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], g[k]); hi[k] = Math.max(hi[k], g[k]); }
      if (nor) {
        const n = toGl(apply(m, N[i], N[i + 1], N[i + 2], 0));
        const l = Math.hypot(...n) || 1;
        nor.set(n.map((v) => v / l), i);
      }
    }
    if (!isFinite(lo[0])) continue;
    const c = lo.map((v, k) => (v + hi[k]) / 2);
    for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) pos[i + k] -= c[k];
    pieces.push({ b, pos, nor, idx: I, c, half: hi.map((v, k) => (v - lo[k]) / 2), cadLo, cadHi });
  }
  if (!pieces.length) throw new Error("The export has no bodies with meshes.");

  // Overall box and the wide explode: each part flies out along the line from the assembly's centre,
  // 1.5× its distance plus a third of the whole model's size, so even the core and its neighbours part.
  const gLo = [0, 1, 2].map((k) => Math.min(...pieces.map((p) => p.c[k] - p.half[k])));
  const gHi = [0, 1, 2].map((k) => Math.max(...pieces.map((p) => p.c[k] + p.half[k])));
  const mid = gLo.map((v, k) => (v + gHi[k]) / 2);
  const diag = Math.hypot(...gHi.map((v, k) => v - gLo[k]));
  for (const p of pieces) {
    let d = p.c.map((v, k) => v - mid[k]);
    let len = Math.hypot(...d);
    if (len < diag * 0.02) { d = [0, 1, 0]; len = 1; p.core = true; }
    const unit = d.map((v) => v / len);
    p.explode = (p.core ? [0, 0, 0] : d.map((v, k) => v * 1.5 + unit[k] * diag * 0.33)).map((v) => Math.round(v * 1000));
  }

  // glTF assembly.
  const chunks = [];
  let offset = 0;
  const bufferViews = [], accessors = [], meshes = [], nodes = [], materials = [], matIndex = new Map();
  const view = (arr, target) => {
    const bytes = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (bytes.length % 4)) % 4;
    chunks.push(bytes, Buffer.alloc(pad));
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    offset += bytes.length + pad;
    return bufferViews.length - 1;
  };
  const material = (b) => {
    const key = `${b.color}|${b.material}`;
    if (matIndex.has(key)) return matIndex.get(key);
    const rgb = hexRgb(b.color);
    const name = String(b.material || "part");
    const clear = CLEAR.test(name), metal = !clear && METAL.test(name);
    const mat = { name, pbrMetallicRoughness: { baseColorFactor: [...rgb, clear ? 0.55 : 1], metallicFactor: metal ? 0.85 : 0.05, roughnessFactor: metal ? 0.32 : clear ? 0.08 : 0.45 }, doubleSided: true };
    if (clear) mat.alphaMode = "BLEND";
    // Saturated cyan / light parts glow a little, so lit seams read as light.
    const [r, g, bl] = rgb;
    if (clear && g > 0.3 && bl > 0.3 && r < 0.2) mat.emissiveFactor = [r * 0.6, g * 0.6, bl * 0.6];
    materials.push(mat);
    matIndex.set(key, materials.length - 1);
    return materials.length - 1;
  };
  for (const p of pieces) {
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p.pos[i + k]); mx[k] = Math.max(mx[k], p.pos[i + k]); }
    const count = p.pos.length / 3;
    accessors.push({ bufferView: view(p.pos, 34962), componentType: 5126, count, type: "VEC3", min: mn, max: mx });
    const attributes = { POSITION: accessors.length - 1 };
    if (p.nor) { accessors.push({ bufferView: view(p.nor, 34962), componentType: 5126, count, type: "VEC3" }); attributes.NORMAL = accessors.length - 1; }
    accessors.push({ bufferView: view(new Uint32Array(p.idx), 34963), componentType: 5125, count: p.idx.length, type: "SCALAR" });
    const name = p.b.id.split("#").pop();
    meshes.push({ name, primitives: [{ attributes, indices: accessors.length - 1, material: material(p.b) }] });
    nodes.push({ name, mesh: meshes.length - 1, translation: p.c, extras: { explode_mm: p.explode, material: p.b.material, grams: Math.round(p.b.grams || 0) } });
  }
  const json = {
    asset: { version: "2.0", generator: "3d-builds glb.mjs" },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes, meshes, materials, accessors, bufferViews,
    buffers: [{ byteLength: offset }],
  };
  const bin = Buffer.concat(chunks);
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const ch = (len, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(len, 0); h.writeUInt32LE(type, 4); return h; };
  const glb = Buffer.concat([header, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]);

  // Parts list, in CAD axes and mm: one row per part file.
  const parts = {};
  for (const p of pieces) {
    const file = String(p.b.file || p.b.id.split("#").pop()).replace(/\.(part|asm)$/, "");
    const row = (parts[file] ||= {
      name: file.replace(/_/g, " ").replace(/^\w/, (m) => m.toUpperCase()),
      count: 0,
      size_mm: { l: Math.round(p.cadHi[0] - p.cadLo[0]), w: Math.round(p.cadHi[1] - p.cadLo[1]), h: Math.round(p.cadHi[2] - p.cadLo[2]) },
      material: p.b.material || undefined,
      colour: p.b.color || undefined,
      explode_mm: p.explode,
    });
    row.count++;
  }
  const cLo = [0, 1, 2].map((k) => Math.min(...pieces.map((p) => p.cadLo[k])));
  const cHi = [0, 1, 2].map((k) => Math.max(...pieces.map((p) => p.cadHi[k])));
  const overall_mm = cLo.map((v, k) => Math.round(cHi[k] - v));
  const grams = pieces.reduce((s, p) => s + (p.b.grams || 0), 0);
  return { glb, parts: { overall_mm, units: "mm", bodies: pieces.length, kg: Math.round(grams / 100) / 10, parts }, bodies: pieces.length };
}

export function writeGlb(builtFile, outDir) {
  const built = JSON.parse(fs.readFileSync(builtFile, "utf8"));
  const r = builtToGlb(built);
  fs.writeFileSync(`${outDir}/model.glb`, r.glb);
  return r;
}
