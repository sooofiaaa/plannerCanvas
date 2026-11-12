import type { FinalGrade } from "./types";

/** KTH's translation of letter grades to figures for the weighted average. */
export const GRADE_POINTS: Record<Exclude<FinalGrade, "P">, number> = { A: 5, B: 4.5, C: 4, D: 3.5, E: 3, F: 0 };

export const GRADE_LABELS: Record<FinalGrade, string> = {
  A: "A (5)", B: "B (4.5)", C: "C (4)", D: "D (3.5)", E: "E (3)", F: "F or not completed (0)", P: "P, pass/fail (not counted)",
};

/** Reads "7.5 hp", "7,5 hp", "6 credits" or "7.5" as a number. Undefined when there's no positive number. */
export function parseCredits(text?: string): number | undefined {
  const m = text?.match(/\d+(?:[.,]\d+)?/);
  if (!m) return undefined;
  const n = Number(m[0].replace(",", "."));
  return n > 0 ? n : undefined;
}

export interface GpaEntry { credits?: string; finalGrade?: FinalGrade }

export interface GpaResult {
  /** Null until at least one graded course with credits is counted. */
  gpa: number | null;
  credits: number;
  counted: number;
  /** Graded A–F, but left out because the credits are unknown. */
  missingCredits: number;
}

/** Total(grade × credits) / Total(credits), over courses graded A–F. P and ungraded courses are left out. */
export function weightedGpa(entries: GpaEntry[]): GpaResult {
  let sum = 0, credits = 0, counted = 0, missingCredits = 0;
  for (const e of entries) {
    if (!e.finalGrade || e.finalGrade === "P") continue;
    const hp = parseCredits(e.credits);
    if (hp === undefined) { missingCredits++; continue; }
    sum += GRADE_POINTS[e.finalGrade] * hp;
    credits += hp;
    counted++;
  }
  return { gpa: credits > 0 ? sum / credits : null, credits, counted, missingCredits };
}
