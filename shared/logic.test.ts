import { describe, expect, it } from "vitest";
import { applySyllabus, mergeCanvas, normalize, removeCourses, restoreCourse } from "./merge";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { hasMath, splitMath } from "./mathText";
import { fromWire, SyllabusWireSchema } from "./syllabus";
import { addDays, dueCounts, isStruggling, masteryCounts, dueQueue, masteryOf, neverPractised, recordGrade, schedule } from "./srs";
import type { ParsedSyllabus } from "./syllabus";
import type { Card, CanvasSyncPayload, Workspace } from "./types";
import { emptyWorkspace } from "./types";

let n = 0;
const id = () => `id${n++}`;
const NOW = "2026-11-09T12:00:00.000Z";

const card = (over: Partial<Card> = {}): Card => ({
  id: "c", courseId: "x", front: "f", back: "b", due: "2026-11-09", intervalDays: 0,
  ease: 2.5, reps: 0, lapses: 0, createdAt: NOW, ...over,
});

const payload = (over: Partial<CanvasSyncPayload> = {}): CanvasSyncPayload => ({
  courses: [{ canvasId: 1, code: "MA101", name: "Algebra", teachers: ["Ada"] }],
  assignments: [{ canvasId: 10, courseCanvasId: 1, title: "HW 1", due: "2026-11-20T22:59:00Z", submitted: false }],
  announcements: [{ canvasId: 20, courseCanvasId: 1, title: "Hi", body: "Welcome", postedAt: NOW }],
  warnings: [],
  ...over,
});

const syllabus = (over: Partial<ParsedSyllabus> = {}): ParsedSyllabus => ({
  course: { name: "Algebra", code: "MA101", term: null, credits: "7.5 hp", description: null, officeHours: null, instructors: [] },
  schedule: [{ title: "Intro", kind: "lecture", date: "2026-11-10", time: null, location: null, readings: [] }],
  deliverables: [{ title: "HW 1", kind: "assignment", due: "2026-11-18", weight: "20%", description: null }],
  readings: [{ title: "Book", author: null, required: true, chapters: null }],
  grading: { scale: "A-F", components: [], passRequirements: [] },
  policies: [],
  warnings: [],
  ...over,
});
const pickAll = { schedule: [true], deliverables: [true], readings: [true] };

