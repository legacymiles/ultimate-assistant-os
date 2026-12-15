// ---------------------------------------------------------------------------
// The objectives, drawn: Domination zones as a lit ring on the ground with a
// pillar of light and a floating letter; Capture the Flag flags on poles.
//
// Colours are the viewer's, like everything else in Faction Vision: your
// side is gold, theirs is red, a neutral zone is white. A zone being fought
// over flickers between the two.
// ---------------------------------------------------------------------------

import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  StandardMaterial,
  type Scene,
} from "./bjs";
import type { MatchState } from "@/lib/gods-army/engine";

const OURS = new Color3(1, 0.78, 0.25);
const THEIRS = new Color3(1, 0.18, 0.24);
const NEUTRAL = new Color3(0.86, 0.9, 1);

interface ZoneView {
  ring: Mesh;
  fill: Mesh;
  pillar: Mesh;
  label: Mesh;
  mat: PBRMaterial;
  pillarMat: StandardMaterial;
  fillMat: StandardMaterial;
}

interface FlagView {
  pole: Mesh;
  cloth: Mesh;
  beam: Mesh;
  mat: PBRMaterial;
  beamMat: StandardMaterial;
}

export class ObjectiveView {
  private zones: ZoneView[] = [];
  private flags: FlagView[] = [];

  constructor(scene: Scene, state: MatchState) {
    const obj = state.obj;
    if (!obj) return;
    for (const z of obj.zones) {
      const mat = new PBRMaterial(`zone${z.id}`, scene);
      mat.albedoColor = Color3.Black();
      mat.emissiveColor = NEUTRAL;
      mat.disableLighting = true;
      const ring = MeshBuilder.CreateTorus(`zoneRing${z.id}`, { diameter: z.r * 2, thickness: 0.16, tessellation: 64 }, scene);
      ring.scaling.y = 0.25;
      ring.position.set(z.x, 0.06, z.z);
      ring.material = mat;
      ring.isPickable = false;
      // The capture: a disc that fills from the centre as the zone turns.
      const fillMat = new StandardMaterial(`zoneFill${z.id}`, scene);
      fillMat.disableLighting = true;
      fillMat.emissiveColor = NEUTRAL;
      fillMat.alpha = 0.16;
      const fill = MeshBuilder.CreateDisc(`zoneFill${z.id}`, { radius: z.r, tessellation: 48 }, scene);
      fill.rotation.x = Math.PI / 2;
      fill.position.set(z.x, 0.04, z.z);
      fill.material = fillMat;
      fill.isPickable = false;
      // A tall soft column you can find from anywhere on the map.
      const pillarMat = new StandardMaterial(`zonePillar${z.id}`, scene);
      pillarMat.disableLighting = true;
      pillarMat.emissiveColor = NEUTRAL;
      pillarMat.alpha = 0.07;
      pillarMat.backFaceCulling = false;
      const pillar = MeshBuilder.CreateCylinder(`zonePillar${z.id}`, { diameter: z.r * 2, height: 14, tessellation: 40, cap: Mesh.NO_CAP }, scene);
      pillar.position.set(z.x, 7, z.z);
      pillar.material = pillarMat;
      pillar.isPickable = false;
      // The letter, always facing the camera.
      const tex = new DynamicTexture(`zoneLetter${z.id}`, { width: 256, height: 256 }, scene, true);
      tex.hasAlpha = true;
      const c = tex.getContext() as CanvasRenderingContext2D;
      c.clearRect(0, 0, 256, 256);
      c.font = "900 190px system-ui, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineWidth = 14;
      c.strokeStyle = "rgba(0,0,0,0.7)";
      c.strokeText(z.id, 128, 136);
      c.fillStyle = "#ffffff";
      c.fillText(z.id, 128, 136);
      tex.update();
      const lm = new StandardMaterial(`zoneLetterMat${z.id}`, scene);
      lm.diffuseTexture = tex;
      lm.useAlphaFromDiffuseTexture = true;
      lm.emissiveColor = Color3.White();
      lm.disableLighting = true;
      lm.backFaceCulling = false;
      const label = MeshBuilder.CreatePlane(`zoneLabel${z.id}`, { size: 2.4 }, scene);
      label.billboardMode = Mesh.BILLBOARDMODE_ALL;
      label.position.set(z.x, 5.2, z.z);
      label.material = lm;
      label.isPickable = false;
      ring.metadata = { glow: true };
      this.zones.push({ ring, fill, pillar, label, mat, pillarMat, fillMat });
    }
    for (const f of obj.flags) {
      const mat = new PBRMaterial(`flag${f.team}`, scene);
      mat.albedoColor = Color3.Black();
      mat.disableLighting = true;
      const pole = MeshBuilder.CreateCylinder(`flagPole${f.team}`, { diameter: 0.09, height: 3.4, tessellation: 10 }, scene);
      const poleMat = new PBRMaterial(`flagPoleMat${f.team}`, scene);
      poleMat.albedoColor = new Color3(0.75, 0.75, 0.78);
      poleMat.metallic = 0.9;
      poleMat.roughness = 0.3;
      pole.material = poleMat;
      pole.isPickable = false;
      const cloth = MeshBuilder.CreateBox(`flagCloth${f.team}`, { width: 1.5, height: 0.95, depth: 0.04 }, scene);
      cloth.material = mat;
      cloth.isPickable = false;
      const beamMat = new StandardMaterial(`flagBeam${f.team}`, scene);
      beamMat.disableLighting = true;
      beamMat.alpha = 0.12;
      beamMat.backFaceCulling = false;
      const beam = MeshBuilder.CreateCylinder(`flagBeam${f.team}`, { diameterTop: 0.3, diameterBottom: 1.6, height: 18, tessellation: 20, cap: Mesh.NO_CAP }, scene);
      beam.material = beamMat;
      beam.isPickable = false;
      cloth.metadata = { glow: true };
      this.flags.push({ pole, cloth, beam, mat, beamMat });
    }
  }

