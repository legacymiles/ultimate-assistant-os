"use client";

/**
 * Digits that roll to the next number, after @number-flow/react: one column of
 * 0 to 9 per digit, matched from the right so 99 to 100 grows on the left. The
 * columns are drawn in CSS, so only the real number is ever read out or copied.
 */
export function Rolling({ value, after = "" }: { value: number; after?: string }) {
  const digits = [...String(Math.max(0, Math.round(value)))];
  return (
    <span className="roll">
      <span className="said">{digits.join("")}{after}</span>
      {digits.map((d, i) => <i key={digits.length - i} aria-hidden="true" style={{ "--d": Number(d) } as React.CSSProperties} />)}
      {after && <em aria-hidden="true">{after}</em>}
    </span>
  );
}