describe("schedule", () => {
  it("brings a forgotten card back today and counts the lapse", () => {
    const next = schedule(card({ reps: 4, intervalDays: 30 }), "again", "2026-11-09");
    expect(next).toMatchObject({ due: "2026-11-09", reps: 0, lapses: 1, intervalDays: 0 });
  });
  it("grows intervals only with Easy", () => {
    let c = card();
    const seen: number[] = [];
    for (let day = "2026-11-09", i = 0; i < 4; i++) { c = schedule(c, "easy", day); seen.push(c.intervalDays); day = c.due; }
    expect(seen).toEqual([3, 8, 24, 74]);
  });
  it("keeps cards close with Hard (1 day) and Okay (2 days), however far out they were", () => {
    const far = card({ reps: 3, intervalDays: 40 });
    expect(schedule(far, "hard", "2026-11-09")).toMatchObject({ intervalDays: 1, due: "2026-11-10", reps: 3, ease: 2.35 });
    expect(schedule(far, "good", "2026-11-09")).toMatchObject({ intervalDays: 2, due: "2026-11-11", reps: 3, ease: 2.5 });
    expect(schedule(card(), "good", "2026-11-09").intervalDays).toBe(2);
  });
  it("never drops ease below the floor", () => {
    expect(schedule(card({ ease: 1.3 }), "again", "2026-11-09").ease).toBe(1.3);
  });
  it("reviews the most overdue cards first, then a limited number of new ones", () => {
    const today = "2026-11-09";
    const recent = card({ id: "r1", due: "2026-11-08", lastGrade: "good", lastPracticed: "2026-11-06" });
    const new1 = card({ id: "n1", due: today });
    const overdue = card({ id: "r2", due: "2026-11-01", reps: 2, intervalDays: 8 });
    const new2 = card({ id: "n2", due: today });
    const new3 = card({ id: "n3", due: today });
    const notDue = card({ id: "r3", due: "2026-11-20", lastGrade: "easy", lastPracticed: "2026-11-05" });
    const ids = (cs: Card[]) => cs.map((c) => c.id);
    expect(ids(dueQueue([recent, new1, overdue, new2, new3, notDue], today, 2))).toEqual(["r2", "r1", "n1", "n2"]);
    expect(ids(dueQueue([new1, new2], today, 0))).toEqual([]);
  });
  it("counts due cards the way practice takes them on", () => {
    const today = "2026-11-09";
    const review = card({ id: "r", due: "2026-11-01", lastGrade: "hard", lastPracticed: "2026-10-31" });
    const fresh = ["a", "b", "c"].map((id) => card({ id, due: today }));
    expect(dueCounts([review, ...fresh], today, 2)).toEqual({ session: 3, waiting: 1 });
    expect(dueCounts([review, card({ id: "later", due: "2026-12-01" })], today, 2)).toEqual({ session: 1, waiting: 0 });
  });
  it("counts any trace of a review as practised", () => {
    expect(neverPractised(card())).toBe(true);
    expect(neverPractised(card({ lapses: 1 }))).toBe(false);
    expect(neverPractised(card({ lastPracticed: "2026-11-07" }))).toBe(false);
    expect(neverPractised(card({ gradeCounts: { good: 1 } }))).toBe(false);
    // Graded Okay or Hard before grades were recorded: reps and lapses stay 0, only the schedule moved.
    expect(neverPractised(schedule(card(), "good", "2026-11-09"))).toBe(false);
    expect(neverPractised(schedule(card(), "hard", "2026-11-09"))).toBe(false);
  });
  it("agrees with practice order on which cards are new", () => {
    const legacy = schedule(card(), "good", "2026-11-09");
    expect(masteryOf(legacy)).toBe("good");
    expect(masteryOf(card({ reps: 1, intervalDays: 1 }))).toBe("good");
    expect(masteryOf(card())).toBe("new");
  });
  it("handles month rollover", () => expect(addDays("2026-11-30", 1)).toBe("2026-12-01"));
  it("remembers grades without touching the schedule", () => {
    const before = card({ due: "2026-12-01", intervalDays: 6, reps: 2 });
    const once = recordGrade(before, "hard", "2026-11-10");
    const twice = recordGrade(once, "hard", "2026-11-11");
    expect(twice).toMatchObject({ lastGrade: "hard", lastPracticed: "2026-11-11", gradeCounts: { hard: 2 }, due: "2026-12-01", intervalDays: 6, reps: 2 });
    expect(isStruggling(twice)).toBe(true);
    expect(isStruggling(recordGrade(twice, "easy", "2026-11-12"))).toBe(false);
  });
  it("counts cards by how you last rated them", () => {
    const cards = [card(), recordGrade(card(), "easy", "2026-11-10"), recordGrade(card(), "again", "2026-11-10"), recordGrade(card(), "easy", "2026-11-10")];
    expect(masteryCounts(cards)).toEqual({ easy: 2, good: 0, hard: 0, again: 1, new: 1 });
  });
});

