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
// Bodies that use the same shape (feathers, screws, slats) share one mesh and only carry their own
// position and rotation, so a 374-part machine stays small enough for a web page.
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

/** Rotation quaternion [x, y, z, w] of a placement, expressed in glTF axes; null when it is not a plain rotation. */
function glQuat(m) {
  const col = [toGl([m[0], m[1], m[2]]), toGl([m[4], m[5], m[6]]), toGl([m[8], m[9], m[10]])]; // images of CAD x, y, z
  const X = col[0], Y = col[2], Z = col[1].map((v) => -v); // images of glTF x, y, z
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const det = X[0] * (Y[1] * Z[2] - Y[2] * Z[1]) - X[1] * (Y[0] * Z[2] - Y[2] * Z[0]) + X[2] * (Y[0] * Z[1] - Y[1] * Z[0]);
  const ok = [X, Y, Z].every((v) => Math.abs(dot(v, v) - 1) < 1e-3) && Math.abs(det - 1) < 1e-3;
  if (!ok) return null; // mirrored or scaled: bake it instead
  const [a, d, g] = X, [b, e, h] = Y, [c, f, i] = Z, t = a + e + i;
  let q;
  if (t > 0) { const k = 2 * Math.sqrt(t + 1); q = [(h - f) / k, (c - g) / k, (d - b) / k, k / 4]; }
  else if (a > e && a > i) { const k = 2 * Math.sqrt(1 + a - e - i); q = [k / 4, (b + d) / k, (c + g) / k, (h - f) / k]; }
  else if (e > i) { const k = 2 * Math.sqrt(1 + e - a - i); q = [(b + d) / k, k / 4, (f + h) / k, (c - g) / k]; }
  else { const k = 2 * Math.sqrt(1 + i - a - e); q = [(c + g) / k, (f + h) / k, k / 4, (d - b) / k]; }
  const l = Math.hypot(...q);
  return q.map((v) => v / l);
}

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
  // One mesh per shape and material, in the shape's own axes, centred on its own box.
  const shared = new Map();
  const INT8 = 5120, U16 = 5123, U32 = 5125, FLOAT = 5126;
  let quantized = false;
  const addMesh = (name, pos, nor, idx, mat) => {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
    const count = pos.length / 3;
    accessors.push({ bufferView: view(pos, 34962), componentType: FLOAT, count, type: "VEC3", min: mn, max: mx });
    const attributes = { POSITION: accessors.length - 1 };
    if (nor) {
      const packed = new Int8Array(count * 4); // three signed bytes and a pad: a third of the size of floats
      for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) packed[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, nor[i * 3 + k])) * 127);
      const bv = view(packed, 34962);
      bufferViews[bv].byteStride = 4;
      accessors.push({ bufferView: bv, componentType: INT8, normalized: true, count, type: "VEC3" });
      attributes.NORMAL = accessors.length - 1;
      quantized = true;
    }
    const small = count < 65535;
    accessors.push({ bufferView: view(small ? new Uint16Array(idx) : new Uint32Array(idx), 34963), componentType: small ? U16 : U32, count: idx.length, type: "SCALAR" });
    meshes.push({ name, primitives: [{ attributes, indices: accessors.length - 1, material: mat }] });
    return meshes.length - 1;
  };
  for (const p of pieces) {
    const name = p.b.id.split("#").pop();
    const mat = material(p.b);
    const extras = { explode_mm: p.explode, material: p.b.material, grams: Math.round(p.b.grams || 0) };
    const m = readMatrix(p.b.matrix) || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const rotation = glQuat(m);
    if (!rotation) {
      nodes.push({ name, mesh: addMesh(name, p.pos, p.nor, p.idx, mat), translation: p.c, extras });
      continue;
    }
    const key = `${p.b.shape}|${mat}`;
    if (!shared.has(key)) {
      const s = built.shapes[p.b.shape];
      const P = f32(s.positions), N = s.normals ? f32(s.normals) : null;
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); }
      const mid0 = lo.map((v, k) => (v + hi[k]) / 2);
      const pos = new Float32Array(P.length), nor = N ? new Float32Array(N.length) : null;
      for (let i = 0; i < P.length; i += 3) {
        pos.set(toGl([P[i] - mid0[0], P[i + 1] - mid0[1], P[i + 2] - mid0[2]]).map((v) => v / 1000), i);
        if (nor) { const n = toGl([N[i], N[i + 1], N[i + 2]]); const l = Math.hypot(...n) || 1; nor.set(n.map((v) => v / l), i); }
      }
      shared.set(key, { mesh: addMesh(String(p.b.file || name).replace(/\.(part|asm)$/, ""), pos, nor, p.idx, mat), mid0 });
    }
    const { mesh, mid0 } = shared.get(key);
    const node = { name, mesh, translation: toGl(apply(m, ...mid0, 1)).map((v) => v / 1000), extras };
    if (Math.abs(rotation[3]) < 1 - 1e-9) node.rotation = rotation;
    nodes.push(node);
  }
  const json = {
    asset: { version: "2.0", generator: "3d-builds glb.mjs" },
    ...(quantized ? { extensionsUsed: ["KHR_mesh_quantization"], extensionsRequired: ["KHR_mesh_quantization"] } : {}),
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
