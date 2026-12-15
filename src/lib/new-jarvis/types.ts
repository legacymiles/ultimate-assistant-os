// ---------------------------------------------------------------------------
// What a block is.
//
// The whole surface is a stack of these. A block is one request and everything
// that came of it — the words as they were said, every step taken, what each
// step returned, and the answer. It is deliberately a RECORD rather than a
// message: a chat turn can be summarised into "Done", a block cannot, because
// its steps are the thing the owner is looking at.
// ---------------------------------------------------------------------------

/** Where the request came from. Voice and typing produce identical blocks. */
export type BlockSource = "typed" | "voice" | "routine";

/**
 * What the command line was set to.
 *
 * Not a different agent — the same loop with a different opening instruction
 * and a different tool budget. Ask never touches the machine at all, which is
 * what makes it safe to leave as the default.
 */
export type Mode = "ask" | "do" | "browse" | "run";

export const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "ask", label: "Ask", hint: "Answer from what it knows. Can remember; cannot touch your PC." },
  { id: "do", label: "Do", hint: "Work the job end to end, using whatever it needs." },
  { id: "browse", label: "Browse", hint: "Drive the browser: open, read, click, fill." },
  { id: "run", label: "Run", hint: "Run it on this PC and show the output." },
];

export type StepStatus = "running" | "ok" | "failed" | "refused" | "waiting";

export interface Step {
  id: string;
  /** 1-based, and shown. A run reads as a numbered ledger. */
  n: number;
  /** The tool name the model called, e.g. browser_click. */
  tool: string;
  /** The bridge route it maps to. Empty for steps that never left the page. */
  route: string;
  args: Record<string, unknown>;
  /** One sentence, from actions.classify — the same one the gate showed. */
  summary: string;
  status: StepStatus;
  ms?: number;
  /** What came back. Rendered by kind, not dumped as JSON. */
  result?: unknown;
  error?: string;
  /** Who chose this step when it wasn't the chat model: Jev, or a fixed rule (read after a click). */
  by?: "jev" | "rule";
  /** The brain that answered, when Claude refused explicit content and DeepSeek took over. */
  rerouted?: string;
}

export type BlockStatus = "running" | "waiting" | "done" | "failed" | "stopped";

export interface Gate {
  stepId: string;
  summary: string;
  why: string;
  risk: "read" | "act" | "grave";
  /**
   * The shape an "always allow these" answer would be filed under, from
   * trust.gateKind. Empty for the acts that can never be remembered — money,
   * sending, deleting — and the card then does not offer the button, rather
   * than offering a promise it would refuse to keep.
   */
  kind: string;
  /**
   * Button words, when this is not a permission but a pause: ask_owner uses
   * the same card to wait for "I've signed in" / "I can't". Absent = Do it / No.
   */
  yes?: string;
  no?: string;
  /** A pause for the owner rather than a permission. The card reads as a question. */
  pause?: boolean;
}

/** What the agent said it understood and the steps it is working through. */
export interface Plan {
  goal: string;
  steps: { text: string; status: "todo" | "doing" | "done" | "blocked" | "skipped" }[];
}

export interface Block {
  id: string;
  source: BlockSource;
  mode: Mode;
  /** Exactly what was typed or heard. Never cleaned up. */
  command: string;
  createdAt: number;
  status: BlockStatus;
  steps: Step[];
  /** The assistant's answer, once there is one. */
  answer: string;
  error?: string;
  ms?: number;
  collapsed: boolean;
  /** Set while a step is waiting on the owner's yes. */
  gate: Gate | null;
  /** What was attached, as small previews. The media itself is not kept. */
  media?: { kind: "image" | "video" | "audio"; name: string; thumb: string }[];
  /** The OpenRouter model picked for this block, when not the default. */
  model?: string;
  /**
   * One sentence, when the brain that answered was not the one picked.
   *
   * Set by the brain ladder (src/lib/jarvis-brain) the moment it steps down —
   * the PC's Claude is asleep, out of its limit, not signed in — so a turn that
   * quietly changed brains SAYS it did. The alternative, tried and rejected,
   * was to let the failure end the turn: the owner got "Claude isn't signed in
   * on this PC" and no answer, with a working cloud brain one call away.
   */
  note?: string;
  /** Which conversation it belongs to (Chat's side panel). */
  thread?: string;
  /** The agent's own statement of the job and its checklist (the `plan` tool). */
  plan?: Plan;
  /**
   * True when this run was interrupted (page closed, refreshed) and a
   * checkpoint of its transcript is saved, so it can carry on where it was.
   */
  resumable?: boolean;
}

export function newBlock(init: Partial<Block> & { command: string; mode: Mode }): Block {
  return {
    id: `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    source: "typed",
    createdAt: Date.now(),
    status: "running",
    steps: [],
    answer: "",
    collapsed: false,
    gate: null,
    ...init,
  };
}

/**
 * How many blocks stay on screen.
 *
 * The stack is the composition's whole argument and also its whole risk: a
 * day's work left mounted is a page that gets slower every hour. Older blocks
 * are dropped from the DOM rather than merely collapsed, because a collapsed
 * block still holds its browser frames and its tables.
 */
export const MAX_LIVE_BLOCKS = 150;

/** A block's own elapsed time, live while it runs. */
export function elapsed(block: Block, now = Date.now()): number {
  return block.ms ?? now - block.createdAt;
}