describe("mergeCanvas", () => {
  it("replaces sample data on the first real sync", () => {
    const ws: Workspace = { ...emptyWorkspace(), demo: true, tasks: [{ id: "t", courseId: "q", title: "Sample", kind: "todo", done: false, source: "demo" }] };
    const { workspace } = mergeCanvas(ws, payload(), id, NOW);
    expect(workspace.demo).toBe(false);
    expect(workspace.tasks.map((t) => t.title)).toEqual(["HW 1"]);
  });
  it("keeps sample courses that hold the student's exams under removed courses", () => {
    const sample = (cid: string) => ({ id: cid, code: "MAT1042", name: "Linear Algebra", color: "pink" as const, critter: "bunny" as const, source: "demo" as const, instructors: [], grading: { components: [], passRequirements: [] }, readings: [], policies: [] });
    const ws: Workspace = {
      ...emptyWorkspace(), demo: true,
      courses: [sample("s1"), sample("s2")],
      exams: [{ id: "e", courseId: "s1", title: "Tenta", questions: [], attempts: [], createdAt: NOW, fileId: "f.pdf" }],
    };
    const { workspace, summary } = mergeCanvas(ws, payload(), id, NOW);
    expect(summary.keptSamples).toBe(1);
    expect(workspace.courses.map((c) => c.name)).toEqual(["Algebra"]);
    expect(workspace.removed?.map((r) => [r.course.id, r.exams?.map((e) => e.id)])).toEqual([["s1", ["e"]]]);
    expect(workspace.exams ?? []).toEqual([]);
  });
  it("keeps only the bare course code from Canvas", () => {
    const { workspace } = mergeCanvas(emptyWorkspace(), payload({ courses: [{ canvasId: 1, code: "SF1624 HT26 (TCOMK)", name: "Algebra", teachers: [] }] }), id, NOW);
    expect(workspace.courses[0].code).toBe("SF1624");
    expect(mergeCanvas(emptyWorkspace(), payload({ courses: [{ canvasId: 1, code: "Thesis seminar", name: "T", teachers: [] }] }), id, NOW).workspace.courses[0].code).toBe("Thesis seminar");
  });
  it("keeps done and read when syncing again, and updates the due date", () => {
    let { workspace } = mergeCanvas(emptyWorkspace(), payload(), id, NOW);
    workspace.tasks[0].done = true;
    workspace.announcements[0].read = true;
    const second = payload({ assignments: [{ canvasId: 10, courseCanvasId: 1, title: "HW 1 v2", due: "2026-11-25T22:59:00Z", submitted: false }] });
    ({ workspace } = mergeCanvas(workspace, second, id, NOW));
    expect(workspace.tasks).toHaveLength(1);
    expect(workspace.tasks[0]).toMatchObject({ title: "HW 1 v2", due: "2026-11-25T22:59:00Z", done: true });
    expect(workspace.announcements[0].read).toBe(true);
  });
  it("stores results and counts new ones, and clears a result Canvas hides again", () => {
    const graded = { canvasId: 10, courseCanvasId: 1, title: "HW 1", submitted: true, points: 10, score: 9, grade: "9", gradedAt: "2026-11-10T10:00:00Z", comments: [{ author: "Ada", comment: "Good", at: NOW }] };
    let { workspace, summary } = mergeCanvas(emptyWorkspace(), payload(), id, NOW);
    expect(summary.newGrades).toBe(0);
    ({ workspace, summary } = mergeCanvas(workspace, payload({ assignments: [graded] }), id, NOW));
    expect(summary.newGrades).toBe(1);
    expect(workspace.tasks[0]).toMatchObject({ score: 9, points: 10, feedback: [{ comment: "Good" }] });
    ({ workspace, summary } = mergeCanvas(workspace, payload({ assignments: [graded] }), id, NOW));
    expect(summary.newGrades).toBe(0);
    ({ workspace } = mergeCanvas(workspace, payload({ assignments: [{ ...graded, score: undefined, grade: undefined, gradedAt: undefined, comments: undefined }] }), id, NOW));
    expect(workspace.tasks[0].score).toBeUndefined();
    expect(workspace.tasks[0].feedback).toBeUndefined();
  });
  it("marks submitted work done", () => {
    const { workspace } = mergeCanvas(emptyWorkspace(), payload({ assignments: [{ canvasId: 10, courseCanvasId: 1, title: "HW", submitted: true }] }), id, NOW);
    expect(workspace.tasks[0].done).toBe(true);
  });
  it("links a syllabus course and task instead of duplicating them", () => {
    const base: Workspace = { ...emptyWorkspace(), courses: [] };
    let { workspace } = mergeCanvas(base, payload({ assignments: [], announcements: [] }), id, NOW);
    workspace.courses[0].canvasId = undefined;
    const cid = workspace.courses[0].id;
    workspace = applySyllabus(workspace, cid, syllabus(), pickAll, "s.pdf", id, NOW);
    ({ workspace } = mergeCanvas(workspace, payload(), id, NOW));
    expect(workspace.courses).toHaveLength(1);
    expect(workspace.tasks).toHaveLength(1);
    expect(workspace.tasks[0]).toMatchObject({ canvasId: 10, due: "2026-11-20T22:59:00Z", weight: "20%" });
  });
  it("skips work belonging to an unknown course", () => {
    const { workspace } = mergeCanvas(emptyWorkspace(), payload({ courses: [] }), id, NOW);
    expect(workspace.tasks).toHaveLength(0);
  });
});

