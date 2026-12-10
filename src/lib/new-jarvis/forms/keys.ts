// ---------------------------------------------------------------------------
// One sensitivity check, for every shape a key takes here.
//
// `isSensitive` in the Record's own types takes a FIELD key and an optional
// group id — `isSensitive("ssn")`, `isSensitive("ssn", "household_members")`.
// The matcher and the filler speak the dotted shapes instead, because that is
// what identifies a fact across a form: `jobs.employer`, `jobs.2.employer`.
//
// Handing a dotted key to `isSensitive` is not a type error and does not look
// wrong, and the answer it gives is TRUE — because an unrecognised key is
// treated as sensitive, which is the right default and exactly what makes the
// mistake invisible. The effect was that every work-history, education,
// reference and household field in the catalogue was quietly classed as a
// secret: "Employer" came back as "this is on file but Jarvis never types it",
// on a job application, which is the one form the group fields exist for.
//
// So the parse happens once, here, and nothing in this folder calls
// `isSensitive` directly.
// ---------------------------------------------------------------------------

import { isSensitive, parseKey } from "@/lib/jarvis/record/types";

/** True when this key's value must never be put in a prompt or on a page. */
export function keyIsSensitive(key: string): boolean {
  const parsed = parseKey(key);
  // Unknown keys stay sensitive, the same way the catalogue treats them.
  if (!parsed) return true;
  return parsed.groupId ? isSensitive(parsed.field, parsed.groupId) : isSensitive(parsed.field);
}

/** True when the key names a real field in the catalogue, in any of its shapes. */
export function keyIsReal(key: string): boolean {
  return parseKey(key) !== null;
}
