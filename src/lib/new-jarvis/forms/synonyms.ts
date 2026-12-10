// ---------------------------------------------------------------------------
// The deterministic half of matching: no model, no guessing, no cost.
//
// Most of a form does not need a model to understand. A box with
// `autocomplete="family-name"` is telling us, in a standard the browser
// vendors wrote, that it wants a surname. A box labelled "ZIP" wants a ZIP.
// Reaching for a model there would be slower, dearer and LESS reliable than
// reading what the page already said.
//
// Two tables, and they are deliberately different kinds of thing:
//
//   AUTOCOMPLETE_KEY  the HTML autofill tokens, mapped to Record keys. Closed
//                     set, from the spec, so it is written out in full.
//   ALIAS             only the words a form uses that the Record's own label
//                     does NOT contain. "Surname" is here because the label is
//                     "Legal last name"; "ZIP" is not, because the label is
//                     already "ZIP". Keeping it to the gap stops this table
//                     turning into a second, drifting copy of the catalogue.
//
// NEVER_FILL is the other half of the spec's gift: the tokens that identify a
// password, a card or a one-time code. Those boxes are not matched, not
// offered to the model and not filled, whatever their label says.
// ---------------------------------------------------------------------------

/** Autofill tokens whose box we never touch, whatever else we know. */
export const NEVER_FILL = new Set([
  "current-password",
  "new-password",
  "one-time-code",
  "cc-number",
  "cc-exp",
  "cc-exp-month",
  "cc-exp-year",
  "cc-csc",
  "cc-type",
  "cc-name",
  "cc-given-name",
  "cc-additional-name",
  "cc-family-name",
]);

/**
 * HTML autofill token → Life Record key.
 *
 * Tokens absent from here are absent on purpose: `sex`, `country` and
 * `cc-*` have no Record field, and inventing one to satisfy a form is the
 * behaviour this whole feature exists to prevent.
 */
export const AUTOCOMPLETE_KEY: Record<string, string> = {
  "given-name": "legal_first",
  "additional-name": "legal_middle",
  "family-name": "legal_last",
  nickname: "preferred_name",
  email: "email",
  username: "email",
  tel: "phone_mobile",
  "tel-national": "phone_mobile",
  "tel-local": "phone_mobile",
  "street-address": "address_line1",
  "address-line1": "address_line1",
  "address-line2": "address_line2",
  "address-level2": "city",
  "address-level1": "state",
  "postal-code": "postal_code",
  bday: "dob",
  "bday-day": "dob",
  "bday-month": "dob",
  "bday-year": "dob",
  organization: "jobs.employer",
  "organization-title": "jobs.title",
};

/**
 * `autocomplete="name"` wants the whole name in one box.
 *
 * Kept apart from the one-to-one table because filling it needs two Record
 * fields joined, which `resolve.ts` handles as its own case. A composite is
 * still not an invention: every part of it has its own origin.
 */
export const COMPOSITE_AUTOCOMPLETE: Record<string, string[]> = {
  name: ["legal_first", "legal_last"],
};

/**
 * Words a form uses for a field whose Record label does not contain them.
 *
 * Lower-case, already normalised. One entry per phrase, because a phrase is
 * what a label is; token soup matches "name" against "School name".
 */