describe("removing courses", () => {
  const setup = () => {
    const { workspace } = mergeCanvas(emptyWorkspace(), payload(), id, NOW);
    const courseId = workspace.courses[0].id;
    workspace.notes.push({ id: "n", courseId, title: "Mine", html: "<p>x</p>", createdAt: NOW, updatedAt: NOW });
    workspace.cards.push(card({ courseId }));
    return { workspace, courseId };
  };
  it("takes the course and all its linked work off the desk", () => {
    const { workspace, courseId } = setup();
    removeCourses(workspace, [courseId], NOW);
    expect(workspace.courses).toHaveLength(0);
    expect([workspace.tasks, workspace.announcements, workspace.notes, workspace.cards].flat()).toHaveLength(0);
  });
  it("matches a course added by hand to Canvas's longer course code", () => {
    const ws = emptyWorkspace();
    ws.courses.push({ ...mergeCanvas(emptyWorkspace(), payload(), id, NOW).workspace.courses[0], id: "mine", code: "SF1624", canvasId: undefined });
    const kth = payload({ courses: [{ canvasId: 7, code: "SF1624 HT26 (TCOMK)", name: "Algebra och geometri", teachers: [] }], assignments: [], announcements: [] });
    const { workspace } = mergeCanvas(ws, kth, id, NOW);
    expect(workspace.courses.map((c) => c.id)).toEqual(["mine"]);
    expect(workspace.courses[0].canvasId).toBe(7);
  });
  it("keeps a removed course away when Canvas adds the term to its code", () => {
    const ws = emptyWorkspace();
    ws.courses.push({ ...mergeCanvas(emptyWorkspace(), payload(), id, NOW).workspace.courses[0], id: "old", code: "SF1624", canvasId: undefined });
    removeCourses(ws, ["old"], NOW);
    const kth = payload({ courses: [{ canvasId: 7, code: "SF1624 HT26 (TCOMK)", name: "Algebra", teachers: [] }], assignments: [], announcements: [] });
    expect(mergeCanvas(ws, kth, id, NOW).workspace.courses).toHaveLength(0);
  });
  it("doesn't merge different courses that share no code", () => {
    const ws = mergeCanvas(emptyWorkspace(), payload(), id, NOW).workspace;
    const other = payload({ courses: [{ canvasId: 2, code: "SF1625 HT26", name: "Envariabel", teachers: [] }], assignments: [], announcements: [] });
    expect(mergeCanvas(ws, other, id, NOW).workspace.courses).toHaveLength(2);
  });
  it("stays removed after another sync, without new work arriving", () => {
    const { workspace, courseId } = setup();
    removeCourses(workspace, [courseId], NOW);
    const { workspace: after, summary } = mergeCanvas(workspace, payload(), id, NOW);
    expect(after.courses).toHaveLength(0);
    expect(after.tasks).toHaveLength(0);
    expect(after.announcements).toHaveLength(0);
    expect(summary.courses).toBe(0);
  });
  it("leaves other courses alone", () => {
    const two = payload({ courses: [...payload().courses, { canvasId: 2, code: "HI1", name: "History", teachers: [] }] });
    const { workspace } = mergeCanvas(emptyWorkspace(), two, id, NOW);
    removeCourses(workspace, [workspace.courses[0].id], NOW);
    const { workspace: after } = mergeCanvas(workspace, two, id, NOW);
    expect(after.courses.map((c) => c.name)).toEqual(["History"]);
  });
  it("restores notes, cards and done state, and syncs without duplicating", () => {
    const { workspace, courseId } = setup();
    workspace.tasks[0].done = true;
    removeCourses(workspace, [courseId], NOW);
    restoreCourse(workspace, courseId);
    expect(workspace.removed).toEqual([]);
    expect(workspace.notes[0].html).toBe("<p>x</p>");
    expect(workspace.cards).toHaveLength(1);
    const { workspace: after } = mergeCanvas(workspace, payload(), id, NOW);
    expect(after.courses).toHaveLength(1);
    expect(after.tasks).toHaveLength(1);
    expect(after.tasks[0].done).toBe(true);
  });
  it("reads workspaces saved before this feature existed", () => {
    const ws = emptyWorkspace();
    delete ws.removed;
    expect(() => mergeCanvas(ws, payload(), id, NOW)).not.toThrow();
  });
});

