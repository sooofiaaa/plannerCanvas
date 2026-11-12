export interface MathPart { kind: "text" | "inline" | "block"; value: string }

/** Same notation as typing math in a note. Single dollars are left alone, so "$5 and $10" stays text. */
const MATH = /\$\$\$([^$]+)\$\$\$|\$\$([^$]+)\$\$/g;

export function splitMath(text: string): MathPart[] {
  const parts: MathPart[] = [];
  let last = 0;
  for (const m of text.matchAll(MATH)) {
    if (m.index > last) parts.push({ kind: "text", value: text.slice(last, m.index) });
    parts.push(m[1] !== undefined ? { kind: "block", value: m[1] } : { kind: "inline", value: m[2] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", value: text.slice(last) });
  return parts;
}

export const hasMath = (text: string) => splitMath(text).some((p) => p.kind !== "text");
