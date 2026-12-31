// The site's own small drawings. One stroke, the same weight everywhere.

const GLYPH = {
  play: <path d="M5 3.2v13.6L16.5 10z" fill="currentColor" />,
  pause: <path d="M5 3h3.6v14H5zM11.4 3H15v14h-3.6z" fill="currentColor" />,
  again: <path d="M4 10a6 6 0 1 0 2-4.500M6 2v4h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />,
  plus: <path d="M10 2v16M2 10h16" fill="none" stroke="currentColor" strokeWidth="2.300" strokeLinecap="round" />,
  seek: <path d="M9 15A6 6 0 1 0 9 3a6 6 0 0 0 0 12zm4.500-1.500L18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />,
};
export const Icon = ({ n }: { n: keyof typeof GLYPH }) => <svg aria-hidden="true" viewBox="0 0 20 20">{GLYPH[n]}</svg>;

export const Mark = () => <svg aria-hidden="true" viewBox="0 0 38 24"><path d="M1 12h6c3 0 2.5-9 5-9s2.5 18 5 18 2.500-14 5-14 2 5 5 5h3" fill="none" stroke="#15180e" strokeWidth="3.200" strokeLinecap="round" /><circle cx="34" cy="12" r="3.600" fill="#ff4d36" /></svg>;

export const NAV_PATHS = {
  overview: "M3 11l7-7 7 7v6H3z", numbers: "M7 2L5 18M15 2l-2 16M3 7h15M2 13h15", calls: "M4 3h3l2 4-2 2c1 2 2 3 4 4l2-2 4 2v3c-7 2-15-6-13-13z", messages: "M3 4h14v9H9l-4 4v-4H3z",
  contacts: "M10 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 17c0-7 12-7 12 0", voicemail: "M5.500 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM14.500 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM5.500 13h9", receptionist: "M1 10h3l2-6 3 12 3-9 2 3h5",
  settings: "M3 6h8M15 6h2M3 14h2M9 14h8M13 4v4M7 12v4", billing: "M2 5h16v11H2zM2 9h16", support: "M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM7.500 8a2.500 2.500 0 1 1 3.500 2.300c-1 .4-1 1-1 1.700M10 14.500v.2",
};
export const NavIcon = ({ n }: { n: keyof typeof NAV_PATHS }) => <svg viewBox="0 0 20 20" aria-hidden="true"><path d={NAV_PATHS[n]} fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** The little mark beside a call or text in a list. */
export type Kind = "ai" | "miss" | "voicemail" | "call" | "text";
const MINI: Record<Kind, [string, string]> = {
  miss: ["M2 10h7l3-5 4 10 3-5h13", "#ff4d36"], text: ["M4 3h26v11H14l-5 4v-4H4z", "#6b7352"], voicemail: ["M9 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM25 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM9 15h16", "#6b7352"],
  ai: ["M1 10h4c2 0 2-7 4-7s2 14 4 14 2-11 4-11 2 8 4 8 2-4 4-4h8", "#006a5e"], call: ["M1 10h4c2 0 2-7 4-7s2 14 4 14 2-11 4-11 2 8 4 8 2-4 4-4h8", "#6b7352"],
};
export const Mini = ({ kind }: { kind: Kind }) => <svg className="mini" viewBox="0 0 34 20" aria-hidden="true"><path d={MINI[kind][0]} fill="none" stroke={MINI[kind][1]} strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" /></svg>;
export const kindOf = (c: { status: string; handledBy?: string; voicemail?: boolean }): Kind => (c.voicemail ? "voicemail" : c.handledBy === "ai" ? "ai" : c.status === "missed" ? "miss" : "call");
