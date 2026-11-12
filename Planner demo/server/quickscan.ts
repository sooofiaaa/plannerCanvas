import type { ParsedSyllabus } from "../shared/syllabus";

/**
 * A rule-based fallback for when no Claude key is set. It only recognises
 * obvious patterns and always tells the student to review the result.
 */
const MONTHS: Record<string, number> = {
  jan: 1, january: 1, januari: 1, feb: 2, february: 2, februari: 2, mar: 3, march: 3, mars: 3,
  apr: 4, april: 4, may: 5, maj: 5, jun: 6, june: 6, juni: 6, jul: 7, july: 7, juli: 7,
  aug: 8, august: 8, augusti: 8, sep: 9, sept: 9, september: 9, oct: 10, okt: 10, october: 10,
  oktober: 10, nov: 11, november: 11, dec: 12, december: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

const NAMES = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");
const ISO_DATE = /\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/;
const DAY_FIRST = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th|e|a)?\\s+(${NAMES})\\.?(?:\\s+(20\\d{2}))?\\b`, "i");
const MONTH_FIRST = new RegExp(`\\b(${NAMES})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d{2}))?\\b`, "i");

/** Removes the date and any separators left at the edges, so it isn't repeated in the title. */
function withoutDate(line: string): string {
  const stripped = line.replace(ISO_DATE, "").replace(DAY_FIRST, "").replace(MONTH_FIRST, "");
  return stripped.replace(/^[\s:,–-]+|[\s:,–-]+$/g, "") || line;
}

export function findDate(line: string, fallbackYear: number): string | null {
  const iso = line.match(ISO_DATE);
  if (iso) return `${iso[1]}-${pad(+iso[2])}-${pad(+iso[3])}`;
  const dayFirst = line.match(DAY_FIRST);
  if (dayFirst) {
    return `${dayFirst[3] ?? fallbackYear}-${pad(MONTHS[dayFirst[2].toLowerCase()])}-${pad(+dayFirst[1])}`;
  }
  const monthFirst = line.match(MONTH_FIRST);
  if (monthFirst) {
    return `${monthFirst[3] ?? fallbackYear}-${pad(MONTHS[monthFirst[1].toLowerCase()])}-${pad(+monthFirst[2])}`;
  }
  return null;
}

type Section = "none" | "schedule" | "readings" | "grading";

function headingSection(line: string): Section | null {
  if (line.length > 60) return null;
  const l = line.toLowerCase();
  if (/^(\d+[.)]\s*)?(course )?(schedule|schema|calendar|timetable|lectures|föreläsningar|tidsplan)\b/.test(l)) return "schedule";
  if (/^(\d+[.)]\s*)?(reading list|readings?|required reading|textbooks?|literature|course literature|kurslitteratur|litteratur)\b/.test(l)) return "readings";
  if (/^(\d+[.)]\s*)?(grading|assessment|examination|grades?|betyg|betygskriterier|examinationsformer)\b/.test(l)) return "grading";
  if (/^(\d+[.)]\s*)?[A-ZÅÄÖ][\p{L} ]{2,40}:?$/u.test(line) && !/\d/.test(line) && line === line.toUpperCase()) return "none";
  return null;
}

export function quickScan(text: string, today = new Date()): ParsedSyllabus {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const year = today.getFullYear();
  const result: ParsedSyllabus = {
    course: { name: null, code: null, term: null, credits: null, description: null, officeHours: null, instructors: [] },
    schedule: [], deliverables: [], readings: [],
    grading: { scale: null, components: [], passRequirements: [] },
    policies: [],
    warnings: [
      "Quick scan only looks for obvious patterns. Add a Claude API key in Settings for a full read of this document.",
    ],
  };

  const head = lines.slice(0, 15);
  const code = head.join(" ").match(/\b([A-Z]{2,4}\s?\d{3,5}[A-Z]?)\b/);
  result.course.code = code?.[1] ?? null;
  result.course.name = head.find((l) => l.length > 4 && l.length < 80 && !/^(syllabus|kurs-?pm|course memo)$/i.test(l)) ?? null;
  const credits = text.match(/(\d+(?:[.,]\d+)?)\s*(hp|ects|credits|högskolepoäng)\b/i);
  result.course.credits = credits ? `${credits[1]} ${credits[2]}` : null;

  let section: Section = "none";
  for (const line of lines) {
    const next = headingSection(line);
    if (next !== null) { section = next; continue; }
    const date = findDate(line, year);
    const title = (date ? withoutDate(line) : line).replace(/^[-•*\d.)\s]+(?=\p{L})/u, "").slice(0, 140);
    const isDeadline = /\b(due|deadline|inlämning|exam|tenta(men)?|quiz|midterm|final|essay|project|projekt|presentation|lab report|assignment|uppgift)\b/i.test(line);

    if (date && isDeadline) {
      const kind = /exam|tenta|midterm|final/i.test(line) ? "exam"
        : /quiz/i.test(line) ? "quiz"
        : /project|projekt/i.test(line) ? "project"
        : /presentation/i.test(line) ? "presentation"
        : /lab/i.test(line) ? "lab" : "assignment";
      result.deliverables.push({ title, kind, due: date, weight: line.match(/\b\d{1,3}\s?%/)?.[0] ?? null, description: null });
    } else if (section === "schedule" && date) {
      result.schedule.push({
        title, kind: /seminar/i.test(line) ? "seminar" : /lab/i.test(line) ? "lab" : "lecture",
        date, time: line.match(/\b\d{1,2}[:.]\d{2}\s?[-–]\s?\d{1,2}[:.]\d{2}\b/)?.[0] ?? null,
        location: null, readings: [],
      });
    } else if (section === "readings" && line.length > 8) {
      result.readings.push({ title, author: null, required: !/optional|recommended|rekommenderad|valfri/i.test(line), chapters: line.match(/\b(ch(apters?)?|kap(itel)?)\.?\s*[\d,\s–-]+/i)?.[0].trim() ?? null });
    } else if (section === "grading") {
      const weight = line.match(/\b\d{1,3}\s?%/)?.[0];
      if (weight) result.grading.components.push({ name: title.replace(weight, "").replace(/[:\-–\s]+$/, "") || title, weight, notes: null });
    }
  }
  if (result.schedule.length + result.deliverables.length + result.readings.length === 0) {
    result.warnings.push("Quick scan couldn't find any dates or reading lists in this file.");
  }
  return result;
}
