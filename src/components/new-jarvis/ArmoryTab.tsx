"use client";

// ---------------------------------------------------------------------------
// Toolbox › Connections — what Jarvis can REACH: keys, the local agent, the
// services that are wired up.
//
// It used to carry a second face, "Models", listing which AI model does which
// job across the hub. That face moved to Router › Which model does what on
// 2026-12-23, at the owner's ask — "whats all these routers in the models tab
// in the connections app, can u integrate this into my router app instead".
// They were right: a page about what is CONNECTED is a different question from
// a page about what MODEL runs where, and the Router is now the one place that
// answers the second. Two lists of models in two tabs is how a thing gets
// looked for in the wrong place.
//
// Left as a thin wrapper rather than deleted so every caller, and the rail
// entry's id, keep working.
// ---------------------------------------------------------------------------

import { Armory } from "./Armory";

export function ArmoryTab({
  bridge,
  bridgeUp,
}: {
  bridge: Partial<Record<"browser" | "shell" | "files" | "system" | "vault", boolean>>;
  bridgeUp: boolean;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Armory bridge={bridge} bridgeUp={bridgeUp} />
      </div>
    </div>
  );
}
