// ---------------------------------------------------------------------------
// The tools New Jarvis's agent can reach, and where each one actually runs.
//
// The unusual part: none of these run on the server. They run in the OWNER'S
// BROWSER, because the bridge listens on 127.0.0.1 and Cloudflare cannot see this
// desk — only the tab can. So the loop here is client-driven: the route decides
// the next call, the page makes it, and the result comes back up as the next
// message. That inversion is why New Jarvis needs its own loop instead of
// reusing src/lib/jarvis/server/agent.ts, whose read tools all run server-side.
//
// Descriptions are written for the model and they are blunt on purpose. A tool
// description that oversells what it can do produces an agent that confidently
// tries the wrong thing and reports success.
// ---------------------------------------------------------------------------

export interface AgentTool {
  name: string;
  /**
   * Where this runs.
   *
   *   "bridge" — the local agent on 127.0.0.1, so it needs the PC.
   *   "hub"    — the owner's own stores, in this tab, with no agent at all.
   *              Memory, the Life Record, folders, lists and the calendar keep
   *              working when the bridge is down, which is most of the time.
   */
  kind: "bridge" | "hub";
  /** The bridge route, or a "hub/…" key the page dispatches on. */
  route: string;
  description: string;
  parameters: Record<string, unknown>;
  /**
   * Which capability must be up for this to be offered. Undefined means it
   * always is — which is what makes the hub tools survive a stopped agent.
   */
  needs?: "browser" | "shell" | "files" | "system" | "harness" | "mcp" | "cli";
}

import { FIELD_BY_KEY } from "@/lib/jarvis/record/types";
import { HUB_TOOLS } from "@/lib/video-hub/tools";
import { PERSONA_TOOLS } from "@/lib/social-personas/jarvisTools";

const str = (description: string) => ({ type: "string", description });

/**
 * The Record's real field keys, handed to the model.
 *
 * Without them it invents plausible ones — "council_tax_account" for a council
 * tax page — and the write silently matches nothing and saves nothing, which
 * looks from the outside exactly like the feature not working.
 */
export const RECORD_KEYS = [...FIELD_BY_KEY.keys()].sort();
const KEY_LIST = RECORD_KEYS.join(", ");

