import { z } from "zod";

export const SyllabusSchema = z.object({
  course: z.object({
    name: z.string().nullable(),
    code: z.string().nullable(),
    term: z.string().nullable(),
    credits: z.string().nullable(),
    description: z.string().nullable(),
    officeHours: z.string().nullable(),
    instructors: z.array(
      z.object({ name: z.string(), email: z.string().nullable(), role: z.string().nullable() }),
    ),
  }),
  schedule: z.array(
    z.object({
      title: z.string(),
      kind: z.enum(["lecture", "seminar", "lab", "exercise", "exam", "other"]),
      date: z.string().nullable().describe("YYYY-MM-DD, or null if the document gives no full date"),
      time: z.string().nullable(),
      location: z.string().nullable(),
      readings: z.array(z.string()),
    }),
  ),
  deliverables: z.array(
    z.object({
      title: z.string(),
      kind: z.enum(["assignment", "quiz", "exam", "project", "presentation", "lab"]),
      due: z.string().nullable().describe("YYYY-MM-DD, or null if the document gives no full date"),
      weight: z.string().nullable(),
      description: z.string().nullable(),
    }),
  ),
  readings: z.array(
    z.object({
      title: z.string(),
      author: z.string().nullable(),
      required: z.boolean(),
      chapters: z.string().nullable(),
    }),
  ),
  grading: z.object({
    scale: z.string().nullable(),
    components: z.array(
      z.object({ name: z.string(), weight: z.string().nullable(), notes: z.string().nullable() }),
    ),
    passRequirements: z.array(z.string()),
  }),
  policies: z.array(z.object({ title: z.string(), summary: z.string() })),
  warnings: z.array(z.string()).describe("Anything ambiguous or missing that the student should double-check"),
});

export type ParsedSyllabus = z.infer<typeof SyllabusSchema>;

/*
 * What Claude fills in. The API compiles at most 16 nullable or union-typed fields per schema,
 * so here "not stated" is an empty string instead of null. fromWire() turns it back into
 * ParsedSyllabus, so nothing outside the Claude call sees this shape.
 */
const opt = (what: string) => z.string().describe(`${what}, or an empty string if the document doesn't say`);
const day = (what: string) => z.string().describe(`${what} as YYYY-MM-DD, or an empty string if the document gives no full date`);

export const SyllabusWireSchema = z.object({
  course: z.object({
    name: opt("Course name"),
    code: opt("Course code"),
    term: opt("Term or semester"),
    credits: opt("Credits, with their unit, e.g. 7.5 hp"),
    description: opt("One or two sentences on what the course covers"),
    officeHours: opt("Office hours"),
    instructors: z.array(z.object({ name: z.string(), email: opt("Email"), role: opt("Role") })),
  }),
  schedule: z.array(z.object({
    title: z.string(),
    kind: z.enum(["lecture", "seminar", "lab", "exercise", "exam", "other"]),
    date: day("Date"),
    time: opt("Time"),
    location: opt("Room or place"),
    readings: z.array(z.string()),
  })),
  deliverables: z.array(z.object({
    title: z.string(),
    kind: z.enum(["assignment", "quiz", "exam", "project", "presentation", "lab"]),
    due: day("Due date"),
    weight: opt("Share of the grade"),
    description: opt("Short description"),
  })),
  readings: z.array(z.object({
    title: z.string(),
    author: opt("Author"),
    required: z.boolean(),
    chapters: opt("Chapters or pages"),
  })),
  grading: z.object({
    scale: opt("Grade scale"),
    components: z.array(z.object({ name: z.string(), weight: opt("Weight"), notes: opt("Notes") })),
    passRequirements: z.array(z.string()),
  }),
  policies: z.array(z.object({ title: z.string(), summary: z.string() })),
  warnings: z.array(z.string()).describe("Anything ambiguous or missing that the student should double-check"),
});

export type WireSyllabus = z.infer<typeof SyllabusWireSchema>;

const orNull = (s: string) => s.trim() || null;
const dateOrNull = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s.trim()) ? s.trim() : null);
const filled = (list: string[]) => list.map((s) => s.trim()).filter(Boolean);

export function fromWire(w: WireSyllabus): ParsedSyllabus {
  return {
    course: {
      name: orNull(w.course.name), code: orNull(w.course.code), term: orNull(w.course.term),
      credits: orNull(w.course.credits), description: orNull(w.course.description), officeHours: orNull(w.course.officeHours),
      instructors: w.course.instructors.filter((p) => p.name.trim()).map((p) => ({ name: p.name.trim(), email: orNull(p.email), role: orNull(p.role) })),
    },
    schedule: w.schedule.map((s) => ({
      title: s.title, kind: s.kind, date: dateOrNull(s.date), time: orNull(s.time), location: orNull(s.location), readings: filled(s.readings),
    })),
    deliverables: w.deliverables.map((d) => ({
      title: d.title, kind: d.kind, due: dateOrNull(d.due), weight: orNull(d.weight), description: orNull(d.description),
    })),
    readings: w.readings.map((r) => ({ title: r.title, author: orNull(r.author), required: r.required, chapters: orNull(r.chapters) })),
    grading: {
      scale: orNull(w.grading.scale),
      components: w.grading.components.map((g) => ({ name: g.name, weight: orNull(g.weight), notes: orNull(g.notes) })),
      passRequirements: filled(w.grading.passRequirements),
    },
    policies: w.policies,
    warnings: filled(w.warnings),
  };
}

export interface SyllabusParseResult {
  syllabus: ParsedSyllabus;
  method: "ai" | "quickscan";
  fileName: string;
}
