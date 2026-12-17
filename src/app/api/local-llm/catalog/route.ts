import { NextResponse } from "next/server";
import { LOCAL_BASE_URL, LOCAL_MODELS, LOCAL_PREFIX, localModel } from "@/lib/new-jarvis/chatModels";

// What local models this hub knows about, and where to reach them.
//
// READ THE NEXT PARAGRAPH BEFORE EXTENDING THIS ROUTE. It deliberately does
// NOT run a model, and that is not a gap to be filled in later: a local model
// is a GGUF on the owner's graphics card, served by Bionic on 127.0.0.1:1235.
// bighomieai.com runs as a Cloudflare Worker with no GPU, nowhere near the 18
// GB of RAM the big one needs, and no route to the owner's loopback address.
// Proxying inference through here cannot be made to work; a request from this
// server to 127.0.0.1 reaches the Worker's own empty loopback, not the PC.
//
// So this route hands a browser what it needs to do the asking itself —
// exactly the split the Claude-on-your-plan pick already uses (see the comment
// at src/lib/ai/provider.ts:606). A page fetches this, then asks through the
// PC bridge with src/lib/new-jarvis/localLlm.ts. A page NOT on the owner's PC
// gets the same catalogue and simply finds no bridge, which is the honest
// answer rather than a hung request.
//
// It asks the BRIDGE, not Bionic. Bionic sends no CORS headers at all, so a
// tab cannot reach 127.0.0.1:1235 however correct the address is — measured
// 16 Dec 2026, after this route first shipped pointing straight at it. The
// route therefore publishes the bridge path; `bionic` below is recorded only
// because it is the address the bridge itself dials, and is useful when the
// owner is debugging Bionic by hand.
//
// Owner/sign-in gated by middleware with the rest of the hub. Nothing secret
// is served: these are public model names and a loopback address.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    /**
     * The bridge route a tab posts to. Relative to the bridge's own origin
     * (127.0.0.1:42020), which only a tab on that PC can reach.
     */
    ask: "brain/local",
    /** The bridge route that lists what Bionic currently holds. */
    list: "brain/local/list",
    /** Where the BRIDGE dials Bionic. Not reachable from a page — see above. */
    bionic: LOCAL_BASE_URL,
    /** The id prefix this hub uses for a local pick, e.g. "local:qwen…". */
    prefix: LOCAL_PREFIX,
    /**
     * The floor for max_tokens. Below this these reasoning models spend the
     * whole budget thinking and return an empty answer — see localLlm.ts.
     */
    minTokens: 2000,
    models: LOCAL_MODELS.map((m) => ({
      /** The hub's id for the pick. */
      id: m.id,
      /** The name Bionic itself answers to. */
      servedAs: localModel(m.id),
      label: m.label,
      why: m.why,
      reads: m.reads,
    })),
    /**
     * Said here so every caller says the same thing, instead of each inventing
     * its own wording for a PC that is simply closed.
     */
    whenOffline:
      "Bionic isn't answering on this PC. Open it (or its server) and the models on your graphics card come back.",
  });
}
