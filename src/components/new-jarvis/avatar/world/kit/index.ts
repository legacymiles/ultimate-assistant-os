// The whole kit, by kind. A kind with no builder falls back to a custom
// sculpture so a scene never has a hole in it.

import * as THREE from "three";
import type { ObjectKind } from "@/lib/new-jarvis/world/types";
import { FILM_BUILDERS } from "./film";
import { kitObject, mesh, std } from "./materials";
import { NATURE_BUILDERS } from "./nature";
import { TECH_BUILDERS } from "./tech";
import type { Builder, BuildOptions, KitObject } from "./types";

const ALL: Partial<Record<ObjectKind, Builder>> = { ...FILM_BUILDERS, ...TECH_BUILDERS, ...NATURE_BUILDERS };

/** The last resort: a plinth with a glowing orb. Only used if a builder is missing or throws. */
const plinth: Builder = (o) => {
  const root = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(0.4, 0.46, 0.3, 32), std(o.palette.dark, { rough: 0.4, metal: 0.6 }));
  base.position.y = 0.15;
  const orb = mesh(new THREE.SphereGeometry(0.28, 32, 20), std(o.palette.base, { emissive: o.palette.glow, emissiveIntensity: 1.2 }), { cast: true });
  orb.position.y = 0.62;
  root.add(base, orb);
  return kitObject(root, {
    footprint: 0.46,
    height: 0.9,
    anchors: { front: new THREE.Vector3(0, 0, 0.6), top: new THREE.Vector3(0, 0.9, 0) },
    update: (c) => {
      orb.position.y = 0.62 + Math.sin(c.t * 1.3) * 0.04;
    },
  });
};

export function build(kind: ObjectKind, o: BuildOptions): KitObject {
  const b = ALL[kind] ?? (kind === "custom" ? null : ALL.custom) ?? plinth;
  try {
    return b(o);
  } catch (err) {
    console.warn(`[world] could not build ${kind}:`, (err as Error).message);
    return plinth(o);
  }
}
