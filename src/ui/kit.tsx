import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { Course, Task } from "../../shared/types";
import { bucketOf, dueParts, fmtDue, joinDue, relDue } from "../lib/dates";
import { useStore } from "../store";
import { Critter, Icon, type IconName, type Mood } from "./Pixel";

export function Win({ title, icon, children, collapseId, onClose, right, color, className = "" }: {
  title: ReactNode; icon?: IconName; children: ReactNode; collapseId?: string; onClose?: () => void;
  right?: ReactNode; color?: string; className?: string;
}) {
  const id = useId();
  const collapsed = useStore((s) => (collapseId ? s.ws.prefs.collapsed[collapseId] : false));
  const update = useStore((s) => s.update);
  return (
    <section className={`win ${className}`} aria-labelledby={id} data-color={color}>
      <header className="win-title">
        {icon && <Icon name={icon} size={18} />}
        <h2 id={id}>{title}</h2>
        <span className="win-stripes" aria-hidden />
        {right}
        {collapseId && (
          <button
            className="win-ctl" aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand window" : "Collapse window"}
            onClick={() => update((d) => { d.prefs.collapsed[collapseId] = !collapsed; })}
          >{collapsed ? "□" : "_"}</button>
        )}
        {onClose && <button className="win-ctl" aria-label="Close" onClick={onClose}>×</button>}
      </header>
      {!collapsed && <div className="win-body">{children}</div>}
    </section>
  );
}

export function Btn({ icon, variant, children, className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: IconName; variant?: "primary" | "danger" | "ghost";
}) {
  return (
    <button type="button" {...rest} className={`btn ${variant ? `btn-${variant}` : ""} ${className}`}>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}

export function Dialog({ title, icon, onClose, children, wide }: {
  title: string; icon?: IconName; onClose: () => void; children: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || el.open) return;
    el.showModal();
    // Without this the browser focuses the × button, and typing a space would close the dialog.
    el.querySelector<HTMLElement>(".win-body input, .win-body textarea, .win-body select")?.focus();
  }, []);
  return (
    <dialog
      ref={ref} className={`dlg ${wide ? "dlg-wide" : ""}`}
      onCancel={(e) => { e.preventDefault(); if (e.target === e.currentTarget) onClose(); }}
      // Handled here so Escape closes only the top window when one dialog opens another.
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } }}
    >
      <Win title={title} icon={icon} onClose={onClose}>{children}</Win>
    </dialog>
  );
}

/** Used instead of window.confirm, which some embedded browsers silently answer with "no". */
export function ConfirmDialog({ title, action, onConfirm, onClose, children }: {
  title: string; action: string; onConfirm: () => void; onClose: () => void; children: ReactNode;
}) {
  return (
    <Dialog title={title} icon="trash" onClose={onClose}>
      <div className="stack">
        <p>{children}</p>
        <div className="row between">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="danger" icon="trash" onClick={() => { onConfirm(); onClose(); }}>{action}</Btn>
        </div>
      </div>
    </Dialog>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Empty({ mood = "normal", critter = "bunny", children }: { mood?: Mood; critter?: Course["critter"]; children: ReactNode }) {
  return (
    <div className="empty">
      <Critter kind={critter} mood={mood} size={56} full />
      <div>{children}</div>
    </div>
  );
}

export function CourseTag({ course }: { course?: Course }) {
  if (!course) return null;
  return (
    <a className="course-tag" data-color={course.color} href={`#/courses/${course.id}`} title={course.name}>
      <Critter kind={course.critter} size={16} />
      <span>{course.code || course.name}</span>
    </a>
  );
}

export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const segments = 10;
  const filled = max === 0 ? 0 : Math.round((value / max) * segments);
  return (
    <div className="meter" role="img" aria-label={`${label}: ${value} of ${max}`}>
      {Array.from({ length: segments }, (_, i) => <i key={i} className={i < filled ? "on" : ""} />)}
    </div>
  );
}

const num = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });

/** "8 / 10", "A", "8 / 10 · A" or "Complete". Null until Canvas has a published result. */
export function resultLabel(t: Pick<Task, "score" | "points" | "grade">): string | null {
  const pts = t.score === undefined ? "" : t.points ? `${num(t.score)} / ${num(t.points)}` : `${num(t.score)} p`;
  const sameAsScore = t.grade !== undefined && t.score !== undefined && Number(t.grade) === t.score;
  const grade = t.grade && !sameAsScore ? t.grade[0].toUpperCase() + t.grade.slice(1) : "";
  return [pts, grade].filter(Boolean).join(" · ") || null;
}

const KIND_LABEL: Record<Task["kind"], string> = {
  assignment: "Assignment", quiz: "Quiz", exam: "Exam", project: "Project",
  presentation: "Presentation", lab: "Lab", todo: "To-do",
};

