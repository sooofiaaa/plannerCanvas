import { normalize } from "../../shared/merge";
import { addDays, localDay } from "../../shared/srs";

export { addDays, localDay };

export const today = () => localDay(new Date());

const isDateOnly = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** A date-only deadline counts as the end of that day. */
export function dueInstant(due: string): Date {
  if (isDateOnly(due)) {
    const d = parseDay(due);
    d.setHours(23, 59, 59);
    return d;
  }
  return new Date(due);
}

export const dayOf = (due: string) => localDay(dueInstant(due));

export function daysBetween(from: string, to: string): number {
  const utc = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(to) - utc(from)) / 864e5);
}

export const daysUntil = (due: string) => daysBetween(today(), dayOf(due));

export function relDue(due: string): string {
  const n = daysUntil(due);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n < 0 ? `${-n} days ago` : `in ${n} days`;
}

export function fmtDay(day: string): string {
  return parseDay(day).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export function fmtDue(due: string): string {
  const d = dueInstant(due);
  const date = fmtDay(localDay(d));
  if (isDateOnly(due)) return date;
  return `${date}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

export function mondayOf(day: string): string {
  const dow = (parseDay(day).getDay() + 6) % 7;
  return addDays(day, -dow);
}

export const weekdayShort = (day: string) => parseDay(day).toLocaleDateString("en-GB", { weekday: "short" });
export const dayNumber = (day: string) => parseDay(day).getDate();
export const monthLabel = (day: string) => parseDay(day).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

export function monthGrid(anchor: string): string[] {
  const first = `${anchor.slice(0, 7)}-01`;
  const start = mondayOf(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function shiftMonth(anchor: string, delta: number): string {
  const d = parseDay(`${anchor.slice(0, 7)}-01`);
  d.setMonth(d.getMonth() + delta);
  return localDay(d);
}

/** An exam is often both a session and a deadline. On a given day, show it once. */
export function sessionsOnDay<L extends { title: string; date?: string; courseId: string }>(
  lectures: L[], tasks: { title: string; due?: string; courseId: string }[], day: string,
): L[] {
  const taskKeys = new Set(
    tasks.filter((t) => t.due && dayOf(t.due) === day).map((t) => `${t.courseId}:${normalize(t.title)}`),
  );
  return lectures.filter((l) => l.date === day && !taskKeys.has(`${l.courseId}:${normalize(l.title)}`));
}

export type Bucket ="Overdue" | "Today" | "Tomorrow" | "Next 7 days" | "Later" | "No date";
export const BUCKETS: Bucket[] = ["Overdue", "Today", "Tomorrow", "Next 7 days", "Later", "No date"];

export function bucketOf(due?: string): Bucket {
  if (!due) return "No date";
  const n = daysUntil(due);
  if (n < 0 || (n === 0 && dueInstant(due) < new Date())) return "Overdue";
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  return n <= 7 ? "Next 7 days" : "Later";
}
