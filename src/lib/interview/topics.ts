// ---------------------------------------------------------------------------
// The areas worth knowing about a person, and how to tell when one is covered.
//
// This is the interview's plan. It is deliberately a LIST OF AREAS rather than
// a list of questions: the conversation picks its own words, and a fixed
// script is what made the old wizard feel like a form. What this file owns is
// WHICH areas matter, WHY each one matters (so Jarvis can say so when asked
// "why do you need that?"), and HOW to look at the record and decide the area
// is handled — which is what stops it asking about a van it already knows.
//
// Order matters. `name` is first because nothing else is worth asking before
// Jarvis knows what to call somebody, and `preferences` is last because it is
// the area a person has most to say about once they are warmed up and least
// to say about cold.
//
// `probes` are the shapes to look for in the record. A topic with any matching
// field is "answered": the test is deliberately generous, because asking a
// second time about something already on file is the failure that makes
// somebody close the popup, while missing one costs a question later.
// ---------------------------------------------------------------------------

/** Where answers to this area usually land, as a hint for the interviewer. */
export type TopicHome = "profile" | "person" | "folder";

export interface Topic {
  id: string;
  /** What the owner sees in the progress rail. */
  label: string;
  /** One line: why Jarvis is better at its job for knowing this. */
  why: string;
  /** Where answers usually go. */
  home: TopicHome;
  /**
   * Opening questions. The model rephrases and follows up; these set the
   * subject and the depth, and are the fallback when no model is reachable.
   */
  questions: string[];
  /** Tap-to-answer options, where the question has obvious ones. */
  chips?: string[];
  /**
   * Field labels and folder names that mean this area has something in it.
   * Matched case-insensitively as substrings.
   */
  probes: string[];
  /**
   * True when this area is about somebody or something OTHER than the owner,
   * so one answer can create several profiles ("I have two sons").
   */
  multi?: boolean;
}

const T = (t: Topic) => t;

