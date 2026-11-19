export type Source = "manual" | "canvas" | "syllabus" | "timeedit" | "demo";
export type CritterKey = "bunny" | "cat" | "bear" | "frog" | "chick" | "hamster";
export type ColorKey = "pink" | "teal" | "yellow" | "lilac" | "peach" | "mint";

export type SessionKind = "lecture" | "seminar" | "lab" | "exercise" | "exam" | "other";
export type TaskKind = "assignment" | "quiz" | "exam" | "project" | "presentation" | "lab" | "todo";

export interface Person { name: string; email?: string; role?: string }
export interface Reading { title: string; author?: string; required: boolean; chapters?: string; done?: boolean }
export interface GradeComponent { name: string; weight?: string; notes?: string }
export interface Grading { scale?: string; components: GradeComponent[]; passRequirements: string[] }
export interface Policy { title: string; summary: string }

export interface Course {
  id: string;
  code: string;
  name: string;
  term?: string;
  credits?: string;
  color: ColorKey;
  critter: CritterKey;
  source: Source;
  canvasId?: number;
  description?: string;
  officeHours?: string;
  instructors: Person[];
  grading: Grading;
  readings: Reading[];
  policies: Policy[];
  syllabusFile?: string;
  syllabusImportedAt?: string;
  /** The final grade once the course is over. Absent while it's still running. */
  finalGrade?: FinalGrade;
}

/** A–F as at KTH. F also stands for a course that was never completed. P is pass/fail and isn't averaged. */
export type FinalGrade = "A" | "B" | "C" | "D" | "E" | "F" | "P";

/** A finished course added only for the grade average, never shown on the desk. */
export interface PastCourse { id: string; code: string; name: string; credits?: string; finalGrade?: FinalGrade }

export interface Lecture {
  id: string;
  courseId: string;
  title: string;
  kind: SessionKind;
  date?: string; // YYYY-MM-DD
  time?: string;
  location?: string;
  readings: string[];
  source: Source;
  /** Set when the class comes from (or was matched to) an event in the TimeEdit calendar. */
  timeEditUid?: string;
}

export interface Task {
  id: string;
  courseId: string;
  lectureId?: string;
  title: string;
  kind: TaskKind;
  /** YYYY-MM-DD for a date-only deadline, otherwise a full ISO timestamp. */
  due?: string;
  done: boolean;
  weight?: string;
  description?: string;
  url?: string;
  source: Source;
  canvasId?: number;
  /** From Canvas: what the assignment is worth, and your result once it's graded and published. */
  points?: number;
  score?: number;
  grade?: string;
  gradedAt?: string;
  feedback?: Feedback[];
}

/** A comment on your submission, usually from a teacher or TA. */
export interface Feedback { author?: string; comment: string; at: string }

export interface Announcement {
  id: string;
  courseId: string;
  title: string;
  body: string;
  postedAt: string;
  url?: string;
  author?: string;
  read: boolean;
  canvasId?: number;
}

export interface Note {
  id: string;
  courseId: string;
  lectureId?: string;
  title: string;
  html: string;
  createdAt: string;
  updatedAt: string;
}

export type Grade = "again" | "hard" | "good" | "easy";

export interface Card {
  id: string;
  courseId: string;
  lectureId?: string;
  noteId?: string;
  front: string;
  back: string;
  /** The part of the course it tests, shared with old exam questions so both can be practised by topic. */
  topic?: string;
  /** YYYY-MM-DD the card is next due. */
  due: string;
  intervalDays: number;
  ease: number;
  reps: number;
  lapses: number;
  createdAt: string;
  /** How you rated it the last time you practised it, in either practice mode. Absent until then. */
  lastGrade?: Grade;
  lastPracticed?: string;
  gradeCounts?: Partial<Record<Grade, number>>;
}

/** How a question went in a practice run. Unmarked questions aren't counted. */
export type Mark = "right" | "partly" | "wrong";

export interface ExamQuestion {
  id: string;
  /** As numbered on the exam, e.g. "3b". */
  label: string;
  /** A few words on what it asks, so you can find it without the paper. */
  summary?: string;
  /** The part of the course it tests. Exams of one course share topic names, which is what the overview groups by. */
  topic: string;
  points?: number;
  /** The final answer from the answer sheet, with $$math$$, so a run can be checked question by question. */
  answer?: string;
}

