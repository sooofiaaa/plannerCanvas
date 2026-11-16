import { z } from "zod";

/** What Claude fills in when it reads an old exam. No nullable fields, so it stays inside the API's schema limits. */
export const ExamDraftSchema = z.object({
  title: z.string().describe("A short name for the exam, e.g. \"Tentamen 2025-01-14\" or \"Omtenta juni 2024\"."),
  date: z.string().describe("The date the exam was given as YYYY-MM-DD, or an empty string if it isn't stated."),
  durationMinutes: z.number().describe("The writing time in minutes, or 0 if it isn't stated."),
  questions: z.array(z.object({
    label: z.string().describe("The question's number as printed, e.g. \"3\" or \"3b\"."),
    summary: z.string().describe("At most about 12 words on what the question asks, in the exam's language. Math in $$LaTeX$$."),
    topic: z.string().describe("The part of the course it tests, in 1 to 4 words."),
    points: z.number().describe("The points it's worth, or 0 if not stated."),
    answer: z.string().describe("The final answer from the answer sheet, short, with math in $$LaTeX$$. Empty if there's no answer sheet or it has no answer for this question."),
  })),
  warnings: z.array(z.string()).describe("Anything the student should check, e.g. pages that couldn't be read. Empty if none."),
});

export type ExamDraftWire = z.infer<typeof ExamDraftSchema>;

export interface ExamDraftQuestion { label: string; summary?: string; topic: string; points?: number; answer?: string }
export interface ExamDraft { title: string; date?: string; durationMinutes?: number; questions: ExamDraftQuestion[] }

/** What Claude fills in when an answer sheet is added to an exam that already has its questions. */
export const AnswersSchema = z.object({
  answers: z.array(z.object({
    label: z.string().describe("The question's label, exactly as given in the list."),
    answer: z.string().describe("The final answer, short, with math in $$LaTeX$$."),
  })),
  warnings: z.array(z.string()).describe("Anything the student should check. Empty if none."),
});

export interface StoredFile { fileId: string; fileName: string }

/** What the server returns after storing an uploaded exam (and answer sheet). draft is null without a Claude key. */
export interface ExamReadResult extends StoredFile { solutions?: StoredFile; draft: ExamDraft | null; warnings: string[] }

/** After adding an answer sheet to a saved exam. answers is empty without a Claude key. */
export interface SolutionsResult extends StoredFile { answers: { label: string; answer: string }[]; warnings: string[] }

const MAX_ANSWER = 600;
export const cleanAnswer = (a: string) => a.trim().slice(0, MAX_ANSWER) || undefined;

const MAX_QUESTIONS = 100;

/** Trims Claude's answer and drops anything unusable, so the review screen starts clean. */
export function cleanExamDraft(raw: ExamDraftWire): ExamDraft {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw.date.trim()) ? raw.date.trim() : undefined;
  const minutes = Math.round(raw.durationMinutes);
  return {
    title: raw.title.trim().slice(0, 120),
    date,
    durationMinutes: minutes > 0 && minutes <= 24 * 60 ? minutes : undefined,
    questions: raw.questions
      .map((q) => ({
        label: q.label.trim().slice(0, 20),
        summary: q.summary.trim().slice(0, 200) || undefined,
        topic: q.topic.trim().slice(0, 60),
        points: q.points > 0 && q.points <= 1000 ? q.points : undefined,
        answer: cleanAnswer(q.answer),
      }))
      .filter((q) => q.label)
      .slice(0, MAX_QUESTIONS),
  };
}