export const TOPICS: Topic[] = [
  T({
    id: "name",
    label: "Your name",
    why: "So I can address you properly and sign things as you.",
    home: "profile",
    questions: ["Before anything else — what's your name?", "And what should I call you day to day?"],
    probes: ["first name", "last name", "full name", "legal name", "preferred name", "goes by", "nickname"],
  }),
  T({
    id: "work",
    label: "Work",
    why: "So I know what your day is actually made of, and who you work for.",
    home: "profile",
    questions: [
      "What do you do for a living?",
      "Who do you do it for — your own thing, or somebody else's?",
      "What's your title, and roughly how long have you been doing it?",
    ],
    chips: ["I run my own business", "I'm employed", "Both", "Between things right now"],
    probes: ["employer", "job title", "role", "occupation", "work", "salary", "start date", "manager"],
  }),
  T({
    id: "business",
    label: "Businesses",
    why: "So business forms get business details, and never your home address by mistake.",
    home: "person",
    multi: true,
    questions: [
      "Do you run any businesses? What are they called?",
      "What's the legal name and the trading name, if they're different?",
      "Where is it registered, and what's its EIN or company number?",
      "What email and phone does that business use?",
    ],
    probes: ["business", "company", "llc", "ein", "trading name", "legal name", "registered", "dba"],
  }),
  T({
    id: "contact",
    label: "How to reach you",
    why: "Every form asks for these, and I can fill them in if I have them.",
    home: "profile",
    questions: [
      "What's the best email and phone number for you?",
      "Any other email you use for a different part of your life?",
    ],
    probes: ["email", "phone", "mobile", "cell", "telephone", "contact"],
  }),
  T({
    id: "address",
    label: "Where you live",
    why: "So addresses, deliveries and forms are right without you typing them again.",
    home: "profile",
    questions: [
      "What's your address?",
      "Is your mailing address the same, or different?",
      "How long have you been there? Some forms ask.",
    ],
    probes: ["address", "street", "city", "state", "zip", "postcode", "country", "lives at"],
  }),
  T({
    id: "family",
    label: "Family",
    why: "So birthdays, schools and doctors stop living in your head.",
    home: "person",
    multi: true,
    questions: [
      "Who's in your immediate family?",
      "Any children? Names and birthdays if you want them remembered.",
      "Anyone else I should know about — a partner, parents, someone you look after?",
    ],
    probes: ["spouse", "wife", "husband", "partner", "son", "daughter", "child", "mother", "father", "family", "birthday"],
  }),
  T({
    id: "vehicle",
    label: "Vehicles",
    why: "Insurance, registration and repair records all want the same handful of details.",
    home: "profile",
    multi: true,
    questions: [
      "Do you drive? What do you drive?",
      "Year, make and model — and the plate, if you want it on file.",
      "Who insures it, and when does that renew?",
    ],
    chips: ["I don't drive"],
    probes: ["vehicle", "car", "truck", "van", "make", "model", "plate", "vin", "mileage", "insurance"],
  }),
  T({
    id: "website",
    label: "Websites",
    why: "So I know which address is yours when one comes up, and can fill it in.",
    home: "profile",
    multi: true,
    questions: [
      "Any websites of your own? Yours, or your businesses'.",
      "Which email is attached to each one?",
      "Anywhere people find you — socials, a shop, a portfolio?",
    ],
    probes: ["website", "site", "url", "domain", "instagram", "tiktok", "youtube", "facebook", "handle", "@"],
  }),
  T({
    id: "accounts",
    label: "Accounts you hold",
    why: "So renewals and bills stop surprising you. I never store the password.",
    home: "person",
    multi: true,
    questions: [
      "Anything you pay for monthly or yearly that's worth remembering?",
      "Any bank, card or utility you'd want the renewal date on file for?",
      "What's the username on those? I'll leave the passwords to your vault.",
    ],
    probes: ["subscription", "account", "bank", "card", "utility", "renewal", "username", "login", "member"],
  }),
  T({
    id: "dates",
    label: "Dates that matter",
    why: "So I can bring one up before it passes, not after.",
    home: "profile",
    questions: [
      "Your own birthday, for a start?",
      "Any other date you'd be annoyed to miss — an anniversary, a renewal, a deadline?",
    ],
    probes: ["birthday", "born", "date of birth", "dob", "anniversary", "renewal", "expires"],
  }),
  T({
    id: "interests",
    label: "What you're into",
    why: "So suggestions sound like you, and gifts and plans land better.",
    home: "profile",
    questions: [
      "What are you into outside of work?",
      "Anything you're learning or building at the moment?",
    ],
    probes: ["interest", "hobby", "likes", "favourite", "favorite", "into", "music", "sport"],
  }),
  T({
    id: "goals",
    label: "What you're aiming at",
    why: "So I can tell which of your jobs actually matters this quarter.",
    home: "profile",
    questions: [
      "What are you trying to get done over the next few months?",
      "What's the one thing that would make the biggest difference if it were handled?",
    ],
    probes: ["goal", "priority", "aim", "target", "objective", "focus", "plan"],
  }),
  T({
    id: "preferences",
    label: "How you like me to work",
    why: "So I stop getting the same note twice. This is the area that changes how I behave.",
    home: "profile",
    questions: [
      "Anything about how you want me to work? Tone, length, when to ask versus just do it.",
      "Any standing instruction you'd rather not repeat?",
    ],
    chips: ["Short and direct", "Explain your reasoning", "Just do it, don't ask", "Ask before anything outward-facing"],
    probes: ["preference", "prefers", "style", "tone", "standing instruction", "always", "never", "rule"],
  }),
];

export const TOPIC_BY_ID: Record<string, Topic> = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

export const TOPIC_IDS: string[] = TOPICS.map((t) => t.id);

/** A topic id that is not in the table is not a topic. */
export function isTopic(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(TOPIC_BY_ID, id);
}
