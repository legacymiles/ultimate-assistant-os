// ---------------------------------------------------------------------------
// The Score — the reference world (Polyfjord, "Melody Visualization Experiment").
//
// A sheet of real paper in the dark with the song's OWN notes printed on it:
// two staves, bar lines at the measured bars, a notehead (with stem, ledger
// lines and sharps) for every landing. Comets land on the noteheads; a struck
// notehead flares and then STAYS LIT in its voice's colour, so the passage
// fills with light as it plays, and at the end the whole passage glows.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { BASS_Z, STAFF_HALF, TREBLE_Z, staffStep, type Landing } from "../film";
import { Bursts } from "./fx";
import { disposeAll, shared, sharedCopy, type WorldCtx, type WorldKit, type WorldLook } from "./kit";

function paperTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#8a8378";
  g.fillRect(0, 0, 512, 512);
  // Fibres and grain: a few thousand faint strokes, seeded so it never changes.
  let s = 1234567;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9000; i += 1) {
    const x = r() * 512;
    const y = r() * 512;
    const l = 2 + r() * 9;
    const a = r() * Math.PI;
    const v = r();
    g.strokeStyle = v > 0.5 ? `rgba(255,250,240,${0.03 + r() * 0.05})` : `rgba(40,34,26,${0.03 + r() * 0.05})`;
    g.lineWidth = 0.6 + r() * 0.8;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function glyph(text: string, px = 200): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = "#ffffff";
  g.font = `${px}px "Segoe UI Symbol", "Noto Music", "Bravura", serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 128, 132);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const scoreLook = (pal: WorldCtx["pal"]): WorldLook => ({
  background: pal.void,
  fog: { color: pal.void, near: 3.2, far: 13 },
  bloom: { strength: 0.9, radius: 0.5, threshold: 0.78 },
  exposure: 1.1,
  castLight: 2.2,
  env: 0.07,
  ambient: { sky: "#6d6458", ground: "#0a0806", intensity: 0.16 },
  key: { color: "#ffe9c9", intensity: 0.07, dir: [-0.4, 1, 0.6] },
});

export function buildScore(ctx: WorldCtx): WorldKit {
  const { act, landings, pal, scene, film } = ctx;
  const bag: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];
  const group = new THREE.Group();
  scene.add(group);
  // Only a short lip past each end: a longer one ran under the next world's floor.
  const len = act.x1 - act.x0 + 5;
  const cx = (act.x0 + act.x1) / 2;
  const ink = new THREE.MeshStandardMaterial({ color: "#16130f", roughness: 0.42, metalness: 0.1 });
  bag.push(ink);

  // Paper.
  const tex = sharedCopy(shared("score-paper", paperTexture));
  tex.repeat.set(len / 3, 2);
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(len, 6, 1, 1),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.93, metalness: 0, bumpMap: tex, bumpScale: 0.6, color: "#b9b0a2" }),
  );
  paper.rotation.x = -Math.PI / 2;
  paper.position.set(cx, 0, 0.1);
  paper.receiveShadow = true;
  group.add(paper);
  bag.push(paper.geometry, paper.material as THREE.Material, tex);

  // Staves: five lines each.
  const lineGeo = new THREE.BoxGeometry(len, 0.004, 0.011);
  bag.push(lineGeo);
  for (const z0 of [TREBLE_Z, BASS_Z]) {
    for (let k = -2; k <= 2; k += 1) {
      const m = new THREE.Mesh(lineGeo, ink);
      m.position.set(cx, 0.003, z0 + k * 2 * STAFF_HALF);
      group.add(m);
    }
  }

  // Clefs at the start of the act.
  const clefMat = (txt: string) => {
    const t = shared(`score-glyph:${txt}:210`, () => glyph(txt, 210));
    const m = new THREE.MeshBasicMaterial({ map: t, color: "#16130f", transparent: true, depthWrite: false });
    bag.push(t, m);
    return m;
  };
  const clefGeo = new THREE.PlaneGeometry(0.62, 0.62);
  bag.push(clefGeo);
  const treble = new THREE.Mesh(clefGeo, clefMat("\u{1D11E}"));
  treble.rotation.x = -Math.PI / 2;
  treble.position.set(act.x0 - 1.4, 0.004, TREBLE_Z + 0.02);
  const bass = new THREE.Mesh(clefGeo, clefMat("\u{1D122}"));
  bass.rotation.x = -Math.PI / 2;
  bass.scale.setScalar(0.62);
  bass.position.set(act.x0 - 1.4, 0.004, BASS_Z - 0.04);
  group.add(treble, bass);

  // Bar lines at the song's measured bars (every beat × meter from the grid).
  const bars = film.beats.filter((_, i) => i % 4 === 0).filter((b) => b >= act.startSec && b < act.endSec);
  const barGeo = new THREE.BoxGeometry(0.008, 0.004, 8 * STAFF_HALF);
  bag.push(barGeo);
  const barMesh = new THREE.InstancedMesh(barGeo, ink, Math.max(1, bars.length * 2));
  const m4 = new THREE.Matrix4();
  bars.forEach((b, i) => {
    m4.makeTranslation(b * film.speed - 0.18, 0.003, TREBLE_Z);
    barMesh.setMatrixAt(i * 2, m4);
    m4.makeTranslation(b * film.speed - 0.18, 0.003, BASS_Z);
    barMesh.setMatrixAt(i * 2 + 1, m4);
  });
  barMesh.count = bars.length * 2;
  group.add(barMesh);

  // Noteheads, stems, ledger lines, sharps.
  const notes = landings.filter((l) => l.world === "score");
  const n = Math.max(1, notes.length);
  const headGeo = new THREE.SphereGeometry(1, 18, 10);
  bag.push(headGeo);
  const heads = new THREE.InstancedMesh(headGeo, ink, n);
  const glowMat = new THREE.MeshBasicMaterial({ color: "#ffffff", blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
  bag.push(glowMat);
  const glows = new THREE.InstancedMesh(headGeo, glowMat, n);
  glows.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const stemGeo = new THREE.BoxGeometry(0.009, 0.003, 0.5);
  const ledgerGeo = new THREE.BoxGeometry(0.2, 0.004, 0.011);
  bag.push(stemGeo, ledgerGeo);
  const stems = new THREE.InstancedMesh(stemGeo, ink, n);
  const ledgerList: THREE.Matrix4[] = [];
  const sharpList: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.38);
  const sc = new THREE.Vector3(0.086, 0.016, 0.062);
  const black = new THREE.Color(0, 0, 0);
  notes.forEach((l, i) => {
    const s = l.chordTone ? 0.92 : 1;
    m4.compose(new THREE.Vector3(l.pos.x, 0.012, l.pos.z), q, sc.clone().multiplyScalar(s));
    heads.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(l.pos.x, 0.018, l.pos.z), q, sc.clone().multiplyScalar(s * 1.08));
    glows.setMatrixAt(i, m4);
    glows.setColorAt(i, black);
    const treble = Math.abs(l.pos.z - TREBLE_Z) < Math.abs(l.pos.z - BASS_Z);
    const mid = treble ? TREBLE_Z : BASS_Z;
    const below = l.pos.z > mid; // lower on the page (toward +z)
    m4.makeTranslation(l.pos.x + (below ? 0.078 : -0.078), 0.006, l.pos.z + (below ? -0.25 : 0.25));
    stems.setMatrixAt(i, m4);
    const step = Math.round((mid - l.pos.z) / STAFF_HALF);
    for (let k = 6; k <= Math.abs(step); k += 2) {
      ledgerList.push(new THREE.Matrix4().makeTranslation(l.pos.x, 0.004, mid - Math.sign(step) * k * STAFF_HALF));
    }
    if (l.sharp) sharpList.push(new THREE.Matrix4().compose(new THREE.Vector3(l.pos.x - 0.2, 0.005, l.pos.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), new THREE.Vector3(0.22, 0.22, 0.22)));
  });
  void staffStep;
  heads.count = glows.count = stems.count = notes.length;
  const ledgers = new THREE.InstancedMesh(ledgerGeo, ink, Math.max(1, ledgerList.length));
  ledgerList.forEach((mm, i) => ledgers.setMatrixAt(i, mm));
  ledgers.count = ledgerList.length;
  const sharpTex = shared("score-glyph:sharp:220", () => glyph("\u266F", 220));
  const sharpMat = new THREE.MeshBasicMaterial({ map: sharpTex, color: "#16130f", transparent: true, depthWrite: false });
  const sharpGeo = new THREE.PlaneGeometry(1, 1);
  bag.push(sharpTex, sharpMat, sharpGeo);
  const sharps = new THREE.InstancedMesh(sharpGeo, sharpMat, Math.max(1, sharpList.length));
  sharpList.forEach((mm, i) => sharps.setMatrixAt(i, mm));
  sharps.count = sharpList.length;
  for (const im of [heads, stems, ledgers, sharps, barMesh]) im.castShadow = false;
  group.add(heads, glows, stems, ledgers, sharps);

  // Sparks off every struck note.
  const voiceCol = pal.voices.map((c) => new THREE.Color(c));
  const hot = new THREE.Color("#fff2cf");
  const sparks = new Bursts(scene, ctx.quality === "low" ? 220 : 600, {
    perHit: 14,
    life: 0.75,
    speed: [0.25, 1.1],
    up: 0.55,
    gravity: 2.2,
    size: 0.03,
    drag: 2.5,
    lift: 0.02,
    power: 2.4,
    color: (l, r) => voiceCol[l.voice].clone().lerp(hot, 0.3 + r * 0.5),
  }, notes);

  // Light state: before its note a head is ink; at its note it flares; after,
  // it holds a residual glow. The last 3 s ramp every lit note up together.
  const dur = film.durationSec;
  const c = new THREE.Color();
  let prevIdx = 0;
  let wasEnding = false;
  const glowAt = (l: Landing, t: number) => {
    const k = t - l.atSec;
    if (k < 0) return 0;
    const end = Math.max(0, Math.min(1, (t - (dur - 3.2)) / 2.4));
    return 3.2 * Math.exp(-k * 5.5) + (l.chordTone ? 0.55 : 0.75) + end * 1.6;
  };
  const firstAfter = (t: number) => {
    let lo = 0;
    let hi = notes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (notes[mid].atSec <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const paint = (i: number, t: number) => {
    const l = notes[i];
    const v = glowAt(l, t);
    if (v <= 0) glows.setColorAt(i, black);
    else glows.setColorAt(i, c.copy(voiceCol[l.voice]).lerp(hot, Math.min(0.6, Math.exp(-(t - l.atSec) * 4) * 0.6)).multiplyScalar(v * 0.55));
  };

  return {
    kind: "score",
    look: scoreLook(pal),
    surfaceY: () => 0,
    update(t) {
      if (!notes.length) return;
      const idx = firstAfter(t);
      const ending = t > dur - 3.4;
      if (ending || wasEnding) {
        for (let i = 0; i < notes.length; i += 1) paint(i, t);
      } else {
        // Reset anything past the playhead (a scrub backwards) …
        for (let i = idx; i < Math.min(notes.length, Math.max(prevIdx, idx)); i += 1) glows.setColorAt(i, black);
        // … settle anything jumped over to its held glow …
        const recent = firstAfter(t - 1.4);
        for (let i = Math.min(prevIdx, recent); i < recent; i += 1) paint(i, t);
        // … and animate the ones still flaring.
        for (let i = recent; i < idx; i += 1) paint(i, t);
      }
      prevIdx = idx;
      wasEnding = ending;
      if (glows.instanceColor) glows.instanceColor.needsUpdate = true;
      sparks.update(t);
    },
    dispose() {
      sparks.dispose();
      group.removeFromParent();
      for (const im of [heads, glows, stems, ledgers, sharps, barMesh]) im.dispose();
      disposeAll(bag);
    },
  };
}
