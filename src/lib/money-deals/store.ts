// Deal Scout's board lives on this device and syncs to the owner's account
// (app_state), the same way Money Agent Studio keeps its own — src/lib/sync/appState.ts.

import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { EMPTY_BOARD, normalizeBoard, type DealBoard } from "./board";

export const KEY = "money-deals:v1";

export function loadDealBoard(): DealBoard {
  return normalizeBoard(loadLocal<DealBoard>(KEY, EMPTY_BOARD));
}

export function saveDealBoard(b: DealBoard): void {
  saveSynced(KEY, b);
}