export function TaskRow({ task, showCourse = true }: { task: Task; showCourse?: boolean }) {
  const course = useStore((s) => s.ws.courses.find((c) => c.id === task.courseId));
  const update = useStore((s) => s.update);
  const setToast = useStore((s) => s.setToast);
  const [editing, setEditing] = useState(false);
  const bucket = task.done ? null : bucketOf(task.due);
  const setDone = (done: boolean) => update((d) => {
    const t = d.tasks.find((x) => x.id === task.id);
    if (t) t.done = done;
  });
  const remove = () => {
    const at = useStore.getState().ws.tasks.findIndex((t) => t.id === task.id);
    update((d) => { d.tasks = d.tasks.filter((t) => t.id !== task.id); });
    setToast(`Deleted “${task.title}”.`, () => update((d) => { d.tasks.splice(Math.min(at, d.tasks.length), 0, task); }));
  };
  return (
    <li className={`task ${task.done ? "is-done" : ""} ${bucket === "Overdue" ? "is-late" : ""} ${bucket === "Today" ? "is-today" : ""}`}>
      <input
        type="checkbox" className="pix-check" checked={task.done} aria-label={`Mark ${task.title} done`}
        onChange={(e) => {
          const done = e.target.checked;
          setDone(done);
          // A ticked task leaves most lists at once, so it can be brought back.
          if (done) setToast(`Marked “${task.title}” done.`, () => setDone(false));
        }}
      />
      <div className="task-main">
        <div className="task-title">{task.title}</div>
        <div className="task-meta">
          {showCourse && <CourseTag course={course} />}
          <span className={`chip chip-${task.kind}`}>{KIND_LABEL[task.kind]}</span>
          {task.weight && <span className="chip">{task.weight}</span>}
          {resultLabel(task) && <span className="chip chip-score" title="Your result in Canvas">{resultLabel(task)}</span>}
          {task.source === "canvas" && <span className="chip chip-src">Canvas</span>}
          {task.source === "syllabus" && <span className="chip chip-src">Syllabus</span>}
        </div>
      </div>
      <div className="task-due">
        {task.due ? <><strong>{relDue(task.due)}</strong><span>{fmtDue(task.due)}</span></> : <span>No date</span>}
      </div>
      <div className="task-actions">
        {task.url && <a className="mini" href={task.url} target="_blank" rel="noreferrer noopener" aria-label={`Open ${task.title} in Canvas`}>↗</a>}
        {/* Canvas owns its assignments: a sync would undo edits, and deleted ones would come back. */}
        {task.canvasId === undefined && (
          <>
            <button className="mini" aria-label={`Edit ${task.title}`} title="Edit" onClick={() => setEditing(true)}>✎</button>
            <button className="mini" aria-label={`Delete ${task.title}`} title="Delete" onClick={remove}>×</button>
          </>
        )}
      </div>
      {editing && <EditTask task={task} onClose={() => setEditing(false)} />}
    </li>
  );
}

function EditTask({ task, onClose }: { task: Task; onClose: () => void }) {
  const update = useStore((s) => s.update);
  const [title, setTitle] = useState(task.title);
  const [courseId, setCourseId] = useState(task.courseId);
  const [kind, setKind] = useState(task.kind);
  const [weight, setWeight] = useState(task.weight ?? "");
  const [date, setDate] = useState(dueParts(task.due).date);
  const [time, setTime] = useState(dueParts(task.due).time);
  return (
    <Dialog title="Edit task" icon="tasks" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        update((d) => {
          const t = d.tasks.find((x) => x.id === task.id);
          if (!t) return;
          if (t.courseId !== courseId) t.lectureId = undefined;
          Object.assign(t, { title: title.trim(), courseId, kind, weight: weight.trim() || undefined, due: joinDue(date, time) });
        });
        onClose();
      }}>
        <Field label="Task"><input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <div className="form-grid">
          <Field label="Course"><CourseSelect value={courseId} onChange={setCourseId} /></Field>
          <Field label="Kind">
            <select value={kind} onChange={(e) => setKind(e.target.value as Task["kind"])}>
              {Object.entries(KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </Field>
          <Field label="Weight (optional)"><input value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="e.g. 10%" /></Field>
        </div>
        <div className="form-grid">
          <Field label="Due"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Time (optional)"><input type="time" value={time} disabled={!date} onChange={(e) => setTime(e.target.value)} /></Field>
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="primary" disabled={!title.trim()}>Save</Btn>
        </div>
      </form>
    </Dialog>
  );
}

export function CourseSelect({ value, onChange, allLabel, includeNew }: {
  value: string; onChange: (v: string) => void; allLabel?: string; includeNew?: boolean;
}) {
  const courses = useStore((s) => s.ws.courses);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {allLabel && <option value="">{allLabel}</option>}
      {includeNew && <option value="__new">New course from this syllabus</option>}
      {courses.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} ${c.name}` : c.name}</option>)}
    </select>
  );
}
