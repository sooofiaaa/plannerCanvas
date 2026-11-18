import { type InputHTMLAttributes, useId, useRef, useState } from "react";
import { courseTopics } from "../../shared/exams";
import { hasMath } from "../../shared/mathText";
import { useStore } from "../store";
import { MathText } from "../ui/MathText";
import { MathDialog } from "./MathDialog";

/** A question or answer box with a formula button and a preview of how the math will look. */
export function CardField({ label, value, onChange, rows, autoFocus }: {
  label: string; value: string; onChange: (v: string) => void; rows?: number; autoFocus?: boolean;
}) {
  const id = useId();
  const box = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [adding, setAdding] = useState(false);
  const shared = { id, ref: box, value, autoFocus, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value) };

  function insert(latex: string, block: boolean) {
    const mark = block ? "$$$" : "$$";
    const text = `${mark}${latex}${mark}`;
    const el = box.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + text + value.slice(end));
    setAdding(false);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + text.length, start + text.length); });
  }

  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className="card-field">
        {rows ? <textarea rows={rows} {...shared} /> : <input {...shared} />}
        <button type="button" className="tool" title="Insert math" aria-label={`Insert math in ${label}`} onClick={() => setAdding(true)}>∑</button>
      </div>
      {hasMath(value) && <div className="card-preview"><MathText text={value} /></div>}
      {adding && <MathDialog initial="" block={false} editing={false} onSave={insert} onRemove={() => undefined} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** A topic box that suggests the course's existing topics, from its old exams and cards. */
export function TopicInput({ courseId, value, onChange, ...rest }: {
  courseId: string; value: string; onChange: (v: string) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const exams = useStore((s) => s.ws.exams);
  const cards = useStore((s) => s.ws.cards);
  const id = useId();
  return (
    <>
      <input list={id} value={value} onChange={(e) => onChange(e.target.value)} maxLength={60} {...rest} />
      <datalist id={id}>{courseTopics(exams ?? [], courseId, cards).map((t) => <option key={t} value={t} />)}</datalist>
    </>
  );
}

