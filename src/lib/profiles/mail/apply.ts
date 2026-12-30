// ---------------------------------------------------------------------------
// Changing the mail desk, and knowing how to take it back.
//
// Same contract as the rest of Profiles (see ../changes.ts): pure, returns the
// exact inverse, and skips — with a reason — anything naming a box that is not
// there, rather than inventing one. The chat proposes; the owner taps Save.
//
// One rule is enforced here rather than left to a prompt: an address that
// reaches an inbox already on the desk is never added a second time (gmail dots
// and +tags included). It updates the box that is already there, because two
// cards for one inbox is the mess this app exists to end.
// ---------------------------------------------------------------------------

import { cleanAddress, dedupeKey, draftMail, findMail, isAddress, resolveMail, TODAY } from "./mail";
import { DRIVE_CATEGORIES, DRIVE_STATES, PURPOSE_BY_ID, type Login, type MailChange, type Mailbox, type PurposeId, type StorageDrive } from "./types";

export interface MailApplied {
  mail: Mailbox[];
  undo: MailChange[];
  done: string[];
  skipped: string[];
  /** The box the set touched, for "Open it". */
  focus?: string;
  /** New ids by their `ref`, so a later change in the same set can name them. */
  created: Record<string, string>;
}

const LISTS = {
  takes: "what goes here",
  avoid: "what never goes here",
  unsubscribe: "unsubscribe list",
  allow: "always-allow list",
  filters: "filters",
} as const;

function listOf(box: Mailbox, list: keyof typeof LISTS): string[] {
  if (list === "takes") return box.takes;
  if (list === "avoid") return box.avoid;
  if (list === "unsubscribe") return box.spam.unsubscribe;
  if (list === "allow") return box.spam.allow;
  return box.spam.filters;
}

function setList(box: Mailbox, list: keyof typeof LISTS, next: string[]): void {
  if (list === "takes") box.takes = next;
  else if (list === "avoid") box.avoid = next;
  else if (list === "unsubscribe") box.spam.unsubscribe = next;
  else if (list === "allow") box.spam.allow = next;
  else box.spam.filters = next;
}