export const AGENT_TOOLS: AgentTool[] = [
  // --- browser ------------------------------------------------------------
  {
    name: "browser_open",
    kind: "bridge",
    route: "browser/open",
    needs: "browser",
    description:
      "Open a URL in the owner's automation browser. It keeps a real profile, so sites they have signed into stay signed in. Returns the tab id and title.",
    parameters: {
      type: "object",
      properties: { url: str("The address. A bare domain is fine.") },
      required: ["url"],
    },
  },
  {
    name: "browser_read",
    kind: "bridge",
    route: "browser/read",
    needs: "browser",
    description:
      "Read the current page: its visible text plus every clickable and typable control, each with a ref. You MUST call this before clicking or typing — refs only exist after a read, and they go stale when the page changes.",
    parameters: {
      type: "object",
      properties: { tabId: str("Which tab. Defaults to the most recent.") },
    },
  },
  {
    name: "browser_click",
    kind: "bridge",
    route: "browser/click",
    needs: "browser",
    description:
      "Click a control by the ref from browser_read. Always pass `name` as well — the owner's confirmation gate shows it, and a click on something irreversible is stopped for their yes.",
    parameters: {
      type: "object",
      properties: {
        ref: str("A ref from the last browser_read, e.g. ref_12."),
        name: str("The control's visible label, copied from the read."),
        tabId: str("Which tab."),
      },
      required: ["ref", "name"],
    },
  },
  {
    name: "browser_type",
    kind: "bridge",
    route: "browser/type",
    needs: "browser",
    description:
      "Type into a field by its ref. Set submit only when the form really should be sent — that stops for the owner's yes. Never type a password, a card number or a government ID.",
    parameters: {
      type: "object",
      properties: {
        ref: str("A ref from the last browser_read."),
        value: str("The text to put in the field."),
        name: str("The field's visible label."),
        submit: { type: "boolean", description: "Press Enter afterwards." },
        tabId: str("Which tab."),
      },
      required: ["ref", "value"],
    },
  },
  {
    name: "browser_scroll",
    kind: "bridge",
    route: "browser/scroll",
    needs: "browser",
    description: "Scroll the page. Read again afterwards — new controls get new refs.",
    parameters: {
      type: "object",
      properties: {
        direction: { type: "string", enum: ["up", "down"] },
        tabId: str("Which tab."),
      },
    },
  },
  {
    name: "browser_navigate",
    kind: "bridge",
    route: "browser/navigate",
    needs: "browser",
    description: "Go back, forward, or reload.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["back", "forward", "reload"] },
        tabId: str("Which tab."),
      },
      required: ["action"],
    },
  },
  {
    name: "page_fields",
    kind: "bridge",
    route: "browser/fields",
    needs: "browser",
    description:
      "List the form fields on the page — their keys, labels, whether they are filled, and a MASKED preview. "
      + "You never see the values themselves, by design. Use this to decide which fields are worth keeping, "
      + "then call record_capture with their keys; the value goes from the page to the owner's Record without "
      + "passing through you. This is the only way to save something sensitive, and the right way to save anything "
      + "read off a form.",
    parameters: { type: "object", properties: { tabId: str("Which tab.") } },
  },
  {
    name: "browser_tabs",
    kind: "bridge",
    route: "browser/tabs",
    needs: "browser",
    description: "List the open tabs with their ids, titles and URLs.",
    parameters: { type: "object", properties: {} },
  },

  // --- the machine --------------------------------------------------------
  {
    name: "shell_run",
    kind: "bridge",
    route: "shell",
    needs: "shell",
    description:
      "Run one PowerShell command on the owner's PC and read its output. Prefer one simple command over a chained pipeline — a chain cannot be vouched for, so it is treated as an action. Deleting, pushing and publishing always stop for their yes; everything else runs or asks according to how much they have trusted you, which is not yours to predict. Call the tool and let the gate decide — never ask in words first.",
    parameters: {
      type: "object",
      properties: {
        command: str("The command."),
        cwd: str("Where to run it. Defaults to their home folder."),
      },
      required: ["command"],
    },
  },
  {
    name: "files_list",
    kind: "bridge",
    route: "files/list",
    needs: "files",
    description: "List a folder on the owner's PC.",
    parameters: { type: "object", properties: { path: str("Absolute path.") }, required: ["path"] },
  },
  {
    name: "files_read",
    kind: "bridge",
    route: "files/read",
    needs: "files",
    description: "Read a text file on the owner's PC. Long files come back truncated, and say so.",
    parameters: { type: "object", properties: { path: str("Absolute path.") }, required: ["path"] },
  },
  {
    name: "files_write",
    kind: "bridge",
    route: "files/write",
    needs: "files",
    description:
      "Write a text file on the owner's PC, replacing whatever is there. Read it first if you mean to edit rather than replace. A path that holds secrets always stops for their yes; an ordinary file may simply be written, so do not ask in words first.",
    parameters: {
      type: "object",
      properties: { path: str("Absolute path."), text: str("The full new contents.") },
      required: ["path", "text"],
    },
  },
  {
    name: "system_windows",
    kind: "bridge",
    route: "system/windows",
    needs: "system",
    description: "List the windows open on the owner's PC, with their process ids.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "system_focus",
    kind: "bridge",
    route: "system/focus",
    needs: "system",
    description: "Bring a window to the front by its pid, from system_windows.",
    parameters: { type: "object", properties: { pid: { type: "number" } }, required: ["pid"] },
  },
  {
    name: "system_launch",
    kind: "bridge",
    route: "system/launch",
    needs: "system",
    description: "Start a program or open a file with its default app. Stops for the owner's yes.",
    parameters: {
      type: "object",
      properties: { target: str("An executable, a document, or a URL.") },
      required: ["target"],
    },
  },
  {
    name: "system_screenshot",
    kind: "bridge",
    route: "system/screenshot",
    needs: "system",
    description: "Take a picture of the owner's screen so you can see what they see.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "system_info",
    kind: "bridge",
    route: "system/info",
    needs: "system",
    description: "Read this PC: hostname, user, OS, memory.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "clipboard_read",
    kind: "bridge",
    route: "system/clipboard/read",
    needs: "system",
    description: "Read what the owner has copied.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "clipboard_write",
    kind: "bridge",
    route: "system/clipboard/write",
    needs: "system",
    description: "Put text on the owner's clipboard, replacing what was there. May stop for their yes.",
    parameters: {
      type: "object",
      properties: { text: str("The text to copy.") },
      required: ["text"],
    },
  },
  // --- the owner's own stores -------------------------------------------
  // No `needs`: these run in this tab against the same data /apps/jarvis
  // uses, so they keep working when the local agent is stopped.
  {
    name: "record_capture",
    kind: "hub",
    route: "hub/record_capture",
    description:
      "Save fields you listed with page_fields into the owner's Life Record. Name the field keys and say which "
      + "Record field each one is. You are naming keys, not values — the value is taken from the copy this tab "
      + "already holds and written locally, so it never reaches you. Use this for anything a form asked for: "
      + "account numbers, reference numbers, addresses, employer details. "
      + `The Record field key you map to must be one of: ${KEY_LIST}. If nothing fits, say so instead of inventing a key.`,
    parameters: {
      type: "object",
      properties: {
        map: {
          type: "object",
          description: "Page field key → Record field key, e.g. {\"acct\":\"council_tax_account\"}.",
          additionalProperties: { type: "string" },
        },
        because: str("Where this came from, shown beside each value in the Record."),
      },
      required: ["map"],
      // The Record key must be one of these; anything else matches no field
      // and saves nothing.
      "x-record-keys": KEY_LIST,
    },
  },
  {
    name: "record_set",
    kind: "hub",
    route: "hub/record_set",
    description:
      "Write facts the owner has TOLD you into their Life Record — address, household, income, work history, "
      + "schools, references. Never a value they did not give you. Sensitive keys are refused here by design; "
      + "use record_capture for those, which never shows you the value. "
      // The Forms chat is where the owner watches details land on a named
      // profile and says yes or no to each. This tool writes with no card,
      // no profile and no yes, so on that lane it is the wrong door — it
      // answered "Saved your mailing address to your Life Record" when what
      // he asked for was to see which profile it was going to.
      + "NOT on the Forms lane: there, a detail the owner just told you goes through profile_propose, which "
      + "shows them a card naming the profile it is for and waits for Keep it. Use record_set there only when "
      + "they say in words to put something straight in the Record. "
      + `The Record field key must be one of: ${KEY_LIST}.`,
    parameters: {
      type: "object",
      properties: {
        fields: { type: "object", description: "Record field key → value.", additionalProperties: { type: "string" } },
        because: str("Where this came from."),
      },
      required: ["fields"],
    },
  },
  {
    // The Profiles BOARD — a different store from the Life Record above, and
    // the only place a business's own details live. Hub, because the board is
    // in the owner's own tab; a proposal rather than a write, because the board
    // is their record and there is one doorway into it, with their hand on it.
    name: "profile_propose",
    kind: "hub",
    route: "hub/profile_propose",
    description:
      "Offer details the owner has TOLD you for one of their profiles — their own, or one of their businesses. "
      // A date of birth sat between the two tools: this one said "only what the
      // Record has no field for", record_set said "not on the Forms lane", and
      // the owner's birthday got no card at all (2026-12-24).
      + "On the Forms lane EVERY detail goes through this tool - a date of birth, an address, a phone, a name - "
      + "even when the Life Record has a field for it. Elsewhere, use this for anything a form would ask that the Life Record has no field for: a company's legal and trading "
      + "name, its EIN or company number, its registered and mailing address, its own phone and email, a licence "
      + "number, an account reference with a supplier, a vehicle's VIN. Each detail becomes a card in the popup over "
      + "whatever they are looking at, with Keep it / Not that, so NOTHING is saved until the owner says yes — tell "
      + "them the card is up in front of them, never that it is saved, and never send them to a tab to find it. "
      + "Name the profile the way they do ('Northside Prints', 'me', or their own first name - that is 'me' too); an unknown name "
      + "creates that profile when they keep the first detail. Never a value they did not give you, and never a "
      + "password, card number or Social Security number — those go through record_capture, which never shows you "
      + "the value. A detail kept here is a normal row on the profile, so forms can use it; the owner hides it in "
      + "Profiles if they want it covered up. When they correct which profile a detail belongs to, send it again "
      + "with instead_of set to the profile you named before.",
    parameters: {
      type: "object",
      properties: {
        profile: str("Whose profile it is, in the owner's words: \"me\", \"Northside Prints\"."),
        kind: {
          type: "string",
          enum: ["person", "business"],
          description: "Whether that profile is a person or a business. Decides where a new one is created.",
        },
        section: str("The section it belongs in: \"Details\", \"Tax\", \"Insurance\". Defaults to Details."),
        instead_of: str(
          "ONLY when the owner is correcting where a detail you already offered belongs (\"no, that's for "
          + "Northside Prints\"): the profile it was offered for last time. The card waiting for that profile is "
          + "re-aimed in place instead of a second one appearing. Leave it out otherwise — the same detail can "
          + "genuinely belong to both them and their business.",
        ),
        facts: {
          type: "array",
          description: "The details, as label and value pairs.",
          items: {
            type: "object",
            properties: {
              label: str("How a form would ask for it: \"EIN\", \"Mailing address\"."),
              value: str("What the owner said it is."),
            },
            required: ["label", "value"],
          },
        },
      },
      required: ["profile", "facts"],
    },
  },
  {
    // Taking a row OFF a profile. Same door as putting one on: the owner's yes
    // is what acts, and the card names the profile and shows what would go
    // (owner, 2026-12-24: "i should be able to talk to my jarvis and tell it to
    // remove things from my profile and it shows the pop up with the info
    // asking to confirm the deletion from that profile").
    name: "profile_remove",
    kind: "hub",
    route: "hub/profile_remove",
    description:
      "Offer to TAKE A DETAIL OFF one of the owner's profiles, when they ask you to remove, delete, take off or get "
      + "rid of something on it. Put THEIR OWN WORDS in `what` — the label if they named one (\"EIN\"), or the value "
      + "itself if that is what they spelled out (\"418 Alder St\", \"513-555-0184\"). The tool matches labels AND "
      + "values, so do not translate what they said into a field name you guessed: that is how an address they read "
      + "out loud went unfound on a board that was holding it. For `profile`, pass their word as they said it — "
      + "\"me\", \"my profile\" and \"mine\" all mean their own. One call per thing they named. It finds the "
      + "matching row and puts a confirm card in front of them showing "
      + "the profile and the value: NOTHING is removed until they say yes, so tell them the card is up, never that "
      + "it is gone. If several profiles carry that label the tool says which ones and removes nothing — ask them "
      + "which one they mean and call it again with profile set. If the label matches nothing it says so; do not "
      + "guess a different row — but the answer then carries `holds`, every row those profiles DO have: name those "
      + "back to them and ask which, instead of asking how it is labelled. A row marked secret can be taken off too, "
      + "and its value is never shown to you.",
    parameters: {
      type: "object",
      properties: {
        what: str("The owner's own words for what should go: a label (\"mailing address\", \"EIN\") or the value they spelled out (\"418 Alder St\")."),
        profile: str("Which profile it is on, when they named one: \"Northside Prints\", \"me\". Leave out if they did not."),
        because: str("Why they said it should go, for the line under the card."),
      },
      required: ["what"],
    },
  },
  {
    // Hub, because the VALUE comes from the Record in the owner's own tab and
    // never passes through the model or a server; needs the browser, because
    // that tab then types it into the page through the bridge.
    name: "record_fill",
    kind: "hub",
    route: "hub/record_fill",
    needs: "browser",
    description:
      "Fill a box on the page from the owner's Life Record by its Record key — their name, email, phone, address and so on. "
      + "You name the key; their tab types the value in, so you never see it. Use this instead of browser_type for any "
      + "personal detail they've saved. Sensitive keys are refused. Never submits — pressing Enter or Send is a separate step. "
      + `The Record field key must be one of: ${KEY_LIST}.`,
    parameters: {
      type: "object",
      properties: {
        ref: str("The box's ref from the last browser_read."),
        key: str("The Record field key whose value goes in."),
        name: str("The box's visible label, copied from the read."),
        tabId: str("Which tab."),
      },
      required: ["ref", "key", "name"],
    },
  },
  {
    // Hub, for the same reason record_fill is: the whole run happens in the
    // owner's own tab, reading their Record and Profile out of its storage.
    // What comes back to the model is COUNTS and QUESTIONS — never an answer,
    // never a value. So "fill in this application" is one tool call and the
    // transcript it leaves behind holds none of the owner's details.
    name: "form_fill",
    kind: "hub",
    route: "hub/form_fill",
    needs: "browser",
    description:
      "Fill a whole form on the page from the owner's Profile and Life Record. Reads every box, works out what each "
      + "one is asking, finds the answer, and opens the Form Assistant panel so the owner can see each answer and where "
      + "it came from. Use this the moment they ask you to fill in a form, an application or a sign-up — it is better "
      + "than reading the page and calling record_fill box by box. It NEVER submits, accepts terms, signs or pays, and "
      + "it leaves anything it does not know blank rather than inventing it. You get back how many boxes it answered "
      + "and which questions it could not, so you can ask the owner for those.",
    parameters: {
      type: "object",
      properties: {
        mode: {
          type: "string",
          enum: ["safe", "review", "manual"],
          description:
            "safe = fill what it is sure of and show the owner afterwards. review = propose everything and fill "
            + "nothing until they approve (the default, and the right one unless they said otherwise). "
            + "manual = fill only what they have already confirmed.",
        },
        tabId: str("Which tab the form is in."),
      },
      required: [],
    },
  },
  // --- the vault ----------------------------------------------------------
  // The owner's Obsidian vault is the source of truth for everything they
  // wrote on purpose, so these rank above memory search when the question is
  // about their own notes, plans or decisions.
  {
    name: "vault_note",
    kind: "bridge",
    route: "vault/peek",
    needs: "files",
    description:
      "Read one note from the owner's Obsidian vault, by its vault-relative path (e.g. 'topics/Zone Recovery.md'). "
      + "Returns the note's full markdown including its frontmatter. Use this when you know which note you want; "
      + "search memory first if you do not.",
    parameters: {
      type: "object",
      properties: { path: str("Vault-relative path, with the .md extension.") },
      required: ["path"],
    },
  },
  {
    name: "vault_append",
    kind: "bridge",
    route: "vault/append",
    needs: "files",
    description:
      "Add text to the END of an existing note in the vault. This is the safe way to write: nothing already in "
      + "the note is changed or removed. Use it to log something under a note that already exists. To create a "
      + "NEW note use vault_write. Never use it to 'update' a note by appending a corrected copy — say what "
      + "changed instead.",
    parameters: {
      type: "object",
      properties: {
        path: str("Vault-relative path of the note to add to."),
        text: str("Markdown to add. It goes after everything already there."),
      },
      required: ["path", "text"],
    },
  },
  {
    name: "vault_write",
    kind: "bridge",
    route: "vault/write",
    needs: "files",
    description:
      "Create a new note in the vault at a path that does not exist yet. Write real markdown: frontmatter with a "
      + "title, then the body, and [[wikilinks]] to the notes it relates to — the links are what put it on the "
      + "owner's graph, so a note with none is a note they will not find again. It will NOT overwrite an existing "
      + "note; if one is already there you are told so and nothing is written.",
    parameters: {
      type: "object",
      properties: {
        path: str("Vault-relative path, ending .md. Put it in inbox/, notes/, people/, topics/ or decisions/."),
        text: str("The whole note, as markdown."),
      },
      required: ["path", "text"],
    },
  },
  {
    name: "propose_memory",
    kind: "hub",
    route: "hub/propose_memory",
    description:
      "Propose a durable memory when the owner states something lasting — a preference, a decision, a lesson, a "
      + "fact about how they work. It is a PROPOSAL: a card pops up in front of them in the chat with Save it / "
      + "Not that, so they answer it without going anywhere. Do not propose something already in memory, and do "
      + "not propose passing detail that will not matter next month.",
    parameters: {
      type: "object",
      properties: {
        title: str("A short name for it."),
        content: str("The fact itself, in one or two sentences."),
        origin: str("Where it came from, e.g. 'from the page you had open'."),
      },
      required: ["title", "content"],
    },
  },
  {
    name: "dashboard_add_note",
    kind: "hub",
    route: "hub/dashboard_add_note",
    description:
      "Save a note into the owner's Folders (nested: folders inside folders). Use folders_ask first when you are not "
      + "sure where it belongs. Keep the owner's text whole — do not summarise facts away. The owner always sees the "
      + "content and the exact destination and confirms before it is saved.",
    parameters: {
      type: "object",
      properties: {
        title: str("Note title."),
        body: str("The note, verbatim or lightly formatted."),
        folder: str("Folder path from the root, e.g. 'Trading > Gold Strategies'. Leave empty for Unfiled."),
      },
      required: ["title", "body"],
    },
  },
  {
    name: "folders_ask",
    kind: "hub",
    route: "hub/folders_ask",
    description:
      "Ask the owner's Folders agent (their nested knowledge base, with RAG over everything saved). Use it for "
      + "'where did I save…', 'what did I write about…', 'summarise my X folder', and to find the best existing folder "
      + "before dashboard_add_note. Returns the answer with each source's title and folder path. Read-only.",
    parameters: {
      type: "object",
      properties: { question: str("The question, in the owner's words.") },
      required: ["question"],
    },
  },
  {
    name: "lists_add_item",
    kind: "hub",
    route: "hub/lists_add_item",
    description: "Add an entry to one of the owner's shared lists.",
    parameters: {
      type: "object",
      properties: {
        text: str("The entry."),
        list: str("Which list. Defaults to To-Do."),
        priority: str("high, medium or low."),
        private: { type: "boolean", description: "Keep it visible only to them." },
      },
      required: ["text"],
    },
  },
  {
    name: "dashboard_add_event",
    kind: "hub",
    route: "hub/dashboard_add_event",
    description:
      "Put something on the owner's calendar (the one their Dashboard Calendar widget, Calendar tab and reminders read). Use it whenever they say \"add this to my calendar\", \"remind me on…\", \"I have X on Friday\" — or attach a flyer/screenshot of an event: read the title, date, time and place off it. Work out the real date from TODAY (\"Friday\" = the coming Friday). A person's yearly birthday goes to birthday_add instead, not here. After it's added, say in one line what went on which day.",
    parameters: {
      type: "object",
      properties: {
        title: str("What it is."),
        date: str("YYYY-MM-DD, worked out from today when they said a weekday or 'tomorrow'."),
        time: str("HH:MM 24-hour, optional — leave out for an all-day event."),
        location: str("Where, optional."),
        notes: str("Anything else worth keeping, optional."),
        reminder_minutes: { type: "number", description: "Minutes before to remind them. Default 1440 (a day before)." },
      },
      required: ["title", "date"],
    },
  },
  // ----- Bills -------------------------------------------------------------
  // The Bills chat's own lane. Bills live in the browser (most are DERIVED
  // from rows in the Profiles app), so these run client-side through
  // dashboardBridge, same seam as the calendar.
  //
  // The descriptions carry one rule the model must not be allowed to break:
  // a bill is NEVER paid because its date passed. bill_mark_paid is for the
  // owner telling it they paid something; the bank sync is the only other
  // thing that may close a bill, and it needs a matched charge.
  {
    name: "bills_list",
    kind: "hub",
    route: "hub/bills_list",
    description:
      "Read the owner's bills and what is due. Use it for \"what's due this week\", \"what do I still owe this month\", "
      + "\"did I pay the electric\", \"how much are my bills\", \"what did I pay Spectrum last year\" — and ALWAYS before "
      + "adding a bill, so an existing one is edited instead of a second copy being created. Returns each bill with its "
      + "amount, how often it repeats, the next due date, whether it is paid, and for a paid one what proved it (the "
      + "owner's own tick, or a matched bank charge). Read-only.",
    parameters: {
      type: "object",
      properties: {
        window: str("Optional: \"month\" (default), \"week\", \"next-30\", \"overdue\", or \"history\" for what has been paid."),
        name: str("Optional: only bills whose name or payee matches this."),
      },
      required: [],
    },
  },
  {
    name: "bill_add",
    kind: "hub",
    route: "hub/bill_add",
    description:
      "Add a bill the owner pays. Use it when they say what they pay and when — \"I pay Spectrum $89.99 on the 12th\", "
      + "\"rent is 1400 on the 1st\", \"car insurance 142 a month\", \"my domain renews every year in March\". "
      + "Call bills_list FIRST: if the bill is already there, call bill_update instead — a second copy is the exact bug "
      + "the owner asked to have fixed. "
      + "If you do not know HOW OFTEN it repeats, or WHICH DAY it lands on, ASK before calling this; a bill on the wrong "
      + "day is worse than a bill not yet added. `payee` is who the money actually goes to as it appears on a bank "
      + "statement (\"Duke Energy\", not \"electric\") — that is what a bank charge is later matched against, so it is "
      + "worth asking for. After it is added, say in one line what was added, how often, and the next date it falls due.",
    parameters: {
      type: "object",
      properties: {
        name: str("What the owner calls it: \"Electric\", \"Rent\", \"Spectrum\"."),
        amount: { type: "number", description: "What they pay, per occurrence. Positive." },
        cadence: str("weekly, fortnightly, monthly, quarterly, annual, or one_off."),
        day_of_month: { type: "number", description: "1-31 for monthly/quarterly/annual. 31 means the last day of the month." },
        weekday: str("For weekly/fortnightly: the day name, e.g. \"friday\"."),
        month: str("For annual: the month name, e.g. \"march\"."),
        date: str("YYYY-MM-DD. Required for one_off; for a repeat, the first time it falls due."),
        payee: str("Who the money goes to, as a bank statement would show it: \"Duke Energy\", \"Spectrum\"."),
        payee_kind: str("One of: electric, gas, water, internet, phone, tv, rent, mortgage, card, loan, insurance, subscription, tax, childcare, other."),
        autopay: { type: "boolean", description: "True when it comes out by itself." },
        profile: str("Optional: whose bill it is, when it belongs to a profile (a person or a business)."),
        notes: str("Anything else worth keeping."),
      },
      required: ["name", "amount", "cadence"],
    },
  },
  {
    name: "bill_update",
    kind: "hub",
    route: "hub/bill_update",
    description:
      "Change a bill the owner already has, or pause/unpause it. Use it for \"the electric went up to 240\", "
      + "\"rent moved to the 5th\", \"pause my gym membership\", \"Netflix is cancelled\" (pause it, or remove it if they "
      + "say it is gone for good). Name the bill the way the owner did; it is matched loosely. Only send the fields that "
      + "change. Say in one line what changed and what the next due date is now.",
    parameters: {
      type: "object",
      properties: {
        bill: str("Which bill, in the owner's words."),
        amount: { type: "number", description: "The new amount." },
        cadence: str("The new rhythm: weekly, fortnightly, monthly, quarterly, annual, one_off."),
        day_of_month: { type: "number", description: "The new day, 1-31. 31 means the last day." },
        weekday: str("For weekly/fortnightly: the new day name."),
        date: str("YYYY-MM-DD: the new first/next due date."),
        payee: str("Who the money goes to, as a statement shows it."),
        payee_kind: str("electric, gas, water, internet, phone, tv, rent, mortgage, card, loan, insurance, subscription, tax, childcare, other."),
        paused: { type: "boolean", description: "True to pause it (it stops appearing as due), false to bring it back." },
        autopay: { type: "boolean", description: "Whether it comes out by itself." },
        notes: str("Replacement notes."),
      },
      required: ["bill"],
    },
  },
  {
    name: "bill_remove",
    kind: "hub",
    route: "hub/bill_remove",
    description:
      "Take a bill off the list for good — only when the owner says it is finished, cancelled or was never theirs. "
      + "If they might start paying it again, bill_update with paused:true is the better answer and keeps its history. "
      + "A bill that came from a profile is taken off the Bills tab but its row stays in the profile, and you must say so.",
    parameters: {
      type: "object",
      properties: { bill: str("Which bill, in the owner's words.") },
      required: ["bill"],
    },
  },
  {
    name: "bill_mark_paid",
    kind: "hub",
    route: "hub/bill_mark_paid",
    description:
      "Record that the owner PAID a bill, when they tell you they did: \"I paid the electric\", \"rent went out "
      + "yesterday\", \"that one's covered\". It marks ONE occurrence, not the bill forever — so work out WHICH due date "
      + "they mean (usually the nearest unpaid one; ask if two are open). "
      + "NEVER call this because a due date has gone by. A date that passed with no payment means the bill is LATE, and "
      + "saying it is paid would be inventing a payment. Pass paid:false to undo a tick. "
      + "Say in one line which bill and which due date was marked.",
    parameters: {
      type: "object",
      properties: {
        bill: str("Which bill, in the owner's words."),
        due: str("YYYY-MM-DD: the day it was DUE. Leave out for the nearest unpaid occurrence."),
        paid_on: str("YYYY-MM-DD: the day the money actually moved, when they said."),
        paid: { type: "boolean", description: "False to undo a paid mark. Defaults to true." },
      },
      required: ["bill"],
    },
  },
  {
    name: "bill_set_payee",
    kind: "hub",
    route: "hub/bill_set_payee",
    description:
      "Say who a bill is paid THROUGH, and whether the bank may close it by itself. Use it for \"electric is Duke "
      + "Energy\", \"that comes off my Chase card\", \"yes, mark Spectrum paid automatically when you see it\". "
      + "`auto_paid` is permission, and it is per bill: only set it true when the owner says so in words for THAT bill. "
      + "Connecting a bank is permission to read it, never permission to start closing bills.",
    parameters: {
      type: "object",
      properties: {
        bill: str("Which bill, in the owner's words."),
        payee: str("Who the money goes to, as a bank statement would show it."),
        payee_kind: str("electric, gas, water, internet, phone, tv, rent, mortgage, card, loan, insurance, subscription, tax, childcare, other."),
        payee_url: str("The page the owner goes to in order to pay it, only when they give it. Never guess one from the company's name — a wrong address here is somewhere they would type a card number."),
        auto_paid: { type: "boolean", description: "True only when the owner has said this bill may be marked paid automatically from a matched bank charge." },
      },
      required: ["bill"],
    },
  },
  {
    name: "birthday_add",
    kind: "hub",
    route: "hub/birthday_add",
    description:
      "Save a family member's or friend's birthday (\"add Mom's birthday, March 14\", \"my friend Tyler was born 7/4/1995\"). ONE call puts it everywhere: on their calendar every year, and in their Dashboard notifications starting 2 days before. If that person is already saved it updates them instead of adding a duplicate. Several people in one message = one call each. Afterwards say in one line who was saved and when.",
    parameters: {
      type: "object",
      properties: {
        name: str("Their name, or what the owner calls them (\"Mom\") when no name was given."),
        date: str("The birthday as said: \"March 14\", \"3/14\", \"1990-03-14\". Include the birth year only if they said it."),
        relation: str("Who they are to the owner: Mom, cousin, best friend… optional."),
        circle: str("family or friend. Optional — guessed from the relation."),
        notes: str("Gift ideas or anything else they said, optional."),
      },
      required: ["name", "date"],
    },
  },
  {
    name: "birthday_remove",
    kind: "hub",
    route: "hub/birthday_remove",
    description: "Remove a saved birthday by the person's name (it disappears from the calendar and notifications).",
    parameters: {
      type: "object",
      properties: { name: str("The person's name as saved.") },
      required: ["name"],
    },
  },
  {
    name: "home_remote",
    kind: "hub",
    route: "hub/home_remote",
    description:
      "Jarvis Remote: switch things in the owner's home — lights, TVs, speakers, fans, thermostats, plugs, curtains and scenes. Use it for any request like “turn off the living room lights”, “set the thermostat to 70”, “volume up on the TV” or “movie night”. Pass one short plain command naming the device, room or kind and what to do. It replies with what changed, or why it couldn't (say that to the owner as is).",
    parameters: {
      type: "object",
      properties: { command: str("One plain command, e.g. “turn off the bedroom lights”.") },
      required: ["command"],
    },
  },
  {
    name: "video_swap",
    kind: "hub",
    route: "hub/video_swap",
    description:
      "RECAST A VIDEO — put different people in a clip that already exists, and/or change what is behind them, keeping the original motion. Use it whenever they ask to swap, replace or recast who is in a video (\"make a video of Brandy as the lady dancing\", \"put me in this clip\", \"replace the man at the bar with Deen\"), or to change a clip's background, or when they name Custom Video Swap. It opens the CASTING SHEET on their screen: the clip's first frame, everyone in the clip paired with who they become, names they can edit, their personas to drag in, and a background slot. A persona they named is already in a chair. Any clip and pictures on this message go in automatically. Pass `said` as their own sentence, word for word — the sheet prints it back to them and reads the cast out of it, so a paraphrase loses who becomes who. This is NOT for making a new video from nothing (that is the video studio) and NOT for a still picture (that is draw_image). It does not render anything: they press Make it on the sheet. So after calling it, say in one short line that the sheet is open and what is already in it — never paste a link, never list the steps.",
    parameters: {
      type: "object",
      properties: {
        said: str("Their request, in their own words, complete — who becomes who, and anything they said about the background."),
      },
      required: ["said"],
    },
  },
  {
    name: "app_builder",
    kind: "hub",
    route: "hub/app_builder",
    description:
      "The owner's App Builder. EVERY request to make a NEW app, website, web tool, plugin or workflow goes here — typed, spoken, or a Camera Autopilot job — and so does any request to recreate or change an app or workflow shown in an attached video or screenshot. It opens the request as an App Builder project: its super agent watches and reverse-engineers attached recordings (video-analyzer + rea), asks what the app is for, proposes features the owner accepts, denies or edits, then hands the build to Claude Code on the PC, which runs it as the eight-phase dev company (app-pipeline: discover → architecture → design → prototype → build → test → repair → ship, machine-checked — no dead buttons, no dead links, every flow tested) with felix, prompt-enhancer, the design skill, software-factory and claude-security. Pictures and videos attached to this message go with it automatically. Pass the request in the owner's own words, with everything they said about it. Do NOT use this for a small change to an app that already exists — edit that one directly. Do NOT use it for GAMES — any game goes to game_studio. Calling it opens App Builder on the user's screen inside Jarvis (full screen on a phone), so after calling it just say in one short line that it's open in front of them — don't paste a link.",
    parameters: {
      type: "object",
      properties: {
        idea: str("What they want built (or recreated / changed from the attached recording), in their own words, complete."),
      },
      required: ["idea"],
    },
  },
  {
    name: "draw_image",
    kind: "hub",
    route: "hub/draw_image",
    description:
      "DRAW A PICTURE. Use this whenever they ask for an image, picture, photo, drawing, illustration, logo, icon, poster, wallpaper, album cover, thumbnail, mockup or 'show me what X looks like' — anything whose answer is a picture rather than words. It is FREE and runs on their own machine: Nano Banana 3 through their Google Flow quota, stepping down to Flux 2 on their own graphics card. Any photo attached to THIS message is used as a reference automatically, which is how a person, a pet or a product stays the same from one picture to the next — so 'put him on a beach' with a photo attached draws THAT person. Write `prompt` as a full visual description, not their words repeated: say the subject, the setting, the light and the style, because the drawer never sees the conversation. Ask for the whole set in ONE call (`count`), never one call per picture — the set is matched to its own first image that way, and separate calls are not. The picture appears in your answer on its own, so afterwards just say in one short line what you made: never paste a link, never describe it back to them, never offer to show it.",
    parameters: {
      type: "object",
      properties: {
        prompt: str("The picture, described in full: subject, setting, light, style. Not their sentence repeated."),
        count: { type: "number", description: "How many, 1 to 4. One unless they asked for a few." },
        aspect: { type: "string", enum: ["square", "portrait", "landscape", "wide"], description: "The shape. Square unless the use says otherwise — portrait for a phone wallpaper, wide for a banner." },
      },
      required: ["prompt"],
    },
  },
  {
    name: "game_studio",
    kind: "hub",
    route: "hub/game_studio",
    description:
      "The owner's Game Studio. EVERY request to make, rebuild, recreate or improve a GAME goes here — from an idea, from reference videos or screenshots, or about a game that already exists (\"make God's Army better\"). It files the request into the Game Studio project for that game (the same project Claude Code works from, matched by name, so nothing is duplicated), keeps attached pictures and video frames as references, and opens the project on screen: blueprint, characters, assets, playtests, visual QA. Claude Code then builds it through the reference → analysis → blueprint → assets → build → playtest → compare loop. Pass the request in the owner's own words. After calling it, say in one short line that the project is open and what Claude Code will do next.",
    parameters: {
      type: "object",
      properties: {
        request: str("What game to make or what to change, in the owner's own words, complete."),
        title: str("The game's name, if they said one."),
        mode: { type: "string", enum: ["faithful", "creative"], description: "faithful = recreate the references closely; creative = keep the core and improve it. Leave out if they did not say." },
        for_whom: str("Who it is for, if they said (a client's name)."),
      },
      required: ["request"],
    },
  },
  // Video Studio: the same tools its own chat has, over the same records. Running
  // a whole skill (get_video_skill) needs the Studio chat's forms and renders,
  // so that one stays there; video_deck hands the owner over to it.
  ...HUB_TOOLS.filter((t) => t.name !== "get_video_skill").map<AgentTool>((t) => ({
    name: t.name,
    kind: "hub",
    route: `hub/${t.name}`,
    description: t.description,
    parameters: t.parameters,
  })),
  // Content Creator Studio: starting a channel and describing it. Video
  // Studio's tools above cover its ideas, plan and calendar over the same
  // board — these are the ones that MAKE a persona, which none of those can.
  ...PERSONA_TOOLS.map<AgentTool>((t) => ({
    name: t.name,
    kind: "hub",
    route: `hub/${t.name}`,
    description: t.description,
    parameters: t.parameters,
  })),
  // Cloud tools: run by the website itself, so a job never stops at "this
  // needs your PC". See src/lib/new-jarvis/web.ts and /api/new-jarvis/web.
  {
    name: "web_search",
    kind: "hub",
    route: "hub/web_search",
    description:
      "Search the web from the website (works with the PC off). Returns titles, links and snippets. Use it to look things up, find a repo, docs, a product or a page, then web_read the best result for detail.",
    parameters: {
      type: "object",
      properties: { query: str("What to search for, as you'd type it into a search box.") },
      required: ["query"],
    },
  },
  {
    name: "web_read",
    kind: "hub",
    route: "hub/web_read",
    description:
      "Read a public web page from the website (works with the PC off) and get its text, with links shown as \"text (url)\". Use for docs, articles, GitHub READMEs, product pages. It cannot sign in or click — pages that need a login or the owner's own accounts need the PC's browser.",
    parameters: {
      type: "object",
      properties: { url: str("The page's full address.") },
      required: ["url"],
    },
  },
  {
    name: "playbook",
    kind: "hub",
    route: "hub/playbook",
    description:
      "Open the owner's own rulebooks, the same ones Claude Code works from. `app`: where an app's code lives and its full record (what it does, features, what must keep working) — call this BEFORE changing or describing any existing app. `rules`: the part of their CLAUDE.md / AGENTS.md about something (mockups, design, errors, images, deploys, where things live). `skill`: a skill's full instructions by name (felix, app-pipeline, website-edit-mockups, house-standard…), to follow for this job. Works with the PC off.",
    parameters: {
      type: "object",
      properties: {
        open: { type: "string", enum: ["app", "rules", "skill"], description: "Which kind of thing to open." },
        name: str("For app: its name as the owner says it, or its slug. For skill: the skill's name."),
        about: str("For rules: the topic, in a few words. For app: optional, only the parts of the record about this."),
      },
      required: ["open"],
    },
  },
  {
    name: "show_mockups",
    kind: "hub",
    route: "hub/show_mockups",
    description:
      "Show three coded mockups of a change to an EXISTING app or website, on the owner's screen, before it is built. Use it for every change to how something looks, unless they said quick, rough, just do it or no mockups. It recreates the live page three ways with only that change made; they pick or tweak one, and the pick goes to the build from there. Do not also call work_start or queue_build for the same change: their pick starts it. New apps and sites get their mockups inside app_builder instead.",
    parameters: {
      type: "object",
      properties: {
        app: str("Which of the owner's apps, by name or slug. Leave out for an outside website and pass url."),
        url: str("The page's address, for a website that is not one of the apps, or a particular page of an app."),
        change: str("The whole change, in the owner's words, with every detail they gave."),
      },
      required: ["change"],
    },
  },
  {
    name: "queue_build",
    kind: "hub",
    route: "hub/queue_build",
    description:
      "Hand a change to one of the owner's EXISTING apps (a fix, a feature, a redesign) to Claude Code, which builds it in the cloud from the owner's repo — this is how code gets written when the PC is off. Files it in that app's In Queue folder; Claude Code picks it up, builds, and removes it when done. Pictures attached to this message go with it. Write the request complete and specific: what to change, where, and how it should behave on phone and computer. Not for NEW apps — those go to app_builder.",
    parameters: {
      type: "object",
      properties: {
        app: str("Which app — its name as the owner says it (e.g. \"Cook Connect\", \"Jarvis\") or its /apps/ slug."),
        request: str("The full change, in plain words, with everything the owner said about it."),
      },
      required: ["app", "request"],
    },
  },
  {
    name: "build_3d_asset",
    kind: "hub",
    route: "hub/build_3d_asset",
    description:
      "Start a 3D model of a real object or machine in the owner's 3D Assets app: from the pictures on this message, from a description, or three new ideas. Their PC does the rest for free (views, parts list, CAD, Three.js model, looping film). A picture starts building at once. A described machine is drawn first and waits for the owner to press Build it. Never for weapons, weapon look-alikes or armed vehicles.",
    parameters: {
      type: "object",
      properties: {
        what: str("What the object is, in the owner's words, with every detail they gave. For new ideas, the theme (or \"\")."),
        new_ideas: { type: "boolean", description: "True only when they asked for new ideas or the next batch, not for one particular object." },
      },
      required: ["what"],
    },
  },
  {
    name: "queue_command",
    kind: "hub",
    route: "hub/queue_command",
    description:
      "Give work to the owner's 24/7 Queue — the background engine on their server that keeps running with the PC off and the browser closed. Use it for anything that should run in the BACKGROUND, on a SCHEDULE, or CONTINUOUSLY: research and keep researching a topic, find/evaluate MT4 trading bots, recreate a video as H3 prompts, monitor sites/systems and report problems, recurring jobs ('every day at 9'), standing autonomous workflows ('24/7', 'keep finding'). Also to ask about or control queue tasks: what is running, pause/resume/stop one, change its schedule, answer its question. Pass the owner's words; the queue's own planner picks the app, agent, schedule and sub-tasks. Not for one quick lookup you can answer now (use web_search).",
    parameters: {
      type: "object",
      properties: {
        text: str("What the owner wants, in their words, with every detail they gave (apps, schedule, sources, what to change)."),
        task_id: str("Optional: the id of an existing queue task the owner is talking about."),
      },
      required: ["text"],
    },
  },

  // --- a coding agent, for the jobs one edit cannot finish -----------------
  // These are the difference between an assistant that can read and one that
  // can build. The bridge cuts a real git worktree, starts a real coding
  // harness in it, and keeps it running after this turn. See workbench.ts.
  {
    name: "work_start",
    kind: "hub",
    route: "hub/work_start",
    needs: "harness",
    description:
      "Start a REAL coding agent (your own builder, or Claude Code / DeepSeek when the owner names one) on this PC, in its own git worktree of the repo, and keep it running after you answer. Use it for work that is more than one edit: several files, a build or test loop, a feature that has to be wired end to end, or an app to change so much that doing it step by step would take thirty steps. Do NOT use it for a one-line change you can make with files_write, or for reading something. Give it the whole job in `task` — what to change, where, how it should behave on phone and computer, and how to know it is done. It can push, open a pull request and check the live site itself. After it starts, read progress with work_check. It runs under the Chat's Permissions setting.",
    parameters: {
      type: "object",
      properties: {
        task: str(
          "The complete brief, in the owner's words plus the specifics you learned: the files, the app path, the behaviour, the checks. This is the only thing the agent is told.",
        ),
        harness: {
          type: "string",
          enum: ["jarvis", "claude", "deepseek"],
          description: "Leave out: your own builder does it, with the owner's CLAUDE.md and skills loaded and no Claude sign-in needed. Set only when the owner names another.",
        },
        app: str("Which of the owner's apps this is for, by name or slug. Always pass it for an app change: the agent is then told where the code and the app's record are."),
        repo: str("The repository's folder on this PC. Leave out to use the hub's own checkout, which is what app edits want."),
        project: str("A NEW project's slug, instead of a repo — makes a fresh folder with its own git repo. Only for a brand-new app."),
        title: str("A short name for the thread, shown in the owner's harness list."),
      },
      required: ["task"],
    },
  },
  {
    name: "work_check",
    kind: "hub",
    route: "hub/work_check",
    needs: "harness",
    description:
      "Read what a running agent has done: the last thing it said, its recent steps, and whether it is blocked on a permission question. Waits a few seconds for something to happen, so call it once rather than in a tight loop. Pass the `since` cursor from the previous result to read only the new stretch; pass nothing on the first call.",
    parameters: {
      type: "object",
      properties: {
        threadId: str("The threadId work_start returned."),
        since: { type: "number", description: "The cursor from the previous work_check. Omit on the first call." },
        waitMs: { type: "number", description: "How long to wait for news, in ms. Default 15000, max 30000." },
      },
      required: ["threadId"],
    },
  },
  {
    name: "work_say",
    kind: "hub",
    route: "hub/work_say",
    needs: "harness",
    description:
      "Send the running agent another instruction — a correction, a missing detail, an answer to something it asked in prose. Use work_decide for a permission gate, not this.",
    parameters: {
      type: "object",
      properties: {
        threadId: str("The thread."),
        text: str("What to tell it. It becomes part of its conversation."),
      },
      required: ["threadId", "text"],
    },
  },
  {
    name: "work_decide",
    kind: "hub",
    route: "hub/work_decide",
    needs: "harness",
    description:
      "Answer the permission gate a running agent is blocked on. NEVER call this on your own judgement: read the gate, tell the owner exactly what it wants to do and why, and call it only after they say yes or no. `always: true` stops it asking again for that same tool in that thread.",
    parameters: {
      type: "object",
      properties: {
        threadId: str("The thread."),
        gateId: str("The gateId from work_check."),
        allow: { type: "boolean", description: "True to allow, false to refuse." },
        always: { type: "boolean", description: "Also allow this tool for the rest of the thread. Only with allow=true." },
        what: str("The gate's title from work_check, copied exactly — the owner sees this on the confirmation."),
      },
      required: ["threadId", "gateId", "allow"],
    },
  },
  {
    name: "work_finish",
    kind: "hub",
    route: "hub/work_finish",
    needs: "harness",
    description:
      "Inspect or close out a thread. `diff` shows the actual change in its worktree; `land` commits it to the thread's branch and merges into the base checkout when that checkout is clean (it refuses rather than guessing, and never pushes); `stop` stops the agent and keeps the worktree; `discard` stops it and deletes the worktree and branch. None of these put a change on the live site: only the owner does, with the Put it live button beside the chat, so point them to it when they ask. LANDING IS A REAL CHANGE to the owner's local repo — it is gated, and you should only ask for it once the work is reviewed.",
    parameters: {
      type: "object",
      properties: {
        threadId: str("The thread."),
        action: { type: "string", enum: ["diff", "land", "stop", "discard"] },
        message: str("The commit message, for land. One line that says what changed."),
        merge: { type: "boolean", description: "For land: merge into the base branch. Default true; false leaves it on its own branch." },
      },
      required: ["threadId", "action"],
    },
  },
  {
    name: "work_list",
    kind: "hub",
    route: "hub/work_list",
    needs: "harness",
    description: "Every coding-agent thread the PC helper is holding, with its status and branch. Use it before starting a second thread on the same job.",
    parameters: { type: "object", properties: {} },
  },

  // --- the services an app ships through ----------------------------------
  // Run by the website, so they work with the PC off. See devops.ts.
  {
    name: "github",
    kind: "hub",
    route: "hub/github",
    description:
      "Read and write the owner's GitHub. Actions: whoami, repos, repo, branches, commits, pulls, pull, pull_files, create_pull, merge_pull, issues, create_issue, read_file, write_file, delete_file, commit_files, runs, rerun, branches_delete. Write a file with write_file (one file, one commit) or commit_files (several files in ONE commit — preferred for an app change). Repo is owner/name and defaults to the hub's own repo. It works with the PC off. Never merge a pull request or delete a branch unless the owner explicitly asked for that.",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "whoami", "repos", "repo", "branches", "commits", "pulls", "pull", "pull_files",
            "create_pull", "merge_pull", "issues", "create_issue", "read_file", "write_file",
            "delete_file", "commit_files", "runs", "rerun", "branches_delete",
          ],
        },
        repo: str("owner/name. Defaults to the hub's repository."),
        path: str("File path inside the repo, for read_file / write_file / delete_file."),
        content: str("The file's FULL new contents, for write_file."),
        files: {
          type: "array",
          description: "For commit_files: the files to write, all in one commit.",
          items: {
            type: "object",
            properties: { path: { type: "string" }, content: { type: "string" } },
            required: ["path", "content"],
          },
        },
        message: str("Commit message."),
        branch: str("Branch to read from or write to. Defaults to the repo's default branch."),
        ref: str("A branch, tag or commit to read a file at."),
        title: str("Pull request or issue title."),
        body: str("Pull request or issue body."),
        head: str("For create_pull: the branch that has the change."),
        base: str("For create_pull: the branch to merge into. Default main."),
        number: { type: "number", description: "Pull request number, for pull / pull_files / merge_pull." },
        state: { type: "string", enum: ["open", "closed", "all"] },
        runId: { type: "number", description: "Actions run id, for rerun." },
        sha: str("Only when you already know it. Omit and Jarvis looks it up."),
        limit: { type: "number" },
      },
      required: ["action"],
    },
  },
  {
    name: "vercel",
    kind: "hub",
    route: "hub/vercel",
    description:
      "Read and control the owner's Vercel. Actions: whoami, teams, projects, project, deployments, deployment, logs, redeploy, env, env_set, domains. Use deployments + logs after a change ships to see whether it built and what it said; use redeploy to rebuild without a new commit. env_set is gated and immediately affects the live site — set the variable and tell the owner a redeploy is needed. Works with the PC off.",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["whoami", "teams", "projects", "project", "deployments", "deployment", "logs", "redeploy", "env", "env_set", "domains"],
        },
        project: str("Vercel project name or id."),
        deploymentId: str("Deployment id or url, for deployment / logs / redeploy."),
        key: str("Environment variable name, for env_set."),
        value: str("Environment variable value, for env_set."),
        target: { type: "array", items: { type: "string" }, description: "production, preview, development." },
        limit: { type: "number" },
      },
      required: ["action"],
    },
  },
  {
    name: "cloudflare",
    kind: "hub",
    route: "hub/cloudflare",
    description:
      "Read and change Cloudflare — the owner's account, or a client's own when you pass site. Actions: verify, accounts, zones, zone, dns, dns_add, dns_delete, workers, worker, deployments, domains, domain_add, domain_delete, builds, build_logs. Most endpoints are scoped to an account: call accounts first and pass account. Pass site=<website id or link> to act on THAT client's Cloudflare account instead of the owner's. domain_add takes the whole hostname (www.example.com) and the zone that holds it. Cloudflare REFUSES a custom domain while an old host's A or CNAME record still exists at that name — read dns first, delete only those, and NEVER delete an MX or TXT record, which are the client's email and proof of ownership. build_logs is how you find out why a deploy failed. It works with the PC off.",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "verify", "accounts", "zones", "zone", "dns", "dns_add", "dns_delete", "workers", "worker",
            "deployments", "domains", "domain_add", "domain_delete", "builds", "build_logs",
          ],
        },
        site: str("A website's id or private link — use that client's own Cloudflare account and token."),
        account: str("Cloudflare account id, from action=accounts."),
        zone: str("Zone id, from action=zones."),
        worker: str("The Worker's name, from action=workers."),
        hostname: str("For domain_add: the whole hostname, e.g. www.example.com."),
        record: str("DNS record id, for dns_delete."),
        domainId: str("Attached-domain id, for domain_delete."),
        build: str("Build uuid, for build_logs."),
        type: str("For dns_add: A, AAAA, CNAME, TXT…"),
        name: str("For dns_add: the record's name, or for zones: filter by domain."),
        content: str("For dns_add: what the record points at."),
        proxied: { type: "boolean", description: "For dns_add. Default true." },
        limit: { type: "number" },
      },
      required: ["action"],
    },
  },
  {
    name: "client_folder",
    kind: "hub",
    route: "hub/client_folder",
    description:
      "The folder of everything about one client website, in Website Studio: their business, contacts, domain, hosting, repo, brand, money and the access they gave. Actions: list (every website and whether it has a folder), read (one folder as text, plus the derived \"About this client\"), write (set a value by name — pass where=\"Hosting\", field=\"Account id\", value), add (a new folder inside it), note (free text on one folder). Read it BEFORE answering anything about a client: it is where their details actually are. Values in a secret row (tokens, logins, door codes) come back as [held in vault] and you cannot read them — say so rather than asking the owner to paste one into the chat.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "read", "write", "add", "note"] },
        site: str("The website's id or private link, from action=list."),
        where: str("For write/add/note: the folder's name, e.g. Hosting, Domain, Money."),
        field: str("For write: the row's name, e.g. \"Account id\", \"Renews\", \"Invoice to\"."),
        value: str("For write: what to put there."),
        pack: str("For add: client, contact, domain, hosting, repo, brand, billing, access, agreement or note."),
        notes: str("For note: the text."),
      },
      required: ["action"],
    },
  },
  {
    name: "client_project",
    kind: "hub",
    route: "hub/client_project",
    description:
      "Client projects: the websites and apps the owner builds FOR SOMEONE ELSE, each filed under that client in Website Studio \u203a My websites \u203a Client sites. " +
      "Call action=save the moment the owner says a build is for a client, a customer, another business or someone else \u2014 pass their words as `text` and it recognises it, matches the client they already have (or starts a new one), and saves the ORIGINAL prompt, what the site is for, and where it lives. Pictures and clips attached to that message are kept on it as references automatically. " +
      "Call action=find before working on a website that exists \u2014 by `repo`, the folder `path`, the `client` or the website's `name` \u2014 and it comes back with which client it belongs to and the original brief, so you build against what was actually asked for instead of re-asking. action=list shows every client and their websites. " +
      "It files NOTHING for the owner\u2019s own projects: if save comes back needsClient, ask whose it is in one line and call again with `client`. Never invent a client name.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["save", "find", "list"] },
        text: str("For save: the owner's words, complete \u2014 this is what says whether it is for a client and who."),
        client: str("The client's business or person name, when the owner named one."),
        for_client: { type: "boolean", description: "Pass true only when the owner said outright it is for a client, or false when they said it is their own." },
        name: str("The website's own name, if it has one."),
        prompt: str("For save: the original brief in the owner's own words. Written once and never overwritten."),
        overview: str("For save: what the website or app is for, its purpose and its main features."),
        repo: str("GitHub repository, \"owner/name\"."),
        path: str("The folder the code is in on the owner's PC."),
        preview_url: str("The preview address."),
        live_url: str("Where it is live."),
        project: str("An existing website's id (crp_\u2026), from find or list, to write to that one."),
      },
      required: ["action"],
    },
  },
  {
    name: "client_deliver",
    kind: "hub",
    route: "hub/client_deliver",
    description:
      "Getting a client's website live, as eight steps that each report their real state: a repository, the code pushed, Cloudflare connected, Cloudflare watching the repo, it deployed, DNS clear, the domain attached, it answers. Actions: status (read all eight live — do this first, it is the honest answer to \"is it live?\"), repo (give the site its own GitHub repository), connect (save and verify a Cloudflare API token for this client — only when the owner pasted one in the chat), log (the last Cloudflare build log, read into plain words — use it whenever a build failed, instead of guessing), clicks (the exact click path for the ONE step no API can do). Seven steps you can run yourself with the PC off. The exception is connecting the repo to Cloudflare Workers Builds: that is an OAuth grant a person has to accept, so there is no API for it — either drive it with the browser tools when the PC is on, or hand the owner the clicks from action=clicks. Never claim a site is live until status says it answered 200.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["status", "repo", "connect", "log", "clicks"] },
        site: str("The website's id or private link."),
        token: str("For connect: the Cloudflare API token the owner pasted."),
        account: str("For connect: which account to use, when the token can see several."),
      },
      required: ["action", "site"],
    },
  },
  {
    name: "supabase",
    kind: "hub",
    route: "hub/supabase",
    description:
      "Read and change the owner's Supabase. Actions: projects, project, api_keys, functions, secrets, set_secret, sql, tables, migrations. `sql` runs arbitrary SQL against the real database and is gated as a grave action — read first (tables, migrations) and prefer additive migrations over rewriting data. `api_keys` returns only the public anon key; never ask for the service-role key. Works with the PC off.",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["projects", "project", "api_keys", "functions", "secrets", "set_secret", "sql", "tables", "migrations"],
        },
        project: str("The project's ref — the id in its dashboard URL."),
        sql: str("The SQL to run, for action=sql."),
        name: str("Secret name, for set_secret."),
        value: str("Secret value, for set_secret."),
      },
      required: ["action"],
    },
  },

  // --- the PC's own tool supply -------------------------------------------
  {
    name: "mcp",
    kind: "hub",
    route: "hub/mcp",
    needs: "mcp",
    description:
      "Manage MCP servers on the owner's PC and call their tools. Actions: list, tools (what one offers), call, add, remove, enable, disable, restart. A server is a command that speaks MCP over stdio — e.g. npx -y @modelcontextprotocol/server-filesystem <folder>. Adding one runs an arbitrary program on their PC, so it is gated as grave; call `tools` before `call` so you use a real tool name and its real arguments.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "tools", "call", "add", "remove", "enable", "disable", "restart"] },
        server: str("The server's short name, e.g. filesystem."),
        tool: str("The MCP tool's name, for call."),
        args: { type: "object", description: "The tool's arguments, matching its input schema from action=tools." },
        command: str("For add: the command that starts it, e.g. npx, uvx or node."),
        serverArgs: { type: "array", items: { type: "string" }, description: "For add: the command's arguments." },
        env: { type: "object", description: "For add: extra environment variables (API keys the server needs)." },
        cwd: str("For add: the folder to start it in."),
        note: str("For add: what this server is for."),
        enabled: { type: "boolean" },
      },
      required: ["action"],
    },
  },
  {
    name: "cli",
    kind: "hub",
    route: "hub/cli",
    needs: "cli",
    description:
      "The command-line tools installed on the owner's PC, and installing one that is missing. Actions: list (name, path, version, installed) and install (npm, winget, pip or uv). Check `list` before telling the owner a tool is missing, and before running a command that assumes one exists. Installing software is gated; for running a tool that IS installed, use shell_run.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "install"] },
        name: str("The tool's command name, e.g. gh, vercel, supabase, ffmpeg."),
        manager: { type: "string", enum: ["npm", "winget", "pip", "uv"] },
        pkg: str("The package id, when it differs from the name (e.g. GitHub.cli)."),
      },
      required: ["action"],
    },
  },
];

