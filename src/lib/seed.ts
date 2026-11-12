import { addDays, localDay } from "../../shared/srs";
import type { Card, Course, Lecture, Note, Task, Workspace } from "../../shared/types";
import { emptyWorkspace } from "../../shared/types";

/** Fictional sample courses, dated relative to today so the desktop always looks alive. */
export function sampleWorkspace(): Workspace {
  const now = new Date();
  const day0 = localDay(now);
  const d = (n: number) => addDays(day0, n);
  const at = (n: number, h: number, m = 0) => {
    const [y, mo, da] = d(n).split("-").map(Number);
    return new Date(y, mo - 1, da, h, m).toISOString();
  };
  const iso = now.toISOString();

  const course = (c: Partial<Course> & Pick<Course, "id" | "code" | "name" | "color" | "critter">): Course => ({
    source: "demo", term: "Autumn term", instructors: [],
    grading: { components: [], passRequirements: [] }, readings: [], policies: [], ...c,
  });

  const courses: Course[] = [
    course({
      id: "c1", code: "MAT1042", name: "Linear Algebra", color: "pink", critter: "bunny", credits: "7.5 credits",
      description: "Vectors, matrices, linear maps and eigenvalues, with an emphasis on geometric intuition.",
      officeHours: "Thursdays 13:00–15:00, Room B214",
      instructors: [{ name: "Dr. Ines Holmgren", email: "i.holmgren@example.edu", role: "Examiner" }, { name: "Tomas Vik", role: "Teaching assistant" }],
      grading: {
        scale: "A–F",
        components: [
          { name: "Written exam", weight: "70%" },
          { name: "Problem sets", weight: "20%", notes: "Best 4 of 5 count" },
          { name: "Seminar participation", weight: "10%" },
        ],
        passRequirements: ["At least 50% on the written exam", "Attend at least 3 of 4 seminars"],
      },
      readings: [
        { title: "Linear Algebra and Its Applications", author: "D. Lay", required: true, chapters: "Ch. 1–5", done: true },
        { title: "Essence of Matrices (lecture compendium)", required: true },
        { title: "Introduction to Linear Algebra", author: "G. Strang", required: false },
      ],
      policies: [{ title: "Late problem sets", summary: "Accepted up to 48 hours late for half credit." }],
      syllabusFile: "MAT1042-course-memo.pdf",
      syllabusImportedAt: iso,
    }),
    course({
      id: "c2", code: "PSY2210", name: "Cognitive Psychology", color: "teal", critter: "cat", credits: "7.5 credits",
      description: "How people perceive, remember, decide and reason.",
      instructors: [{ name: "Prof. Amara Lindqvist", email: "a.lindqvist@example.edu", role: "Course lead" }],
      grading: {
        scale: "Pass / Pass with distinction / Fail",
        components: [{ name: "Take-home essay", weight: "40%" }, { name: "Final exam", weight: "60%" }],
        passRequirements: [],
      },
      readings: [{ title: "Cognition", author: "Reisberg", required: true, chapters: "Ch. 3–9" }],
      syllabusFile: "PSY2210-kurs-pm.docx",
      syllabusImportedAt: iso,
    }),
    course({
      id: "c3", code: "CS2080", name: "Data Structures", color: "yellow", critter: "frog", credits: "6 credits",
      description: "Lists, trees, hash tables, graphs, and how to reason about their cost.",
      instructors: [{ name: "Dr. Jonas Ek", role: "Lecturer" }],
      grading: { scale: "A–F", components: [{ name: "Labs", weight: "50%" }, { name: "Exam", weight: "50%" }], passRequirements: ["All labs must be approved"] },
    }),
    course({ id: "c4", code: "HIS1130", name: "Nordic History", color: "lilac", critter: "bear", credits: "7.5 credits" }),
  ];

  const lec = (id: string, courseId: string, title: string, n: number, kind: Lecture["kind"] = "lecture", time = "10:15–12:00", readings: string[] = [], location = "Hall A"): Lecture => ({
    id, courseId, title, kind, date: d(n), time, location, readings, source: "demo",
  });
  const lectures: Lecture[] = [
    lec("l1", "c1", "F7: Eigenvalues and eigenvectors", -2, "lecture", "10:15–12:00", ["Lay 5.1–5.2"]),
    lec("l2", "c1", "F8: Diagonalization", 1, "lecture", "10:15–12:00", ["Lay 5.3"]),
    lec("l3", "c1", "Seminar 3: Applications", 3, "seminar", "13:15–15:00", [], "Room C12"),
    lec("l4", "c1", "Written exam", 26, "exam", "08:00–13:00", [], "Exam hall 2"),
    lec("l5", "c2", "Working memory", -1, "lecture", "13:15–15:00", ["Reisberg ch. 6"]),
    lec("l6", "c2", "Attention and perception", 2, "lecture", "13:15–15:00", ["Reisberg ch. 4"]),
    lec("l7", "c3", "Hash tables", 0, "lecture", "15:15–17:00", [], "Lab building"),
    lec("l8", "c3", "Lab 3 help session", 4, "lab", "10:15–12:00", [], "Lab building"),
  ];

  const task = (id: string, courseId: string, title: string, kind: Task["kind"], due: string | undefined, extra: Partial<Task> = {}): Task => ({
    id, courseId, title, kind, due, done: false, source: "demo", ...extra,
  });
  const tasks: Task[] = [
    task("t1", "c3", "Lab 3: Hash map implementation", "lab", at(0, 23, 59), { weight: "12%" }),
    task("t2", "c1", "Problem set 4", "assignment", at(2, 17), { weight: "5%", lectureId: "l1" }),
    task("t3", "c2", "Read Reisberg ch. 4 before lecture", "todo", d(1), { lectureId: "l6", source: "manual" }),
    task("t4", "c2", "Take-home essay: false memories", "assignment", at(6, 23, 59), { weight: "40%" }),
    task("t5", "c4", "Source analysis draft", "assignment", d(5)),
    task("t6", "c3", "Quiz: Trees", "quiz", at(9, 12), { weight: "5%" }),
    task("t7", "c1", "Written exam", "exam", at(26, 8), { weight: "70%" }),
    task("t8", "c1", "Problem set 3", "assignment", at(-5, 17), { done: true, weight: "5%" }),
    task("t9", "c3", "Pick lab partner for final project", "todo", undefined, { source: "manual" }),
  ];

  const announcements = [
    { id: "a1", courseId: "c3", title: "Lab 3 clarification", body: "You may use the standard library's array type, but the hashing has to be your own.\n\nThe help session on Friday is in the lab building as usual.", postedAt: at(0, 9, 12), author: "Dr. Jonas Ek", read: false },
    { id: "a2", courseId: "c1", title: "Seminar groups posted", body: "Seminar groups for the applications seminar are now up. Please bring one worked example.", postedAt: at(-1, 16, 40), author: "Tomas Vik", read: false },
    { id: "a3", courseId: "c2", title: "Essay prompt updated", body: "I have clarified the word limit: 2,000 words, excluding references.", postedAt: at(-3, 11), author: "Prof. Amara Lindqvist", read: true },
  ];

  const notes: Note[] = [{
    id: "n1", courseId: "c1", lectureId: "l1", title: "Eigenvalues and eigenvectors",
    html: "<h2>The big idea</h2><p>An <strong>eigenvector</strong> of A only gets scaled by A. It keeps its direction: Av = λv.</p><h2>How to find them</h2><ol><li><p>Solve det(A − λI) = 0 for λ.</p></li><li><p>For each λ, solve (A − λI)v = 0.</p></li></ol><blockquote><p>Exam tip: the trace equals the sum of the eigenvalues. It's a quick way to check your answer.</p></blockquote>",
    createdAt: iso, updatedAt: iso,
  }, {
    id: "n2", courseId: "c2", lectureId: "l5", title: "Working memory",
    html: "<p>Baddeley's model has a <strong>central executive</strong>, a phonological loop, and a visuospatial sketchpad.</p><ul><li><p>Capacity is limited, and chunking helps.</p></li></ul>",
    createdAt: iso, updatedAt: iso,
  }];

  const card = (id: string, courseId: string, front: string, back: string, due: string, lectureId?: string): Card => ({
    id, courseId, lectureId, noteId: undefined, front, back, due, intervalDays: 1, ease: 2.5, reps: 1, lapses: 0, createdAt: iso,
  });
  const cards: Card[] = [
    card("f1", "c1", "What makes v an eigenvector of A?", "Av = λv for some scalar λ, with v ≠ 0.", d(0), "l1"),
    card("f2", "c1", "How do you find the eigenvalues of A?", "Solve the characteristic equation det(A − λI) = 0.", d(0), "l1"),
    card("f3", "c1", "What does the trace of A equal?", "The sum of its eigenvalues.", d(-1), "l1"),
    card("f4", "c2", "Name the parts of Baddeley's working memory model.", "Central executive, phonological loop, visuospatial sketchpad, episodic buffer.", d(0), "l5"),
    card("f5", "c2", "What is chunking?", "Grouping items into larger meaningful units to fit more into working memory.", d(2), "l5"),
    card("f6", "c3", "Average lookup cost of a hash table?", "O(1), assuming a good hash function and a bounded load factor.", d(0), "l7"),
  ];

  return { ...emptyWorkspace(), demo: true, courses, lectures, tasks, announcements, notes, cards };
}
