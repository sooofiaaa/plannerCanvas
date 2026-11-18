import type { ParsedSyllabus } from "./syllabus";
import type {
  CanvasSyncPayload, ColorKey, Course, CritterKey, RemovedCourse, Task, Workspace,
} from "./types";
import { emptyWorkspace } from "./types";

const CRITTERS: CritterKey[] = ["bunny", "cat", "frog", "bear", "chick", "hamster"];
const COLORS: ColorKey[] = ["pink", "teal", "yellow", "lilac", "peach", "mint"];

export type IdFn = () => string;

/** Lower-cases and strips punctuation so "Lab 1:" and "lab 1" compare equal. */
export function normalize(s: string): string {
  return s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export const COURSE_CODE = /\b[A-ZÅÄÖ]{2,5}\d{2,5}[A-Z]?\b/;

/** The bare course code, so "SF1624 HT26 (TCOMK)" from Canvas still matches "SF1624" typed by hand or read from TimeEdit. */
export function courseKey(course: Pick<Course, "code">): string | null {
  return course.code.toUpperCase().match(COURSE_CODE)?.[0] ?? null;
}

/** Same course code, ignoring the term and programme Canvas adds after it. */
export function sameCode(a: string, b: string): boolean {
  const ka = courseKey({ code: a });
  const kb = courseKey({ code: b });
  if (ka && kb) return ka === kb;
  return a !== "" && normalize(a) === normalize(b);
}

export function newCourse(ws: Workspace, id: string, fields: Partial<Course> & { name: string }): Course {
  const n = ws.courses.length;
  return {
    id,
    code: "",
    color: COLORS[n % COLORS.length],
    critter: CRITTERS[n % CRITTERS.length],
    source: "manual",
    instructors: [],
    grading: { components: [], passRequirements: [] },
    readings: [],
    policies: [],
    ...fields,
  };
}

export interface SyncSummary {
  courses: number; newTasks: number; updatedTasks: number; newAnnouncements: number; newGrades: number;
  /** Sample courses kept under Manage courses because they hold the student's exams. */
  keptSamples?: number;
}

/**
 * The first sync replaces the sample data. Sample courses holding exams the student
 * added are moved to the removed list instead, so the exams and their files survive.
 */
function replaceSamples(input: Workspace, now: string): Workspace {
  const ws: Workspace = { ...emptyWorkspace(), prefs: input.prefs };
  const withExams = [...new Set((input.exams ?? []).map((e) => e.courseId))]
    .filter((id) => input.courses.some((c) => c.id === id));
  if (withExams.length) {
    const copy = structuredClone(input);
    copy.removed = [];
    removeCourses(copy, withExams, now);
    ws.removed = copy.removed;
  }
  return ws;
}

/** Canvas owns results, so a hidden or removed grade disappears here too. */
function setResult(task: Task, a: CanvasSyncPayload["assignments"][number]) {
  task.points = a.points;
  task.score = a.score;
  task.grade = a.grade;
  task.gradedAt = a.gradedAt;
  task.feedback = a.comments;
}

/**
 * Merges a Canvas sync into the workspace. Canvas owns titles and due dates;
 * the student's own state (done, read, notes, flashcards) is never overwritten.
 */
export function mergeCanvas(
  input: Workspace, payload: CanvasSyncPayload, id: IdFn, now: string,
): { workspace: Workspace; summary: SyncSummary } {
  const ws: Workspace = input.demo ? replaceSamples(input, now) : structuredClone(input);
  const summary: SyncSummary = { courses: 0, newTasks: 0, updatedTasks: 0, newAnnouncements: 0, newGrades: 0 };
  if (input.demo && ws.removed?.length) summary.keptSamples = ws.removed.length;
  const byCanvasId = new Map<number, Course>();

  const sameCourse = (x: Course, c: CanvasSyncPayload["courses"][number]) =>
    x.canvasId === c.canvasId || (x.canvasId === undefined && sameCode(x.code, c.code));

  for (const c of payload.courses) {
    // Its assignments and announcements are skipped too, because they're looked up through byCanvasId.
    if (ws.removed?.some((r) => sameCourse(r.course, c))) continue;
    let course =
      ws.courses.find((x) => x.canvasId === c.canvasId) ??
      ws.courses.find((x) => sameCourse(x, c));
    if (!course) {
      course = newCourse(ws, id(), { name: c.name, code: c.code, source: "canvas" });
      ws.courses.push(course);
    }
    course.canvasId = c.canvasId;
    course.name = c.name;
    // Canvas sends "SF1624 HT26 (TCOMK)"; the term is kept apart, so only the bare code is shown.
    course.code = courseKey(c) ?? c.code;
    if (c.term) course.term = c.term;
    if (course.instructors.length === 0) {
      course.instructors = c.teachers.map((name) => ({ name, role: "Teacher" }));
    }
    byCanvasId.set(c.canvasId, course);
    summary.courses++;
  }

  for (const a of payload.assignments) {
    const course = byCanvasId.get(a.courseCanvasId);
    if (!course) continue;
    let task: Task | undefined =
      ws.tasks.find((t) => t.canvasId === a.canvasId) ??
      ws.tasks.find((t) => t.courseId === course.id && t.canvasId === undefined && normalize(t.title) === normalize(a.title));
    if (task) {
      task.canvasId = a.canvasId;
      task.title = a.title;
      task.due = a.due ?? task.due;
      task.url = a.url;
      task.description = a.description ?? task.description;
      task.done = task.done || a.submitted;
      if (a.gradedAt && a.gradedAt !== task.gradedAt) summary.newGrades++;
      setResult(task, a);
      summary.updatedTasks++;
    } else {
      task = {
        id: id(), courseId: course.id, title: a.title, kind: "assignment", due: a.due,
        done: a.submitted, description: a.description, url: a.url, source: "canvas", canvasId: a.canvasId,
      };
      setResult(task, a);
      ws.tasks.push(task);
      summary.newTasks++;
      if (a.gradedAt) summary.newGrades++;
    }
  }

  for (const a of payload.announcements) {
    const course = byCanvasId.get(a.courseCanvasId);
    if (!course) continue;
    const existing = ws.announcements.find((x) => x.canvasId === a.canvasId);
    if (existing) {
      existing.title = a.title;
      existing.body = a.body;
      existing.url = a.url;
    } else {
      ws.announcements.push({
        id: id(), courseId: course.id, title: a.title, body: a.body, postedAt: a.postedAt,
        url: a.url, author: a.author, read: false, canvasId: a.canvasId,
      });
      summary.newAnnouncements++;
    }
  }

  ws.demo = false;
  ws.lastSyncAt = now;
  return { workspace: ws, summary };
}

/** Takes courses off the desk along with everything linked to them. Mutates, so it works on an Immer draft. */
export function removeCourses(ws: Workspace, ids: string[], now: string): void {
  const gone = new Set(ids);
  const removed = ws.removed ?? (ws.removed = []);
  for (const course of ws.courses) {
    if (!gone.has(course.id)) continue;
    removed.push({
      course, removedAt: now,
      lectures: ws.lectures.filter((x) => x.courseId === course.id),
      tasks: ws.tasks.filter((x) => x.courseId === course.id),
      announcements: ws.announcements.filter((x) => x.courseId === course.id),
      notes: ws.notes.filter((x) => x.courseId === course.id),
      cards: ws.cards.filter((x) => x.courseId === course.id),
      exams: (ws.exams ?? []).filter((x) => x.courseId === course.id),
    });
  }
  ws.courses = ws.courses.filter((c) => !gone.has(c.id));
  ws.lectures = ws.lectures.filter((x) => !gone.has(x.courseId));
  ws.tasks = ws.tasks.filter((x) => !gone.has(x.courseId));
  ws.announcements = ws.announcements.filter((x) => !gone.has(x.courseId));
  ws.notes = ws.notes.filter((x) => !gone.has(x.courseId));
  ws.cards = ws.cards.filter((x) => !gone.has(x.courseId));
  if (ws.exams) ws.exams = ws.exams.filter((x) => !gone.has(x.courseId));
}

/** Puts a removed course and its linked work back exactly as they were. */
export function restoreCourse(ws: Workspace, courseId: string): void {
  const entry: RemovedCourse | undefined = ws.removed?.find((r) => r.course.id === courseId);
  if (!entry) return;
  ws.removed = ws.removed!.filter((r) => r.course.id !== courseId);
  ws.courses.push(entry.course);
  ws.lectures.push(...entry.lectures);
  ws.tasks.push(...entry.tasks);
  ws.announcements.push(...entry.announcements);
  ws.notes.push(...entry.notes);
  ws.cards.push(...entry.cards);
  if (entry.exams?.length) (ws.exams ??= []).push(...entry.exams);
}

export interface SyllabusSelection {
  schedule: boolean[];
  deliverables: boolean[];
  readings: boolean[];
}

/** Applies a reviewed syllabus to one course. Re-importing updates rather than duplicates. */
export function applySyllabus(
  input: Workspace, courseId: string, s: ParsedSyllabus, pick: SyllabusSelection,
  fileName: string, id: IdFn, now: string,
): Workspace {
  const ws = structuredClone(input);
  const course = ws.courses.find((c) => c.id === courseId);
  if (!course) throw new Error("Course not found");

  course.name = course.name || s.course.name || fileName;
  course.code = course.code || s.course.code || "";
  course.term = course.term ?? s.course.term ?? undefined;
  course.credits = s.course.credits ?? course.credits;
  course.description = s.course.description ?? course.description;
  course.officeHours = s.course.officeHours ?? course.officeHours;
  if (s.course.instructors.length > 0) {
    course.instructors = s.course.instructors.map((p) => ({
      name: p.name, email: p.email ?? undefined, role: p.role ?? undefined,
    }));
  }
  if (s.grading.components.length || s.grading.passRequirements.length || s.grading.scale) {
    course.grading = {
      scale: s.grading.scale ?? undefined,
      components: s.grading.components.map((g) => ({
        name: g.name, weight: g.weight ?? undefined, notes: g.notes ?? undefined,
      })),
      passRequirements: s.grading.passRequirements,
    };
  }
  if (s.policies.length) course.policies = s.policies;
  course.syllabusFile = fileName;
  course.syllabusImportedAt = now;

  const doneReadings = new Set(course.readings.filter((r) => r.done).map((r) => normalize(r.title)));
  const pickedReadings = s.readings.filter((_, i) => pick.readings[i]).map((r) => ({
    title: r.title, author: r.author ?? undefined, required: r.required,
    chapters: r.chapters ?? undefined, done: doneReadings.has(normalize(r.title)) || undefined,
  }));
  if (pickedReadings.length) course.readings = pickedReadings;

  s.schedule.forEach((item, i) => {
    if (!pick.schedule[i]) return;
    const existing = ws.lectures.find(
      (l) => l.courseId === courseId && normalize(l.title) === normalize(item.title),
    );
    const fields = {
      title: item.title, kind: item.kind, date: item.date ?? undefined,
      time: item.time ?? undefined, location: item.location ?? undefined, readings: item.readings,
    };
    if (existing) Object.assign(existing, fields);
    else ws.lectures.push({ id: id(), courseId, source: "syllabus", ...fields });
  });

  s.deliverables.forEach((item, i) => {
    if (!pick.deliverables[i]) return;
    const existing = ws.tasks.find(
      (t) => t.courseId === courseId && normalize(t.title) === normalize(item.title),
    );
    if (existing) {
      // A date from Canvas is live data, so the syllabus only fills gaps there.
      if (existing.canvasId === undefined) existing.due = item.due ?? existing.due;
      else existing.due = existing.due ?? item.due ?? undefined;
      existing.weight = item.weight ?? existing.weight;
      existing.description = existing.description ?? item.description ?? undefined;
    } else {
      ws.tasks.push({
        id: id(), courseId, title: item.title, kind: item.kind, due: item.due ?? undefined,
        done: false, weight: item.weight ?? undefined, description: item.description ?? undefined,
        source: "syllabus",
      });
    }
  });

  return ws;
}