const BY_NAME = new Map(AGENT_TOOLS.map((t) => [t.name, t]));

export function toolByName(name: string): AgentTool | undefined {
  return BY_NAME.get(name);
}

/** The bridge route a tool name maps to, or "" when it is not one of ours. */
export function routeFor(name: string): string {
  return BY_NAME.get(name)?.route ?? "";
}

/**
 * The tools to offer, given what the bridge can actually do right now.
 *
 * A tool the agent cannot run must never appear: offered browser control with
 * no Chromium installed, the model spends the whole turn trying to open a page
 * and then explains its failure, instead of saying at the start that browser
 * control is off.
 */
export function toolsFor(caps: Partial<Record<NonNullable<AgentTool["needs"]>, boolean>>): AgentTool[] {
  // A tool with no `needs` is a hub tool and is always offered — that is what
  // keeps memory, the Record, folders, lists and the calendar alive when the
  // local agent is stopped, which is most of the time.
  return AGENT_TOOLS.filter((t) => !t.needs || caps[t.needs] === true);
}

/** Whether this call runs against the owner's own stores rather than the PC. */
export function isHubTool(name: string): boolean {
  return BY_NAME.get(name)?.kind === "hub";
}

/** OpenAI-shaped function definitions for the model. */
export function toApiTools(tools: AgentTool[]): unknown[] {
  return tools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

/**
 * An assistant turn, safe to send back to the provider.
 *
 * Echoing the provider's own message verbatim is what makes a client-driven
 * tool loop work at all (a rebuilt one loses the fields a Responses-API
 * provider matches its tool result against). But verbatim includes the keys it
 * set to null — `reasoning` is the one seen in the wild — and sending those
 * back is rejected with "Invalid input: expected string, received null" at
 * `messages.N.reasoning`, which kills the run several steps in, after real work
 * has already happened.
 *
 * So: keep every key the provider sent, drop the ones it left null. That is
 * narrower than rebuilding the message and it fixes the only thing wrong with
 * echoing it.
 */
export function sanitizeAssistant<T extends Record<string, unknown>>(message: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(message)) {
    if (v === null) continue;
    out[k] = v;
  }
  return out as Partial<T>;
}

