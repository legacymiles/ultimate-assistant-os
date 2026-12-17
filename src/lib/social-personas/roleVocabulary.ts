// The compile-time guard that keeps a persona's asset roles and Video Director
// Chat's reference roles the same vocabulary.
//
// This file has no runtime job. It exists so that adding a role to one side and
// not the other fails `tsc` here, with this comment next to the error, instead
// of silently producing look-book assets a production cannot read.

import type { RefRole } from "@/lib/video-director/types";
import type { AssetRole } from "./types";

type AssetRoleIsRefRole = AssetRole extends RefRole ? true : false;
type RefRoleIsAssetRole = RefRole extends AssetRole ? true : false;

export const ROLE_VOCABULARIES_MATCH: [AssetRoleIsRefRole, RefRoleIsAssetRole] = [true, true];

export const ASSET_ROLES: AssetRole[] = [
  "character",
  "location",
  "object",
  "style",
  "inspiration",
  "music",
  "footage",
  "ask",
];
