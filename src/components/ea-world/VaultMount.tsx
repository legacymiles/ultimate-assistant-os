"use client";

// The Vault, wired to the shell's switcher. A separate module because
// `dynamic()` needs one, and because keeping the wiring here means the studio
// itself never imports the studio registry — it does not know it is in a shell.

import { VaultStudio } from "./VaultStudio";
import type { StudioId } from "@/lib/ea-world/studios";

export function VaultMount({ onGo }: { onGo: (s: StudioId) => void }) {
  return <VaultStudio onGoAnalyze={() => onGo("analyze")} onGoBench={() => onGo("bench")} />;
}
