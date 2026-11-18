import { describe, expect, it } from "vitest";
import { cleanExamDraft } from "./examDraft";
import { attemptScore, cardTopics, clock, courseTopics, elapsedMs, examFileIds, sameTopic, topicStats } from "./exams";
import { removeCourses, restoreCourse } from "./merge";
import type { Exam, ExamAttempt, Mark } from "./types";
import { emptyWorkspace } from "./types";

const q = (id: string, topic: string, points?: number) => ({ id, label: id, topic, points });
const run = (marks: Record<string, Mark>, at = "2026-11-01T10:00:00Z"): ExamAttempt => ({ id: at, startedAt: at, finishedAt: at, elapsedMs: 0, marks });
const exam = (over: Partial<Exam> = {}): Exam => ({
  id: "e", courseId: "c", title: "Tenta", questions: [q("1", "Eigenvalues", 4), q("2", "Integrals", 6), q("3", "eigenvalues", 2)],
  attempts: [], createdAt: "2026-11-01", ...over,
});

describe("attemptScore", () => {
  it("weights by points and counts partly as half", () => {
    const s = attemptScore(exam(), run({ "1": "right", "2": "partly", "3": "wrong" }));
    expect(s.points).toEqual({ got: 7, of: 12 });
    expect(s.ratio).toBeCloseTo(7 / 12);
  });
  it("counts questions equally when some have no points, and skips unmarked ones", () => {
    const e = exam({ questions: [q("1", "A", 4), q("2", "B")] });
    expect(attemptScore(e, run({ "1": "right", "2": "wrong" }))).toMatchObject({ ratio: 0.5, marked: 2, points: undefined });
    expect(attemptScore(e, run({ "2": "right" })).ratio).toBe(1);
    expect(attemptScore(e, run({})).ratio).toBeNull();
  });
});

describe("topicStats", () => {
  it("groups topics across exams regardless of case, hardest first", () => {
    const stats = topicStats([
      exam({ attempts: [run({ "1": "wrong", "2": "right", "3": "partly" })] }),
      exam({ id: "e2", questions: [q("a", "Integrals ")], attempts: [run({ a: "right" })] }),
    ]);
    expect(stats.map((s) => [s.topic, s.answered, s.score])).toEqual([["Eigenvalues", 2, 0.25], ["Integrals", 2, 1]]);
  });
  it("notices when a topic is getting better", () => {
    const qs = [q("1", "Proofs"), q("2", "Proofs"), q("3", "Proofs")];
    const bad = run({ "1": "wrong", "2": "wrong", "3": "wrong" }, "2026-10-01T00:00:00Z");
    const good = run({ "1": "right", "2": "right", "3": "partly" }, "2026-11-01T00:00:00Z");
    expect(topicStats([exam({ questions: qs, attempts: [good, bad] })])[0].trend).toBe("better");
  });
  it("lists a course's topics once each", () => {
    expect(courseTopics([exam(), exam({ courseId: "other", questions: [q("1", "Other")] })], "c")).toEqual(["Eigenvalues", "Integrals"]);
  });
  it("adds the topics of the course's flashcards, and counts cards per topic", () => {
    const card = (topic: string | undefined, courseId = "c") => ({ id: "x", courseId, front: "f", back: "b", topic, due: "", intervalDays: 0, ease: 2.5, reps: 0, lapses: 0, createdAt: "" });
    const cards = [card("eigenvalues"), card("Proofs"), card("Proofs "), card(undefined), card("Other", "d")];
    expect(courseTopics([exam()], "c", cards)).toEqual(["Eigenvalues", "Integrals", "Proofs"]);
    expect(cardTopics(cards.filter((c) => c.courseId === "c"))).toEqual([{ topic: "Proofs", count: 2 }, { topic: "eigenvalues", count: 1 }]);
    expect([sameTopic("Proofs ", "proofs"), sameTopic(undefined, ""), sameTopic(" ", " ")]).toEqual([true, false, false]);
  });
});

describe("timer", () => {
  it("adds the running stretch to the stored time", () => {
    const now = Date.parse("2026-11-01T10:10:00Z");
    expect(elapsedMs({ elapsedMs: 60_000, runningSince: "2026-11-01T10:00:00Z" }, now)).toBe(660_000);
    expect(elapsedMs({ elapsedMs: 60_000 }, now)).toBe(60_000);
    expect(clock(3_909_000)).toBe("1:05:09");
    expect(clock(65_000)).toBe("01:05");
  });
});

describe("cleanExamDraft", () => {
  it("drops unusable values", () => {
    const d = cleanExamDraft({
      title: " Tentamen ", date: "14 jan", durationMinutes: 0, warnings: [],
      questions: [{ label: " 1a ", summary: "", topic: " Integraler ", points: 0, answer: " $$x = 2$$ " }, { label: "", summary: "x", topic: "y", points: 3, answer: "" }],
    });
    expect(d).toEqual({ title: "Tentamen", date: undefined, durationMinutes: undefined, questions: [{ label: "1a", summary: undefined, topic: "Integraler", points: undefined, answer: "$$x = 2$$" }] });
  });
});

describe("removing a course", () => {
  it("takes its exams along and brings them back on restore", () => {
    const ws = { ...emptyWorkspace(), exams: [exam(), exam({ id: "keep", courseId: "other" })] };
    ws.courses.push({ id: "c", code: "", name: "C", color: "pink", critter: "cat", source: "manual", instructors: [], grading: { components: [], passRequirements: [] }, readings: [], policies: [] });
    removeCourses(ws, ["c"], "now");
    expect(ws.exams.map((e) => e.id)).toEqual(["keep"]);
    restoreCourse(ws, "c");
    expect(ws.exams.map((e) => e.id).sort()).toEqual(["e", "keep"]);
  });
});

describe("examFileIds", () => {
  it("lists the files of every exam, removed courses included", () => {
    const ws = { exams: [exam({ fileId: "a.pdf", solutionFileId: "b.pdf" }), exam()], removed: [{ exams: [exam({ fileId: "c.pdf" })] }] };
    expect([...examFileIds(ws as never)].sort()).toEqual(["a.pdf", "b.pdf", "c.pdf"]);
  });
});