/**
 * What the owner is told when the model call fails.
 *
 * The provider's own payload is not an error message. Concatenating it into a
 * sentence hands over a schema path like `messages.2.reasoning` — which names
 * neither the problem nor the recovery, and is the exact failure "degrade,
 * never fail" exists to forbid. The detail belongs in the server log, where it
 * is useful; the block gets one line in the product's voice.
 */
/**
 * What this failure means FOR THIS RUN, on top of why it happened.
 *
 * The cause now comes from the router's own diagnosis (describeFailure in
 * src/lib/ai/provider.ts), which knows which models were tried and what each one
 * said — this used to duplicate that badly, from a status code alone, and could
 * only ever describe the last attempt.
 *
 * What is left here is the part only this surface knows: a run is a ledger of
 * steps that already happened, and the owner reading an error under three
 * completed shell steps needs to be told those steps still stand.
 */
export function runNote(status: number): string {
  if (status === 408 || status === 504) return "Running it again usually works.";
  if (status === 400 || status === 422) {
    // A 400 is ours, not theirs. Say so rather than implying the owner did
    // something wrong, and say what survived.
    return "That is a fault in how the next step was built, not something you did. The steps above already ran; the details are in the server log.";
  }
  // Scoped to the round that failed, not to the run. This sentence can land
  // under a ledger showing three completed shell steps, and an unscoped
  // "nothing was touched" would contradict what is on screen.
  return "This run stopped here. The steps above already ran; nothing new was touched.";
}