describe("splitMath", () => {
  it("separates text, inline and block formulas", () => {
    expect(splitMath("If $$x^2$$ then $$$\\frac{1}{2}$$$ done")).toEqual([
      { kind: "text", value: "If " }, { kind: "inline", value: "x^2" }, { kind: "text", value: " then " },
      { kind: "block", value: "\\frac{1}{2}" }, { kind: "text", value: " done" },
    ]);
  });
  it("leaves ordinary dollar amounts and plain text alone", () => {
    expect(hasMath("It costs $5 and $10")).toBe(false);
    expect(hasMath("Plain answer")).toBe(false);
    expect(splitMath("Unfinished $$x^2")).toEqual([{ kind: "text", value: "Unfinished $$x^2" }]);
  });
});

describe("syllabus format sent to Claude", () => {
  // The API rejects schemas with more than 16 nullable or union-typed fields.
  function unionFields(node: unknown): number {
    if (Array.isArray(node)) return node.reduce((n, x) => n + unionFields(x), 0);
    if (!node || typeof node !== "object") return 0;
    const o = node as Record<string, unknown>;
    const own = Array.isArray(o.type) || "anyOf" in o || "oneOf" in o ? 1 : 0;
    return own + Object.values(o).reduce<number>((n, v) => n + unionFields(v), 0);
  }
  it("stays within the API's union-type limit", () => {
    expect(unionFields(betaZodOutputFormat(SyllabusWireSchema).schema)).toBeLessThanOrEqual(16);
  });
  it("turns empty answers back into nulls and drops malformed dates", () => {
    const out = fromWire({
      course: { name: "Algebra", code: " ", term: "", credits: "7,5 hp", description: "", officeHours: "", instructors: [{ name: "Ada", email: "", role: "Examiner" }] },
      schedule: [{ title: "Intro", kind: "lecture", date: "2026-11-10", time: "", location: "", readings: ["", "Ch 1"] }],
      deliverables: [{ title: "Exam", kind: "exam", due: "March", weight: "60%", description: "" }],
      readings: [], grading: { scale: "", components: [], passRequirements: [] }, policies: [], warnings: [""],
    });
    expect(out.course).toMatchObject({ name: "Algebra", code: null, term: null, credits: "7,5 hp" });
    expect(out.course.instructors[0]).toEqual({ name: "Ada", email: null, role: "Examiner" });
    expect(out.schedule[0]).toMatchObject({ date: "2026-11-10", time: null, readings: ["Ch 1"] });
    expect(out.deliverables[0]).toMatchObject({ due: null, weight: "60%", description: null });
    expect(out.warnings).toEqual([]);
  });
});

describe("applySyllabus", () => {
  const setup = () => mergeCanvas(emptyWorkspace(), payload(), id, NOW).workspace;
  it("does not let a syllabus overwrite a live Canvas date", () => {
    const ws = setup();
    const out = applySyllabus(ws, ws.courses[0].id, syllabus(), pickAll, "s.pdf", id, NOW);
    expect(out.tasks[0].due).toBe("2026-11-20T22:59:00Z");
    expect(out.tasks[0].weight).toBe("20%");
  });
  it("is idempotent when re-imported", () => {
    const ws = setup();
    const cid = ws.courses[0].id;
    const once = applySyllabus(ws, cid, syllabus(), pickAll, "s.pdf", id, NOW);
    const twice = applySyllabus(once, cid, syllabus(), pickAll, "s.pdf", id, NOW);
    expect(twice.lectures).toHaveLength(1);
    expect(twice.tasks).toHaveLength(1);
  });
  it("respects unticked items", () => {
    const ws = setup();
    const out = applySyllabus(ws, ws.courses[0].id, syllabus(), { schedule: [false], deliverables: [true], readings: [false] }, "s.pdf", id, NOW);
    expect(out.lectures).toHaveLength(0);
    expect(out.courses[0].readings).toHaveLength(0);
  });
  it("normalizes punctuation and case", () => expect(normalize("Lab 1: Intro!")).toBe("lab 1 intro"));
});