export const ALIAS: Record<string, string> = {
  // Identity
  surname: "legal_last",
  "last name": "legal_last",
  "family name": "legal_last",
  "first name": "legal_first",
  forename: "legal_first",
  "given name": "legal_first",
  "middle initial": "legal_middle",
  mi: "legal_middle",
  "maiden name": "other_names",
  "former name": "other_names",
  "also known as": "other_names",
  aka: "other_names",
  dob: "dob",
  birthdate: "dob",
  birthday: "dob",
  "date of birth": "dob",
  ssn: "ssn",
  "social security": "ssn",
  "social security number": "ssn",
  sin: "ssn",
  // Contact
  "cell phone": "phone_mobile",
  cell: "phone_mobile",
  mobile: "phone_mobile",
  "primary phone": "phone_mobile",
  "daytime phone": "phone_mobile",
  "home phone": "phone_alt",
  "secondary phone": "phone_alt",
  "alternate phone": "phone_alt",
  "e-mail": "email",
  "email address": "email",
  address: "address_line1",
  "street address": "address_line1",
  "address 1": "address_line1",
  street: "address_line1",
  "address 2": "address_line2",
  apartment: "address_line2",
  apt: "address_line2",
  unit: "address_line2",
  suite: "address_line2",
  town: "city",
  province: "state",
  region: "state",
  zip: "postal_code",
  "zip code": "postal_code",
  postcode: "postal_code",
  "postal code": "postal_code",
  // Work
  employer: "jobs.employer",
  "employer name": "jobs.employer",
  company: "jobs.employer",
  "company name": "jobs.employer",
  "current employer": "jobs.employer",
  "previous employer": "jobs.employer",
  "most recent employer": "jobs.employer",
  "job title": "jobs.title",
  position: "jobs.title",
  "position held": "jobs.title",
  "start date": "jobs.start",
  "date started": "jobs.start",
  "from date": "jobs.start",
  "end date": "jobs.end",
  "date ended": "jobs.end",
  "to date": "jobs.end",
  supervisor: "jobs.supervisor",
  "supervisor name": "jobs.supervisor",
  manager: "jobs.supervisor",
  "reason for leaving": "jobs.reason_left",
  duties: "jobs.duties",
  responsibilities: "jobs.duties",
  "desired salary": "desired_pay",
  "salary expectation": "desired_pay",
  "expected salary": "desired_pay",
  "pay expectation": "desired_pay",
  "desired position": "desired_title",
  "position applying for": "desired_title",
  "available start date": "available_from",
  "start availability": "available_from",
  "earliest start date": "available_from",
  "authorized to work": "work_authorization",
  "work authorization": "work_authorization",
  "eligible to work": "work_authorization",
  "require sponsorship": "sponsorship_needed",
  "need sponsorship": "sponsorship_needed",
  "driver's license": "drivers_license",
  "drivers license": "drivers_license",
  "driving licence": "drivers_license",
  "license number": "license_number",
  "licence number": "license_number",
  "veteran status": "veteran",
  "convicted of a felony": "felony",
  felony: "felony",
  "criminal conviction": "felony",
  // Education
  school: "education.school",
  "school name": "education.school",
  college: "education.school",
  university: "education.school",
  "institution name": "education.school",
  "highest level of education": "education.level",
  "education level": "education.level",
  degree: "education.level",
  "field of study": "education.field",
  major: "education.field",
  "graduation year": "education.year",
  "year graduated": "education.year",
  // Household & benefits
  "household size": "household_size",
  "number in household": "household_size",
  "people in household": "household_size",
  "filing status": "tax_filing",
  "gross monthly income": "monthly_gross",
  "monthly income": "monthly_gross",
  "gross income": "monthly_gross",
  "household income": "household_monthly_gross",
  rent: "rent_monthly",
  mortgage: "rent_monthly",
  "monthly rent": "rent_monthly",
  "pay frequency": "pay_frequency",
  "how often are you paid": "pay_frequency",
  county: "county",
  "marital status": "marital_status",
  citizenship: "citizenship",
  "citizenship status": "citizenship",
  "immigration status": "citizenship",
  "are you pregnant": "pregnant",
  "medicaid id": "medicaid_id",
  // Health
  "insurance carrier": "insurance_carrier",
  "insurance company": "insurance_carrier",
  "member id": "insurance_member_id",
  "group number": "insurance_group",
  "plan name": "insurance_plan",
  allergies: "allergies",
  "drug allergies": "allergies",
  medications: "medications",
  "current medications": "medications",
  "blood type": "blood_type",
  "primary care physician": "gp_name",
  "primary care provider": "gp_name",
  pcp: "gp_name",
  "emergency contact": "emergency_name",
  "emergency contact name": "emergency_name",
  "emergency contact phone": "emergency_phone",
  "emergency phone": "emergency_phone",
  "in case of emergency": "emergency_name",
  // References
  "reference name": "references.name",
  "reference phone": "references.phone",
  "reference email": "references.email",
};

/**
 * Lower-case, punctuation-free, single-spaced. Both sides of every compare.
 *
 * camelCase is split before anything else, because a form control's `name` is
 * the most honest description of it on the page and it is almost always
 * `applicantLastName` rather than "applicant last name". Without the split
 * that name is one meaningless token and the whole fallback pass is dead.
 */
export function normalise(text: string): string {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[*:••]/g, " ")
    .replace(/\b(required|optional|please|enter|your|the|a|an)\b/g, " ")
    .replace(/[^a-z0-9+#]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The alias table with its keys normalised the same way a label will be.
 *
 * Built once at load. Without this the table is a trap: `normalise` strips
 * "you", so the entry "are you pregnant" could never be hit by a lookup that
 * normalises first, and the miss would be silent.
 */
export const ALIAS_NORMALISED: Map<string, string> = new Map(
  Object.entries(ALIAS).map(([phrase, key]) => [normalise(phrase), key]),
);

/**
 * The longest alias phrase contained in this text, or null.
 *
 * Labels in the wild are rarely bare: "Applicant's Last Name", "Legal Last
 * Name (as shown on ID)", "Employee Email Address". Exact matching misses all
 * three. Longest-first is what makes containment safe — "emergency contact
 * phone" must beat "emergency contact", and it only does so by length.
 */
const ALIAS_BY_LENGTH: [string, string][] = [...ALIAS_NORMALISED.entries()].sort(
  (a, b) => b[0].length - a[0].length,
);

/**
 * A label that is asking about SOMEBODY ELSE.
 *
 * "Spouse's last name" contains "last name", so containment alone would put
 * the owner's surname in it. That is the one class of wrong fill worth extra
 * code to avoid: another person's box filled with your details is worse than a
 * blank, because it looks answered. These boxes go to JEV instead, which gets
 * the section heading and can pick a household member's field or "none".
 */
const OTHER_PERSON = new RegExp('\\b(spouse|partner|husband|wife|child|children|dependent|dependant|co[- ]applicant|mother|father|parent|guardian|sibling|household member|next of kin|beneficiary|employer s|company s|school s)\\b');

export function aboutSomeoneElse(text: string): boolean {
  return OTHER_PERSON.test(normalise(text));
}

export function aliasIn(text: string): string | null {
  const norm = normalise(text);
  if (!norm) return null;
  const exact = ALIAS_NORMALISED.get(norm);
  if (exact) return exact;
  for (const [phrase, key] of ALIAS_BY_LENGTH) {
    // Word-boundary containment: "zip" must not fire inside "zipline".
    if (norm === phrase || norm.includes(` ${phrase} `) || norm.startsWith(`${phrase} `) || norm.endsWith(` ${phrase}`)) {
      return key;
    }
  }
  return null;
}

/** Words that carry no meaning on their own when scoring an overlap. */
const STOP = new Set(["name", "number", "date", "type", "address", "of", "and", "or", "in", "to", "for", "is", "are", "you"]);

/** Content words of a label, for the overlap score. */
export function tokens(text: string): string[] {
  return normalise(text)
    .split(" ")
    .filter((w) => w.length > 1 && !STOP.has(w));
}
