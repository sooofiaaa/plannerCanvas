import { useState } from "react";
import type { CanvasFile } from "../../shared/types";
import { fmtDay, localDay } from "../lib/dates";
import { Btn } from "../ui/kit";
import { fetchedAgo, READABLE, useCourseFiles } from "./CanvasFiles";

/** A file for the exam room: uploaded from this computer, or taken from the course's Canvas. */
export type ExamSource =
  | { kind: "upload"; file: File }
  | { kind: "canvas"; courseCanvasId: number; id: number; name: string };

export const sourceName = (s: ExamSource) => (s.kind === "upload" ? s.file.name : s.name);

/** The server downloads a Canvas file itself, so only its ids are sent. */
export function appendSource(form: FormData, field: string, s: ExamSource) {
  form.append(field, s.kind === "upload" ? s.file : `canvas:${s.courseCanvasId}:${s.id}`);
}

const LOOKS_LIKE = {
  notes: /f[öo]rel[äa]sning|lecture|slides|bilder|anteckning|notes|kompendi|\bf\d+\b|\bl\d+\b/i,
  exam: /tent|exam|omtenta|kontrollskrivning|\bks\d|prov|quiz/i,
  answers: /l[öo]sning|solution|svar|facit|answer|\bls\b/i,
};

/**
 * Picks one of the course's Canvas files, wherever the course keeps it. Files whose names look like
 * what's wanted (an exam, or its solutions) come first.
 */
export function CanvasFilePicker({ courseCanvasId, want, onPick, onCancel }: {
  courseCanvasId: number; want: "exam" | "answers" | "notes"; onPick: (s: ExamSource) => void; onCancel: () => void;
}) {
  const { state, refresh } = useCourseFiles(courseCanvasId);
  const [query, setQuery] = useState("");

  const title = { exam: "Choose the exam from Canvas", answers: "Choose the answer sheet from Canvas", notes: "Choose slides or notes from Canvas" }[want];
  let body;
  if (state.name === "loading") body = <p className="muted" role="status">Fetching files from Canvas…</p>;
  else if (state.name === "error") body = <div className="err" role="alert">{state.message}</div>;
  else {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const where = (f: CanvasFile) => [f.module, f.page].filter(Boolean).join(" › ");
    const usable = state.files.filter((f) => READABLE.test(f.name) && f.available);
    // The name counts more than the module or page it's in, and solutions in a module of old exams aren't the exam.
    const score = (f: CanvasFile) => {
      if (want === "exam" && LOOKS_LIKE.answers.test(f.name)) return 0;
      return LOOKS_LIKE[want].test(f.name) ? 2 : LOOKS_LIKE[want].test(where(f)) ? 1 : 0;
    };
    const likely = (f: CanvasFile) => score(f) === 2;
    const shown = usable
      .filter((f) => words.every((w) => `${f.name} ${where(f)}`.toLowerCase().includes(w)))
      .sort((a, b) => score(b) - score(a) || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
    body = (
      <>
        <div className="row between small muted">
          <span role="status">{state.checking ? "Checking Canvas for new files…" : `Listed ${fetchedAgo(state.fetchedAt)}`}</span>
          <button type="button" className="linkish small" onClick={refresh} disabled={state.checking}>Refresh</button>
        </div>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, module or page" aria-label="Search files" autoFocus />
        {shown.length === 0 ? (
          <p className="muted small">{usable.length === 0 ? "This course has no PDFs or Word files in Canvas that Burrow can reach." : "No file matches that search."}</p>
        ) : (
          <ul className="pick-list">
            {shown.map((f) => (
              <li key={f.id}>
                <button type="button" className="pick-row" onClick={() => onPick({ kind: "canvas", courseCanvasId, id: f.id, name: f.name })}>
                  <strong>{f.name}</strong>
                  <span className="small muted">{[likely(f) && { exam: "looks like an exam", answers: "looks like solutions", notes: "looks like slides or notes" }[want], where(f), f.updatedAt && fmtDay(localDay(new Date(f.updatedAt)))].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  return (
    <div className="stack picker">
      <div className="row between">
        <strong>{title}</strong>
        <Btn onClick={onCancel}>Back</Btn>
      </div>
      {body}
    </div>
  );
}