/** One practice run. The timer survives a reload: elapsed = elapsedMs + (now − runningSince). */
export interface ExamAttempt {
  id: string;
  startedAt: string;
  finishedAt?: string;
  /** Absent for an untimed run. */
  limitMinutes?: number;
  elapsedMs: number;
  /** Set while the timer runs, cleared while paused. */
  runningSince?: string;
  marks: Record<string, Mark>;
}

/** An old exam for practice. The file itself lives in .data/exams, not in the workspace. */
export interface Exam {
  id: string;
  courseId: string;
  title: string;
  /** YYYY-MM-DD the exam was given, if known. */
  date?: string;
  durationMinutes?: number;
  fileId?: string;
  fileName?: string;
  /** The answer sheet or worked solutions, stored like the exam file. */
  solutionFileId?: string;
  solutionFileName?: string;
  questions: ExamQuestion[];
  attempts: ExamAttempt[];
  createdAt: string;
}

/** A course the student took off their desk, with everything that belonged to it, so it can be restored. */
export interface RemovedCourse {
  course: Course;
  removedAt: string;
  lectures: Lecture[];
  tasks: Task[];
  announcements: Announcement[];
  notes: Note[];
  cards: Card[];
  /** Absent in courses removed before the exam room existed. */
  exams?: Exam[];
}

export type Wallpaper = "strawberry" | "mint" | "lemon" | "lilac";

export interface Workspace {
  version: 1;
  /** True while the workspace still holds the sample data. */
  demo: boolean;
  courses: Course[];
  lectures: Lecture[];
  tasks: Task[];
  announcements: Announcement[];
  notes: Note[];
  cards: Card[];
  /** Absent in workspaces saved before courses could be removed. */
  removed?: RemovedCourse[];
  /** Old exams for practice. Absent in workspaces saved before the exam room existed. */
  exams?: Exam[];
  /** Absent in workspaces saved before grades were added. */
  pastCourses?: PastCourse[];
  /** Course ids the student hid on the Grades page. Hidden courses aren't averaged. */
  gradesHidden?: string[];
  prefs: {
    wallpaper: Wallpaper;
    collapsed: Record<string, boolean>;
    /** Courses whose cards are hidden in the All cards list. Absent in older workspaces. */
    hiddenCardCourses?: string[];
  };
  lastSyncAt?: string;
}

export function emptyWorkspace(): Workspace {
  return {
    version: 1,
    demo: false,
    courses: [],
    lectures: [],
    tasks: [],
    announcements: [],
    notes: [],
    cards: [],
    prefs: { wallpaper: "strawberry", collapsed: {} },
  };
}

/* Canvas sync payload, already normalised by the server. */
export interface CanvasCourse { canvasId: number; code: string; name: string; term?: string; teachers: string[] }
export interface CanvasAssignment {
  canvasId: number;
  courseCanvasId: number;
  title: string;
  due?: string;
  description?: string;
  url?: string;
  points?: number;
  submitted: boolean;
  /** Absent until the result is published in Canvas. */
  score?: number;
  grade?: string;
  gradedAt?: string;
  comments?: Feedback[];
}

/** A file in a Canvas course. Listed live, never stored in the workspace. */
export interface CanvasFile {
  id: number;
  name: string;
  size: number;
  contentType: string;
  updatedAt?: string;
  /** False when the teacher has locked it, e.g. until a date. */
  available: boolean;
  /** Where in the course it's linked: a module's name, a page's title, "Course overview" or "Syllabus". */
  module?: string;
  /** The page it's linked from, when that page sits in the module above. */
  page?: string;
}

/** A course's file list. The server remembers it for a while, so it says when it was fetched. */
export interface CourseFiles { files: CanvasFile[]; modules: string[]; fetchedAt: string }
/** A file list younger than this is used without asking Canvas again. */
export const FILES_FRESH_MS = 10 * 60 * 1000;
export interface CanvasAnnouncement {
  canvasId: number;
  courseCanvasId: number;
  title: string;
  body: string;
  postedAt: string;
  url?: string;
  author?: string;
}
export interface CanvasSyncPayload {
  courses: CanvasCourse[];
  assignments: CanvasAssignment[];
  announcements: CanvasAnnouncement[];
  /** Per-course problems that did not stop the sync as a whole. */
  warnings: string[];
}

export interface ConnectionStatus {
  canvas: { connected: boolean; domain?: string; userName?: string };
  ai: { configured: boolean; model: string; cardsModel?: string };
  timeedit: { connected: boolean; host?: string };
}