  update(state: MatchState, viewerTeam: number, t: number): void {
    const obj = state.obj;
    if (!obj) return;
    const tone = (team: number | null) => (team === null ? NEUTRAL : team === viewerTeam ? OURS : THEIRS);
    obj.zones.forEach((z, i) => {
      const v = this.zones[i];
      if (!v) return;
      let c = tone(z.owner);
      if (z.contested) c = Math.sin(t * 14) > 0 ? OURS : THEIRS;
      const pulse = 1.6 + Math.sin(t * 3 + i) * 0.35;
      v.mat.emissiveColor = c.scale(pulse);
      v.pillarMat.emissiveColor = c;
      // The disc shows who is taking it, and how far.
      const taking = z.progress === 0 ? null : z.progress > 0 ? 0 : 1;
      const k = Math.abs(z.progress);
      v.fill.scaling.set(Math.max(0.02, k), Math.max(0.02, k), 1);
      v.fillMat.emissiveColor = tone(taking);
      v.fillMat.alpha = z.owner !== null && k >= 1 ? 0.12 : 0.22;
      v.label.position.y = 5.2 + Math.sin(t * 1.6 + i) * 0.25;
    });
    obj.flags.forEach((f, i) => {
      const v = this.flags[i];
      if (!v) return;
      const c = tone(f.team);
      v.mat.emissiveColor = c.scale(1.5);
      v.beamMat.emissiveColor = c;
      const carried = !!f.carrier;
      // Carried, it rides high above the carrier's back so everyone can see who has it.
      const baseY = carried ? f.y + 2.2 : f.y;
      v.pole.position.set(f.x, baseY + 1.7, f.z);
      v.cloth.position.set(f.x + 0.78, baseY + 2.9, f.z);
      v.cloth.rotation.y = Math.sin(t * 2.2 + i) * 0.35;
      v.beam.position.set(f.x, 9, f.z);
      v.beam.setEnabled(!carried);
      v.beamMat.alpha = f.droppedAt !== null ? 0.08 + Math.abs(Math.sin(t * 5)) * 0.12 : 0.12;
    });
  }

  dispose(): void {
    for (const z of this.zones) [z.ring, z.fill, z.pillar, z.label].forEach((m) => m.dispose(false, true));
    for (const f of this.flags) [f.pole, f.cloth, f.beam].forEach((m) => m.dispose(false, true));
  }
}