/** One change, applied to a copy. `boxes` is mutated; it is already a clone. */
export function applyMailChange(
  boxes: Mailbox[],
  c: MailChange,
  created: Record<string, string>,
  newId: (prefix: string) => string,
  today = TODAY(),
): MailApplied {
  const out: MailApplied = { mail: boxes, undo: [], done: [], skipped: [], created: {} };
  const pick = (ref: string | undefined) => {
    const id = ref ? created[ref] ?? ref : "";
    return id ? resolveMail(boxes, id) : undefined;
  };

  switch (c.op) {
    case "add_mail": {
      const address = cleanAddress(c.address);
      if (!isAddress(address)) {
        out.skipped.push(`"${c.address}" is not an email address, so it was not added.`);
        break;
      }
      const twin = findMail(boxes, address);
      if (twin) {
        // Same inbox, different coat. Fill in what the box is missing instead
        // of making a second card for it.
        const before: MailChange = { op: "set_mail", mail: twin.id, label: twin.label, purpose: twin.purpose, ownerId: twin.ownerId, ownerName: twin.ownerName, note: twin.note };
        let touched = false;
        if (c.label && twin.label !== c.label) {
          twin.label = c.label;
          touched = true;
        }
        if (c.purpose && twin.purpose === "unsorted" && c.purpose !== "unsorted") {
          twin.purpose = c.purpose;
          if (!twin.takes.length) twin.takes = [...PURPOSE_BY_ID[c.purpose].takes];
          if (!twin.avoid.length) twin.avoid = [...PURPOSE_BY_ID[c.purpose].avoid];
          touched = true;
        }
        if (c.ownerId && !twin.ownerId) {
          twin.ownerId = c.ownerId;
          touched = true;
        }
        if (c.ownerName && !twin.ownerName && !twin.ownerId) {
          twin.ownerName = c.ownerName;
          touched = true;
        }
        if (touched) out.undo.push(before);
        out.done.push(`${address} was already on the desk as "${twin.label}"${touched ? " — filled in what was missing" : ""}.`);
        out.focus = twin.id;
        if (c.ref) out.created[c.ref] = twin.id;
        break;
      }
      const id = newId("mail");
      const box: Mailbox = { id, ...draftMail(address, c.label ?? "", today) };
      if (c.purpose) {
        box.purpose = c.purpose;
        box.takes = c.takes?.length ? [...c.takes] : [...PURPOSE_BY_ID[c.purpose].takes];
        box.avoid = c.avoid?.length ? [...c.avoid] : [...PURPOSE_BY_ID[c.purpose].avoid];
      }
      if (c.takes?.length) box.takes = [...c.takes];
      if (c.avoid?.length) box.avoid = [...c.avoid];
      if (c.ownerId) box.ownerId = c.ownerId;
      if (c.ownerName) box.ownerName = c.ownerName;
      if (c.role) box.role = c.role;
      if (c.note) box.note = c.note;
      if (c.spamLoad) box.spam.load = c.spamLoad;
      if (box.role === "retired") box.status = "retired";
      boxes.push(box);
      out.undo.push({ op: "remove_mail", mail: id });
      out.done.push(`Added ${address} as "${box.label}" — ${PURPOSE_BY_ID[box.purpose].title.toLowerCase()}.`);
      out.focus = id;
      if (c.ref) out.created[c.ref] = id;
      break;
    }

    case "set_mail": {
      const box = pick(c.mail);
      if (!box) {
        out.skipped.push(`Couldn't find the email "${c.mail}".`);
        break;
      }
      const before: MailChange = {
        op: "set_mail",
        mail: box.id,
        label: box.label,
        purpose: box.purpose,
        ownerId: box.ownerId,
        ownerName: box.ownerName,
        role: box.role,
        note: box.note,
        address: box.address,
        status: box.status,
        spamLoad: box.spam.load,
        checkedAt: box.checkedAt,
        forwardsTo: box.forwardsTo,
      };
      const said: string[] = [];
      if (c.address !== undefined && isAddress(c.address) && dedupeKey(c.address) !== dedupeKey(box.address)) {
        if (findMail(boxes, c.address)) {
          out.skipped.push(`${cleanAddress(c.address)} is already on the desk.`);
        } else {
          box.address = cleanAddress(c.address);
          said.push(`address is now ${box.address}`);
        }
      }
      if (c.label !== undefined && c.label !== box.label) {
        box.label = c.label;
        said.push(`called "${c.label}"`);
      }
      if (c.purpose !== undefined && c.purpose !== box.purpose) {
        const was = box.purpose;
        box.purpose = c.purpose;
        // Filing an address for the first time should hand it the rules of its
        // new job; re-filing one the owner has already written rules for must
        // not throw them away.
        if (was === "unsorted" && !box.takes.length) box.takes = [...PURPOSE_BY_ID[c.purpose].takes];
        if (was === "unsorted" && !box.avoid.length) box.avoid = [...PURPOSE_BY_ID[c.purpose].avoid];
        said.push(`filed as ${PURPOSE_BY_ID[c.purpose].title.toLowerCase()}`);
      }
      if (c.ownerId !== undefined) {
        box.ownerId = c.ownerId || undefined;
        if (c.ownerId) box.ownerName = undefined;
        said.push("owner set");
      }
      if (c.ownerName !== undefined) {
        box.ownerName = c.ownerName || undefined;
        said.push(c.ownerName ? `belongs to ${c.ownerName}` : "owner cleared");
      }
      if (c.role !== undefined && c.role !== box.role) {
        box.role = c.role;
        if (c.role === "retired") box.status = "retired";
        else if (box.status === "retired") box.status = "active";
        said.push(c.role === "retired" ? "retired" : `the ${c.role}`);
      }
      if (c.status !== undefined && c.status !== box.status) {
        box.status = c.status;
        said.push(c.status === "compromised" ? "marked compromised" : c.status);
      }
      if (c.note !== undefined) {
        box.note = c.note || undefined;
        said.push("note updated");
      }
      if (c.spamLoad !== undefined && c.spamLoad !== box.spam.load) {
        box.spam.load = c.spamLoad;
        said.push(`junk level ${c.spamLoad}`);
      }
      if (c.checkedAt !== undefined) {
        box.checkedAt = c.checkedAt || undefined;
        said.push("marked checked");
      }
      if (c.forwardsTo !== undefined) {
        const to = c.forwardsTo ? pick(c.forwardsTo) : undefined;
        if (c.forwardsTo && !to) out.skipped.push(`Couldn't find the email "${c.forwardsTo}" to forward into.`);
        else if (to && to.id === box.id) out.skipped.push("An address cannot forward into itself.");
        else {
          box.forwardsTo = to?.id;
          said.push(to ? `forwards into ${to.label}` : "forwarding cleared");
        }
      }
      if (!said.length) {
        out.skipped.push(`Nothing to change on "${box.label}".`);
        break;
      }
      out.undo.push(before);
      out.done.push(`${box.label}: ${said.join(", ")}.`);
      out.focus = box.id;
      break;
    }

    case "mail_rule": {
      const box = pick(c.mail);
      if (!box) {
        out.skipped.push(`Couldn't find the email "${c.mail}".`);
        break;
      }
      const cur = listOf(box, c.list);
      const add = (c.add ?? []).map((s) => String(s).trim()).filter(Boolean).filter((s) => !cur.some((x) => x.toLowerCase() === s.toLowerCase()));
      const remove = (c.remove ?? []).map((s) => String(s).trim().toLowerCase()).filter(Boolean);
      const kept = cur.filter((x) => !remove.includes(x.toLowerCase()));
      const removed = cur.filter((x) => remove.includes(x.toLowerCase()));
      if (!add.length && !removed.length) {
        out.skipped.push(`Nothing to change in ${box.label}'s ${LISTS[c.list]}.`);
        break;
      }
      setList(box, c.list, [...kept, ...add]);
      out.undo.push({ op: "mail_rule", mail: box.id, list: c.list, add: removed, remove: add });
      const bits = [add.length ? `added ${add.length}` : "", removed.length ? `removed ${removed.length}` : ""].filter(Boolean).join(", ");
      out.done.push(`${box.label}'s ${LISTS[c.list]}: ${bits}.`);
      out.focus = box.id;
      break;
    }

    case "mail_login": {
      const box = pick(c.mail);
      if (!box) {
        out.skipped.push(`Couldn't find the email "${c.mail}".`);
        break;
      }
      // Deduped against what is already there AND within this batch: a model
      // that lists "Chase" twice must not put Chase on the box twice.
      const have = new Set(box.logins.map((l) => l.service.toLowerCase()));
      const add: Login[] = [];
      for (const raw of c.add ?? []) {
        const service = String(raw.service ?? "").trim();
        if (!service || have.has(service.toLowerCase())) continue;
        have.add(service.toLowerCase());
        add.push({ id: newId("login"), service, critical: raw.critical === true || undefined, note: raw.note ? String(raw.note).slice(0, 160) : undefined });
      }
      const wanted = (c.remove ?? []).map((s) => String(s).trim().toLowerCase()).filter(Boolean);
      const removed = box.logins.filter((l) => wanted.includes(l.service.toLowerCase()) || wanted.includes(l.id));
      if (!add.length && !removed.length) {
        out.skipped.push(`Nothing to change in ${box.label}'s logins.`);
        break;
      }
      box.logins = [...box.logins.filter((l) => !removed.includes(l)), ...add];
      out.undo.push({
        op: "mail_login",
        mail: box.id,
        add: removed.map((l) => ({ service: l.service, critical: l.critical, note: l.note })),
        remove: add.map((l) => l.service),
      });
      const bits = [add.length ? `${add.map((l) => l.service).join(", ")} added` : "", removed.length ? `${removed.map((l) => l.service).join(", ")} removed` : ""].filter(Boolean).join("; ");
      out.done.push(`${box.label}'s logins: ${bits}.`);
      out.focus = box.id;
      break;
    }

    case "remove_mail": {
      const box = pick(c.mail);
      if (!box) {
        out.skipped.push(`Couldn't find the email "${c.mail}".`);
        break;
      }
      const index = boxes.indexOf(box);
      boxes.splice(index, 1);
      // Anything pointing at it has to stop pointing at it, or the desk keeps a
      // forward into an address that is gone.
      for (const b of boxes) {
        if (b.forwardsTo === box.id) b.forwardsTo = undefined;
        if (b.recovers?.includes(box.id)) b.recovers = b.recovers.filter((x) => x !== box.id);
      }
      out.undo.push({ op: "restore_mail", index, mail: structuredCloneSafe(box) });
      out.done.push(`Removed ${box.address} ("${box.label}") from the desk.`);
      break;
    }

    case "set_drive": {
      const box = pick(c.mail);
      if (!box) {
        out.skipped.push(`Couldn't find the email "${c.mail}".`);
        break;
      }
      const before = box.drive ? structuredCloneSafe(box.drive) : null;
      if (c.clear) {
        if (!before) {
          out.skipped.push(`${box.label} has no drive card to take off.`);
          break;
        }
        box.drive = undefined;
        out.undo.push({ op: "restore_drive", mail: box.id, drive: before });
        out.done.push(`Took the drive card off ${box.label}.`);
        out.focus = box.id;
        break;
      }
      const patch = c.drive ?? {};
      const next: StorageDrive = {
        name: before?.name ?? box.label,
        category: before?.category ?? "mixed",
        state: before?.state ?? "filling",
        holds: before?.holds ?? [],
        ...before,
        ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      } as StorageDrive;
      if (patch.holds) {
        const seen = new Set<string>();
        next.holds = [...(before?.holds ?? []), ...patch.holds].filter((h) => {
          const k = h.trim().toLowerCase();
          if (!k || seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      }
      if (before && JSON.stringify(before) === JSON.stringify(next)) {
        out.skipped.push(`${box.label}'s drive card already says that.`);
        break;
      }
      // Only one drive takes new backups at a time — the rule that keeps a
      // file in ONE drive starts with there being one place for it to go.
      const demoted: { box: Mailbox; was: StorageDrive }[] = [];
      if (next.state === "filling") {
        for (const b of boxes) {
          if (b !== box && b.drive?.state === "filling") {
            demoted.push({ box: b, was: structuredCloneSafe(b.drive) });
            b.drive = { ...b.drive, state: "full" };
          }
        }
      }
      box.drive = next;
      // A box with a drive card is a storage box unless the owner said otherwise.
      if (!before && box.purpose === "unsorted") box.purpose = "storage";
      out.undo.push({ op: "restore_drive", mail: box.id, drive: before });
      for (const d of demoted) out.undo.push({ op: "restore_drive", mail: d.box.id, drive: d.was });
      const what = before ? "Updated" : "Added";
      out.done.push(
        `${what} the drive card on ${box.label}: "${next.name}" — ${titleOf(DRIVE_CATEGORIES, next.category)}, ${titleOf(DRIVE_STATES, next.state).toLowerCase()}.`,
      );
      for (const d of demoted) out.done.push(`${d.box.label} is now marked full, so new backups only go to ${box.label}.`);
      out.focus = box.id;
      break;
    }

    case "restore_drive": {
      const box = pick(c.mail);
      if (!box) break;
      const now = box.drive ? structuredCloneSafe(box.drive) : null;
      box.drive = c.drive ? structuredCloneSafe(c.drive) : undefined;
      out.undo.push({ op: "restore_drive", mail: box.id, drive: now });
      out.done.push(`Put ${box.label}'s drive card back.`);
      out.focus = box.id;
      break;
    }

    case "restore_mail": {
      const at = Math.max(0, Math.min(c.index, boxes.length));
      boxes.splice(at, 0, structuredCloneSafe(c.mail));
      out.undo.push({ op: "remove_mail", mail: c.mail.id });
      out.done.push(`Put ${c.mail.address} back.`);
      out.focus = c.mail.id;
      break;
    }
  }
  return out;
}

function titleOf<T extends string>(list: { id: T; title: string }[], id: T): string {
  return list.find((x) => x.id === id)?.title ?? id;
}

function structuredCloneSafe<T>(v: T): T {
  return typeof structuredClone === "function" ? structuredClone(v) : (JSON.parse(JSON.stringify(v)) as T);
}

const MAIL_OPS = new Set(["add_mail", "set_mail", "mail_rule", "mail_login", "remove_mail", "set_drive"]);
const CATS = new Set(DRIVE_CATEGORIES.map((c) => c.id));
const DSTATES = new Set(DRIVE_STATES.map((c) => c.id));
const PURPOSE_IDS = new Set(Object.keys(PURPOSE_BY_ID));
const LOADS = new Set(["clean", "some", "heavy", "drowning"]);
const ROLES = new Set(["primary", "alias", "retired"]);
const STATUSES = new Set(["active", "retired", "compromised"]);

export function isMailOp(op: string): boolean {
  return MAIL_OPS.has(op);
}

/**
 * Drop anything malformed a model sent, keep the rest.
 *
 * `restore_mail` is deliberately NOT accepted from a brain: it carries a whole
 * stored box, which is a way to write a record wholesale rather than propose a
 * change to one.
 */
export function sanitizeMailChange(raw: Record<string, unknown>): MailChange | null {
  const str = (x: unknown) => (typeof x === "string" ? x.trim() : typeof x === "number" ? String(x) : "");
  const id = (x: unknown) => str(x).replace(/^[#@~]/, "");
  const list = (x: unknown) =>
    Array.isArray(x)
      ? x
          .map((s) => str(s).slice(0, 200))
          .filter(Boolean)
          .slice(0, 12)
      : undefined;
  const op = str(raw.op);
  switch (op) {
    case "add_mail": {
      const address = str(raw.address);
      if (!address) return null;
      const purpose = str(raw.purpose);
      const role = str(raw.role);
      const load = str(raw.spamLoad);
      return {
        op: "add_mail",
        address,
        ref: str(raw.ref) || undefined,
        label: str(raw.label) || undefined,
        purpose: PURPOSE_IDS.has(purpose) ? (purpose as PurposeId) : undefined,
        ownerId: id(raw.ownerId) || undefined,
        ownerName: str(raw.ownerName) || undefined,
        role: ROLES.has(role) ? (role as Mailbox["role"]) : undefined,
        takes: list(raw.takes),
        avoid: list(raw.avoid),
        note: str(raw.note).slice(0, 300) || undefined,
        spamLoad: LOADS.has(load) ? (load as Mailbox["spam"]["load"]) : undefined,
      } as MailChange;
    }
    case "set_mail": {
      const mail = id(raw.mail) || str(raw.address);
      if (!mail) return null;
      const purpose = str(raw.purpose);
      const role = str(raw.role);
      const status = str(raw.status);
      const load = str(raw.spamLoad);
      const out: Record<string, unknown> = { op: "set_mail", mail };
      if (raw.label !== undefined) out.label = str(raw.label);
      if (PURPOSE_IDS.has(purpose)) out.purpose = purpose;
      if (raw.ownerId !== undefined) out.ownerId = id(raw.ownerId);
      if (raw.ownerName !== undefined) out.ownerName = str(raw.ownerName);
      if (ROLES.has(role)) out.role = role;
      if (STATUSES.has(status)) out.status = status;
      if (raw.note !== undefined) out.note = str(raw.note).slice(0, 300);
      if (LOADS.has(load)) out.spamLoad = load;
      if (raw.checkedAt !== undefined) out.checkedAt = /^\d{4}-\d{2}-\d{2}$/.test(str(raw.checkedAt)) ? str(raw.checkedAt) : "";
      if (raw.forwardsTo !== undefined) out.forwardsTo = id(raw.forwardsTo);
      // Only "set_mail" and the box: nothing else was asked for.
      return Object.keys(out).length > 2 ? (out as MailChange) : null;
    }
    case "mail_rule": {
      const mail = id(raw.mail);
      const which = str(raw.list);
      if (!mail || !["takes", "avoid", "unsubscribe", "allow", "filters"].includes(which)) return null;
      const add = list(raw.add);
      const remove = list(raw.remove);
      if (!add?.length && !remove?.length) return null;
      return { op: "mail_rule", mail, list: which as "takes", add, remove };
    }
    case "mail_login": {
      const mail = id(raw.mail);
      if (!mail) return null;
      // A model writes a login either as {"service":"Chase"} or as the bare
      // string "Chase"; both are the service NAME, which is all this op ever
      // carries.
      const add: { service: string; critical?: boolean; note?: string }[] = [];
      for (const l of Array.isArray(raw.add) ? (raw.add as unknown[]).slice(0, 20) : []) {
        const o = (l ?? {}) as Record<string, unknown>;
        const service = str(typeof l === "string" ? l : o.service).slice(0, 120);
        if (!service) continue;
        const one: { service: string; critical?: boolean; note?: string } = { service };
        if (o.critical === true) one.critical = true;
        const note = str(o.note).slice(0, 160);
        if (note) one.note = note;
        add.push(one);
      }
      const remove = list(raw.remove);
      if (!add.length && !remove?.length) return null;
      return { op: "mail_login", mail, add: add.length ? add : undefined, remove };
    }
    case "remove_mail": {
      const mail = id(raw.mail);
      return mail ? { op: "remove_mail", mail } : null;
    }
    case "set_drive": {
      const mail = id(raw.mail);
      if (!mail) return null;
      if (raw.clear === true) return { op: "set_drive", mail, clear: true };
      const d = (raw.drive ?? {}) as Record<string, unknown>;
      const drive: Partial<StorageDrive> = {};
      const name = str(d.name).slice(0, 80);
      if (name) drive.name = name;
      if (CATS.has(str(d.category) as StorageDrive["category"])) drive.category = str(d.category) as StorageDrive["category"];
      if (DSTATES.has(str(d.state) as StorageDrive["state"])) drive.state = str(d.state) as StorageDrive["state"];
      const num = (v: unknown, max: number) => {
        const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[^\d.]/g, ""));
        return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 100) / 100 : undefined;
      };
      const order = num(d.order, 99);
      if (order) drive.order = Math.round(order);
      const used = num(d.usedGb, 100_000);
      if (used !== undefined) drive.usedGb = used;
      const limit = num(d.limitGb, 100_000);
      if (limit !== undefined) drive.limitGb = limit;
      const when = str(d.lastBackupAt).slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(when)) drive.lastBackupAt = when;
      if (typeof d.site === "boolean") drive.site = d.site;
      const holds = list(d.holds);
      if (holds?.length) drive.holds = holds;
      const note = str(d.note).slice(0, 200);
      if (note) drive.note = note;
      return Object.keys(drive).length ? { op: "set_drive", mail, drive } : null;
    }
    default:
      return null;
  }
}
