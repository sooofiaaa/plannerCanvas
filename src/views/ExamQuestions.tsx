import { useId, useState } from "react";
import type { ExamQuestion } from "../../shared/types";
import { hasMath } from "../../shared/mathText";
import { uid } from "../store";
import { MathText } from "../ui/MathText";
import { Btn } from "../ui/kit";

/** Next label after the last one: "3" → "4", "3b" → "3c", anything else → count + 1. */
function nextLabel(list: ExamQuestion[]): string {
  const last = list.at(-1)?.label ?? "";
  const n = last.match(/^(\d+)$/);
  if (n) return String(Number(n[1]) + 1);
  const sub = last.match(/^(\d+)([a-y])$/i);
  if (sub) return `${sub[1]}${String.fromCharCode(sub[2].charCodeAt(0) + 1)}`;
  return String(list.length + 1);
}

/** Editable list of an exam's questions. Topics suggest the course's existing ones, so the overview stays grouped. */
export function QuestionsEditor({ questions, topics, onChange }: {
  questions: ExamQuestion[]; topics: string[]; onChange: (list: ExamQuestion[]) => void;
}) {
  const listId = useId();
  const [many, setMany] = useState("");
  const set = (i: number, patch: Partial<ExamQuestion>) => onChange(questions.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const add = (count: number) => {
    const next = [...questions];
    for (let i = 0; i < count; i++) next.push({ id: uid(), label: nextLabel(next), topic: "" });
    onChange(next);
  };
  const allTopics = [...new Set([...topics, ...questions.map((q) => q.topic.trim()).filter(Boolean)])].sort((a, b) => a.localeCompare(b));

  return (
    <div className="stack">
      <datalist id={listId}>{allTopics.map((t) => <option key={t} value={t} />)}</datalist>
      {questions.length > 0 && (
        <ul className="q-edit">
          {questions.map((q, i) => (
            <li key={q.id} className="q-edit-row">
              <input className="q-label" value={q.label} aria-label="Question number" onChange={(e) => set(i, { label: e.target.value })} />
              <input
                className="q-topic" value={q.topic} list={listId} placeholder="Topic, e.g. Eigenvalues" aria-label={`Topic of question ${q.label}`}
                onChange={(e) => set(i, { topic: e.target.value })}
              />
              <input
                className="q-points" value={q.points ?? ""} inputMode="decimal" placeholder="p" aria-label={`Points for question ${q.label}`}
                onChange={(e) => { const v = Number(e.target.value.replace(",", ".")); set(i, { points: e.target.value && v > 0 ? v : undefined }); }}
              />
              <button type="button" className="mini" aria-label={`Remove question ${q.label}`} onClick={() => onChange(questions.filter((_, j) => j !== i))}>×</button>
              <input
                className="q-summary" value={q.summary ?? ""} placeholder="What it asks (optional)" aria-label={`What question ${q.label} asks`}
                onChange={(e) => set(i, { summary: e.target.value || undefined })}
              />
              <input
                className="q-answer-input" value={q.answer ?? ""} placeholder="Answer from the answer sheet (optional)" aria-label={`Answer to question ${q.label}`}
                onChange={(e) => set(i, { answer: e.target.value || undefined })}
              />
              {(hasMath(q.summary ?? "") || hasMath(q.answer ?? "")) && (
                <div className="q-preview small">
                  {q.summary && <div><MathText text={q.summary} /></div>}
                  {q.answer && <div>Answer: <MathText text={q.answer} /></div>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="small muted">Write math between double dollar signs, like $$x^2$$.</p>
      <div className="row">
        <Btn icon="plus" onClick={() => add(1)}>Add question</Btn>
        <span className="row small" style={{ gap: 6 }}>
          or add
          <input
            value={many} onChange={(e) => setMany(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric"
            aria-label="Number of questions to add" style={{ width: 52 }} placeholder="6"
          />
          <Btn disabled={!Number(many)} onClick={() => { add(Math.min(60, Number(many))); setMany(""); }}>questions</Btn>
        </span>
      </div>
    </div>
  );
}
