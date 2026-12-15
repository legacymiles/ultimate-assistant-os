// ---------------------------------------------------------------------------
// The child's profile: a first name, an optional photo, and the character
// they play as. One shared profile, so every game that supports a character
// gets the same one and no game has its own upload.
//
// PRIVACY, by construction:
//   - The photo is shrunk to a 320 px square JPEG on the device and kept in
//     this browser's localStorage under its own key.
//   - That key is NOT the synced settings blob, so it is never sent to the
//     hub's database or anywhere else. There is no server route for it.
//   - It is optional. Without it the "Me" character is a drawn cartoon kid.
// Pure: normalizing and the storage keys. The canvas work is in photo.ts.
// ---------------------------------------------------------------------------

import {
  ACCESSORIES,
  CARS,
  CHARACTERS,
  HATS,
  OUTFITS,
  TRACKS,
  type AccessoryId,
  type CarId,
  type CharacterId,
  type HatId,
  type OutfitId,
  type TrackId,
} from "./cosmetics";

export const KID_KEY = "baby-no-scroll:kid:v1";
export const PROGRESS_KEY = "baby-no-scroll:progress:v1";

export interface Look {
  base: CharacterId;
  outfit: OutfitId;
  hat: HatId;
  accessory: AccessoryId;
  /** Skin tone for the drawn "Me" when there is no photo, 0..4. */
  skin: number;
}

export interface KidProfile {
  name: string;
  /** data:image/jpeg;base64,… — a 320 px square crop of the face. Null = none. */
  photo: string | null;
  look: Look;
  /** The car and the world for the racing games. */
  car: CarId;
  track: TrackId;
}

export const DEFAULT_LOOK: Look = { base: "me", outfit: "racer", hat: "none", accessory: "none", skin: 1 };
export const DEFAULT_KID: KidProfile = { name: "", photo: null, look: DEFAULT_LOOK, car: "red-racer", track: "meadow" };

export const SKINS = ["#ffdcc2", "#f1c09a", "#d99a6c", "#a8693f", "#6e4225"] as const;

const inList = <T extends string>(list: readonly { id: T }[], v: unknown, fallback: T): T =>
  list.some((x) => x.id === v) ? (v as T) : fallback;

export function normalizeKid(raw: unknown): KidProfile {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_KID, look: { ...DEFAULT_LOOK } };

  const r = raw as Partial<KidProfile>;
  const l = (r.look ?? {}) as Partial<Look>;
  const photo =
    typeof r.photo === "string" && r.photo.startsWith("data:image/") && r.photo.length < 400_000 ? r.photo : null;
  return {
    name: typeof r.name === "string" ? r.name.slice(0, 24) : "",
    photo,
    car: inList(CARS, r.car, DEFAULT_KID.car),
    track: inList(TRACKS, r.track, DEFAULT_KID.track),
    look: {
      base: inList(CHARACTERS, l.base, DEFAULT_LOOK.base),
      outfit: inList(OUTFITS, l.outfit, DEFAULT_LOOK.outfit),
      hat: inList(HATS, l.hat, DEFAULT_LOOK.hat),
      accessory: inList(ACCESSORIES, l.accessory, DEFAULT_LOOK.accessory),
      skin: Number.isInteger(l.skin) && (l.skin as number) >= 0 && (l.skin as number) < SKINS.length ? (l.skin as number) : 1,
    },
  };
}

/** What a game calls the child: their name, or a word that works for anyone. */
export function callName(kid: KidProfile): string {
  return kid.name.trim() || "Superstar";
}
