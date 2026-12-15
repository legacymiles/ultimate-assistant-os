// ---------------------------------------------------------------------------
// A small MQL highlighter.
//
// Written rather than installed, for one reason: the vault is mostly MQL4, and
// no off-the-shelf highlighter knows MQL — it would colour `OP_BUYSTOP` and
// `MODE_FREEZELEVEL` as bare identifiers, which is exactly the vocabulary that
// makes this code readable at a glance. A 60-line tokenizer that knows the
// dialect beats 40KB that does not.
//
// Everything not matched is escaped before it is emitted, and matched text is
// escaped too, so no code in the vault can inject markup into the page.
// ---------------------------------------------------------------------------

import type { Lang } from "@/lib/ea-world/types";

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ESC[c]);

/** Group index → class name. Order here is the order of precedence below. */
const CLASSES = ["c-com", "c-str", "c-pre", "c-key", "c-const", "c-num", "c-fn"];

const MQL_KEYWORDS =
  "input|extern|static|const|void|int|double|bool|string|datetime|color|long|ulong|uint|char"
  + "|uchar|short|float|struct|enum|class|private|public|return|if|else|for|while|do|switch|case"
  + "|default|break|continue|true|false|new|delete|sizeof|this|NULL";

const PY_KEYWORDS =
  "def|class|return|if|elif|else|for|while|in|not|and|or|is|None|True|False|import|from|as|with"
  + "|try|except|finally|raise|lambda|yield|pass|break|continue|global|nonlocal|assert|del|async|await";

function pattern(lang: Lang): RegExp {
  const keywords = lang === "python" ? PY_KEYWORDS : MQL_KEYWORDS;
  const comment =
    lang === "python" ? "(#[^\\n]*)" : "(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)";
  const preproc = lang === "python" ? "(@\\w+)" : "(#(?:property|include|import|define)\\b[^\\n]*)";
  return new RegExp(
    [
      comment,
      // Single and double quoted, with escapes, not crossing a line.
      "(\"(?:[^\"\\\\\\n]|\\\\.)*\"|'(?:[^'\\\\\\n]|\\\\.)*')",
      preproc,
      `\\b(${keywords})\\b`,
      // The MQL vocabulary worth colouring: the enum families and clrX colours.
      "\\b((?:OP|MODE|SELECT|INIT|ERR|PERIOD|PRICE|TIME|OBJ|SYMBOL|ACCOUNT|ORDER|DEAL|POSITION)_[A-Z0-9_]+|clr[A-Za-z]+)\\b",
      "\\b(\\d+\\.?\\d*)\\b",
      // Anything called like a function — built-in or the EA's own. Both are
      // more useful coloured than not.
      "\\b([A-Za-z_]\\w*)(?=\\s*\\()",
    ].join("|"),
    "g",
  );
}

/**
 * Code as HTML, with `<span class="c-…">` around each token.
 *
 * Returns escaped HTML intended for dangerouslySetInnerHTML. That is safe here
 * because every byte of input passes through `esc` — both the matched tokens
 * and the gaps between them — so the only `<` in the output is one this
 * function wrote.
 */
export function highlight(code: string, lang: Lang): string {
  if (lang === "text") return esc(code);

  const re = pattern(lang);
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(code)) !== null) {
    out += esc(code.slice(last, m.index));
    // Groups are 1-indexed and mutually exclusive: exactly one matched.
    const hit = CLASSES.findIndex((_, i) => m![i + 1] !== undefined);
    out += hit === -1 ? esc(m[0]) : `<span class="${CLASSES[hit]}">${esc(m[0])}</span>`;
    last = m.index + m[0].length;
    // A zero-length match would spin forever; the patterns cannot produce one,
    // but the guard costs nothing and a hang here would be impossible to read.
    if (m[0].length === 0) re.lastIndex++;
  }
  out += esc(code.slice(last));
  return out;
}

/** The label shown on a code block's corner. */
export const LANG_LABEL: Record<Lang, string> = {
  mql4: "MQL4",
  mql5: "MQL5",
  python: "Python",
  text: "Text",
};
