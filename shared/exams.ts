import { normalize } from "./merge";
import type { Card, Exam, ExamAttempt, Mark, Workspace } from "./types";

/** Topics are compared loosely, so "Eigenvalues" and "eigenvalues " are the same one. */
export const sameTopic = (a: string | undefined, b: string | undefined) => !!a?.trim() && !!b?.trim() && normalize(a) === normalize(b);

/** Partly right counts as half. */
export const MARK_VALUE: Record<Mark, number> = { right: 1, partly: 0.5, wrong: 0 };

export function elapsedMs(a: Pick<ExamAttempt, "elapsedMs" | "runningSince">, now = Date.now()): number {
  return a.elapsedMs + (a.runningSince ? Math.max(0, now - Date.parse(a.runningSince)) : 0);
}

export interface Score {
  /** 0–1, or null when nothing is marked. */
  ratio: number | null;
  marked: number;
  /** Points scored and possible over the marked questions, when every marked question has points. */
  points?: { got: number; of: number };
}

/** Weighted by points when the exam has them, so a 10-point question counts more than a 2-point one. */
export function attemptScore(exam: Pick<Exam, "questions">, attempt: Pick<ExamAttempt, "marks">): Score {
  const marked = exam.questions.filter((q) => attempt.marks[q.id]);
  if (marked.length === 0) return { ratio: null, marked: 0 };
  const byPoints = marked.every((q) => q.points && q.points > 0);
  const weight = (q: (typeof marked)[number]) => (byPoints ? q.points! : 1);
  const got = marked.reduce((sum, q) => sum + weight(q) * MARK_VALUE[attempt.marks[q.id]], 0);
  const of = marked.reduce((sum, q) => sum + weight(q), 0);
  return { ratio: got / of, marked: marked.length, points: byPoints ? { got, of } : undefined };
}

export interface TopicStat {
  topic: string;
  right: number;
  partly: number;
  wrong: number;
  answered: number;
  /** 0–1, partly counting as half. */
  score: number;
  /** How the most recent answers went compared with the earlier ones, once there are a few of each. */
  trend?: "better" | "worse";
}

/**
 * Groups every marked answer by topic, hardest first. Topics are compared loosely, so
 * "Eigenvalues" and "eigenvalues" are one topic. Ties go to the topic with more answers.
 */
export function topicStats(exams: Exam[]): TopicStat[] {
  const groups = new Map<string, { topic: string; answers: { at: string; mark: Mark }[] }>();
  for (const exam of exams) {
    for (const attempt of exam.attempts) {
      for (const q of exam.questions) {
        const mark = attempt.marks[q.id];
        if (!mark) continue;
        const name = q.topic.trim() || "No topic";
        const key = normalize(name) || "no topic";
        const g = groups.get(key) ?? { topic: name, answers: [] };
        g.answers.push({ at: attempt.finishedAt ?? attempt.startedAt, mark });
        groups.set(key, g);
      }
    }
  }
  const stats = [...groups.values()].map(({ topic, answers }): TopicStat => {
    const count = (m: Mark) => answers.filter((a) => a.mark === m).length;
    const avg = (list: typeof answers) => list.reduce((s, a) => s + MARK_VALUE[a.mark], 0) / list.length;
    const stat: TopicStat = {
      topic, right: count("right"), partly: count("partly"), wrong: count("wrong"),
      answered: answers.length, score: avg(answers),
    };
    if (answers.length >= 6) {
      const sorted = [...answers].sort((a, b) => a.at.localeCompare(b.at));
      const half = Math.floor(sorted.length / 2);
      const diff = avg(sorted.slice(half)) - avg(sorted.slice(0, half));
      if (diff >= 0.2) stat.trend = "better";
      else if (diff <= -0.2) stat.trend = "worse";
    }
    return stat;
  });
  return stats.sort((a, b) => a.score - b.score || b.answered - a.answered);
}

/**
 * Topic names already used in a course, by its old exams and its flashcards, so new exams and
 * cards can reuse them and everything stays grouped.
 */
export function courseTopics(exams: Exam[], courseId: string, cards: Card[] = []): string[] {
  const seen = new Map<string, string>();
  const names = [
    ...exams.filter((e) => e.courseId === courseId).flatMap((e) => e.questions.map((q) => q.topic)),
    ...cards.filter((c) => c.courseId === courseId).map((c) => c.topic ?? ""),
  ];
  for (const name of names) {
    const t = name.trim();
    if (t && !seen.has(normalize(t))) seen.set(normalize(t), t);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/** A course's card topics with how many cards each has, most cards first. */
export function cardTopics(cards: Card[]): { topic: string; count: number }[] {
  const groups = new Map<string, { topic: string; count: number }>();
  for (const c of cards) {
    const t = c.topic?.trim();
    if (!t) continue;
    const g = groups.get(normalize(t)) ?? { topic: t, count: 0 };
    g.count++;
    groups.set(normalize(t), g);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic));
}

/** "1:05:09" or "45:09". */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}

/** Every exam file the workspace still uses, including those of removed courses. */
export function examFileIds(ws: Partial<Pick<Workspace, "exams" | "removed">>): Set<string> {
  const exams = [...(ws.exams ?? []), ...(ws.removed ?? []).flatMap((r) => r.exams ?? [])];
  return new Set(exams.flatMap((e) => [e.fileId, e.solutionFileId]).filter((id): id is string => !!id));
}
