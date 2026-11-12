import { normalize } from "./merge";
import type { Course, Lecture, SessionKind, Workspace } from "./types";
import { addDays, localDay } from "./srs";

export interface TimetableEvent {
  uid: string;
  summary: string;
  description: string;
  location?: string;
  date: string; // YYYY-MM-DD, local time
  start?: string; // HH:MM, absent for all-day events
  end?: string;
}

const unescape = (v: string) => v.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
const pad = (n: number) => String(n).padStart(2, "0");

/** "20260112T081500Z" is UTC; without Z (or with TZID) it's already wall-clock time; 8 digits is all day. */
function parseStamp(value: string): { date: string; time?: string } | null {
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{0,2}(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, z] = m;
  if (h === undefined) return { date: `${y}-${mo}-${d}` };
  if (!z) return { date: `${y}-${mo}-${d}`, time: `${h}:${mi}` };
  const local = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi));
  return { date: localDay(local), time: `${pad(local.getHours())}:${pad(local.getMinutes())}` };
}

/** Reads the VEVENTs of an iCalendar feed (what TimeEdit's "Subscribe" link serves). Cancelled events are skipped. */
export function parseIcs(text: string): TimetableEvent[] {
  const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const events: TimetableEvent[] = [];
  let cur: Record<string, string> | null = null;
  for (const line of lines) {
    if (/^BEGIN:VEVENT$/i.test(line)) { cur = {}; continue; }
    if (/^END:VEVENT$/i.test(line)) {
      if (cur) {
        const start = cur.DTSTART ? parseStamp(cur.DTSTART) : null;
        const end = cur.DTEND ? parseStamp(cur.DTEND) : null;
        if (start && cur.STATUS?.toUpperCase() !== "CANCELLED") {
          events.push({
            uid: cur.UID || `${cur.DTSTART}-${cur.SUMMARY}`,
            summary: unescape(cur.SUMMARY ?? "").trim(),
            description: unescape(cur.DESCRIPTION ?? "").trim(),
            location: unescape(cur.LOCATION ?? "").trim() || undefined,
            date: start.date, start: start.time, end: end?.time,
          });
        }
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const m = line.match(/^([A-Za-z-]+)((?:;[^:;]+=(?:"[^"]*"|[^:;"]*))*):(.*)$/);
    if (m) cur[m[1].toUpperCase()] = m[3];
  }
  return events;
}

const CODE = /\b[A-ZÅÄÖ]{2,5}\d{2,5}[A-Z]?\b/;

/** The bare course code, so "SF1624 HT26 (TCOMK)" from Canvas still matches "SF1624" in TimeEdit. */
export function courseKey(course: Pick<Course, "code">): string | null {
  return course.code.toUpperCase().match(CODE)?.[0] ?? null;
}

const has = (text: string, key: string) => new RegExp(`(^|[^A-Z0-9])${key}([^A-Z0-9]|$)`).test(text.toUpperCase());

export function kindOf(text: string): SessionKind {
  const t = text.toLowerCase();
  if (/tenta|exam|omtenta|kontrollskrivning/.test(t)) return "exam";
  if (/seminar/.test(t)) return "seminar";
  if (/\blab|laboration/.test(t)) return "lab";
  if (/övning|exercise|räkne|tutorial/.test(t)) return "exercise";
  if (/föreläsning|lecture|\bföl\b/.test(t)) return "lecture";
  return "other";
}

const KIND_TITLE: Record<SessionKind, string> = {
  lecture: "Lecture", seminar: "Seminar", lab: "Lab", exercise: "Exercise", exam: "Exam", other: "Class",
};

/** TimeEdit titles repeat the course code and name; keep only what's specific to this class. */
function titleFor(summary: string, course: Course, key: string, kind: SessionKind): string {
  const name = normalize(course.name);
  const parts = summary.split(/[,;|]/).map((p) => p.trim()).filter((p) => {
    const n = normalize(p);
    return n && n !== normalize(key) && n !== name && !(name && n.includes(name) && n.includes(normalize(key)));
  });
  const cleaned = [...new Set(parts.map((p) => p.replace(new RegExp(`\\b${key}\\b`, "i"), "").trim()).filter(Boolean))].join(", ");
  return cleaned || KIND_TITLE[kind];
}

export interface TimetableSummary { added: number; updated: number; cancelled: number; unmatched: string[] }

/**
 * Merges TimeEdit events into the courses they belong to, matched by course code.
 * TimeEdit owns times and rooms. A class from the syllabus on the same day keeps its more
 * descriptive title and gets TimeEdit's time and room. Future classes that vanish from TimeEdit are removed.
 */
export function mergeTimetable(
  input: Workspace, events: TimetableEvent[], id: () => string, today: string,
): { workspace: Workspace; summary: TimetableSummary } {
  const ws = structuredClone(input);
  const summary: TimetableSummary = { added: 0, updated: 0, cancelled: 0, unmatched: [] };
  const courses = ws.courses.map((c) => ({ course: c, key: courseKey(c) })).filter((x): x is { course: Course; key: string } => !!x.key);
  const removedKeys = (ws.removed ?? []).map((r) => courseKey(r.course)).filter((k): k is string => !!k);
  const unmatched = new Set<string>();
  const seen = new Set<string>();
  const from = addDays(today, -180);
  const until = addDays(today, 400);

  for (const ev of events) {
    if (ev.date < from || ev.date > until) continue;
    const text = `${ev.summary}\n${ev.description}`;
    const match = courses.find((c) => has(text, c.key));
    if (!match) {
      if (!removedKeys.some((k) => has(text, k))) unmatched.add(text.toUpperCase().match(CODE)?.[0] ?? ev.summary.slice(0, 40));
      continue;
    }
    seen.add(ev.uid);
    const kind = kindOf(text);
    const time = ev.start ? (ev.end ? `${ev.start}–${ev.end}` : ev.start) : undefined;
    const existing: Lecture | undefined =
      ws.lectures.find((l) => l.timeEditUid === ev.uid) ??
      ws.lectures.find((l) => !l.timeEditUid && l.source !== "timeedit" && l.courseId === match.course.id && l.date === ev.date && l.kind === kind);
    if (existing) {
      if (existing.source === "timeedit") { existing.title = titleFor(ev.summary, match.course, match.key, kind); existing.kind = kind; }
      Object.assign(existing, { courseId: match.course.id, date: ev.date, time, location: ev.location ?? existing.location, timeEditUid: ev.uid });
      summary.updated++;
    } else {
      ws.lectures.push({
        id: id(), courseId: match.course.id, title: titleFor(ev.summary, match.course, match.key, kind), kind,
        date: ev.date, time, location: ev.location, readings: [], source: "timeedit", timeEditUid: ev.uid,
      });
      summary.added++;
    }
  }

  const before = ws.lectures.length;
  ws.lectures = ws.lectures.filter((l) => !(l.source === "timeedit" && l.timeEditUid && !seen.has(l.timeEditUid) && (l.date ?? "") >= today));
  summary.cancelled = before - ws.lectures.length;
  summary.unmatched = [...unmatched].slice(0, 20);
  return { workspace: ws, summary };
}
