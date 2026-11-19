import { useEffect, useRef, useState, type DragEvent } from "react";
import type { ExamDraft, ExamReadResult, SolutionsResult, StoredFile } from "../../shared/examDraft";
import { attemptScore, clock, courseTopics, elapsedMs, sameTopic, topicStats, type TopicStat } from "../../shared/exams";
import type { Course, Exam, ExamAttempt, ExamQuestion, Mark } from "../../shared/types";
import { fmtDay, localDay } from "../lib/dates";
import { api, go, uid, useStore } from "../store";
import { MathText } from "../ui/MathText";
import { Critter, Icon } from "../ui/Pixel";
import { Btn, ConfirmDialog, CourseSelect, CourseTag, Dialog, Empty, Field, Win } from "../ui/kit";
import { appendSource, CanvasFilePicker, sourceName, type ExamSource } from "./CanvasFilePicker";
import { CardsFromFile } from "./CardsFromFile";
import { topicPracticeHref } from "./CardsView";
import { QuestionsEditor } from "./ExamQuestions";

const pct = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);
const openAttempt = (exam: Exam) => exam.attempts.find((a) => !a.finishedAt);
const finished = (exam: Exam) => exam.attempts.filter((a) => a.finishedAt);

/** The stored exam file as an object URL. Fetched with the Burrow header, since the API rejects plain links. */
function useExamFile(fileId?: string): { url?: string; error?: string } {
  const [state, setState] = useState<{ url?: string; error?: string }>({});
  useEffect(() => {
    if (!fileId) return;
    let url: string | undefined;
    let cancelled = false;
    fetch(`/api/exams/files/${encodeURIComponent(fileId)}`, { headers: { "x-burrow": "1" } })
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Couldn't open the exam file.");
        url = URL.createObjectURL(await res.blob());
        if (!cancelled) setState({ url });
      })
      .catch((err: Error) => { if (!cancelled) setState({ error: err.message }); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [fileId]);
  return state;
}

const viewable = (fileId?: string) => !!fileId && !fileId.endsWith(".docx");

/* ---------- Exam room ---------- */

/**
 * Each topic links to the course's flashcards on it, or offers to make some, so a weak topic
 * can be practised straight away.
 */
function TopicRows({ stats, courseId }: { stats: TopicStat[]; courseId: string }) {
  const cards = useStore((s) => s.ws.cards);
  const [making, setMaking] = useState<string | null>(null);
  return (
    <>
    {making && <CardsFromFile courseId={courseId} focus={making} onClose={() => setMaking(null)} />}
    <ul>
      {stats.map((s, i) => {
        const count = cards.filter((c) => c.courseId === courseId && sameTopic(c.topic, s.topic)).length;
        return (
        <li key={s.topic} className="topic-row">
          <div className="topic-name">
            <strong>{s.topic}</strong>
            {i < 3 && s.score < 0.6 && <span className="chip chip-exam">Focus here</span>}
            {s.trend && <span className="chip">{s.trend === "better" ? "▲ getting better" : "▼ slipping"}</span>}
          </div>
          <div className="topic-bar" role="img" aria-label={`${pct(s.score)} right`}>
            <i className="b-right" style={{ flexGrow: s.right }} />
            <i className="b-partly" style={{ flexGrow: s.partly }} />
            <i className="b-wrong" style={{ flexGrow: s.wrong }} />
          </div>
          <div className="small muted topic-nums">
            {pct(s.score)} · {s.right} right, {s.partly} partly, {s.wrong} wrong
          </div>
          <div className="topic-cards">
            {count > 0
              ? <a className="btn" href={topicPracticeHref(courseId, s.topic)}>Practise {count} card{count === 1 ? "" : "s"}</a>
              : <Btn icon="cards" onClick={() => setMaking(s.topic)}>Make cards</Btn>}
          </div>
        </li>
        );
      })}
    </ul>
    </>
  );
}

function Overview({ exams, courses, filtered }: { exams: Exam[]; courses: Course[]; filtered: boolean }) {
  const update = useStore((s) => s.update);
  const setToast = useStore((s) => s.setToast);
  const [clearing, setClearing] = useState(false);
  const sections = courses
    .map((course) => ({ course, stats: topicStats(exams.filter((e) => e.courseId === course.id)) }))
    .filter((s) => s.stats.length > 0);
  const runs = exams.reduce((n, e) => n + finished(e).length, 0);
  const running = exams.some(openAttempt);
  const scope = filtered && courses[0] ? (courses[0].code || courses[0].name) : "all courses";

  function clear() {
    const ids = new Set(exams.map((e) => e.id));
    update((d) => { for (const e of d.exams ?? []) if (ids.has(e.id)) e.attempts = e.attempts.filter((a) => !a.finishedAt); });
    setToast(`Cleared ${runs} practice run${runs === 1 ? "" : "s"}.`);
  }

  return (
    <Win title="Where you lose points" icon="star" color="pink" collapseId="examOverview">
      {sections.length === 0 ? (
        <Empty mood="sleepy"><strong>Nothing to show yet</strong>Practise an old exam and mark each question right, partly or wrong. Pip then shows which topics trip you up.</Empty>
      ) : (
        <div className="stack">
          <div className="row between">
            <p className="small">Every question you've marked, grouped by topic, hardest first. Partly right counts as half.</p>
            {runs > 0 && <Btn icon="trash" onClick={() => setClearing(true)}>Clear history</Btn>}
          </div>
          {sections.map(({ course, stats }) => (
            <section key={course.id}>
              {sections.length > 1 || courses.length > 1 ? <h3 className="group-title"><span>{course.code || course.name}</span></h3> : null}
              <TopicRows stats={stats} courseId={course.id} />
            </section>
          ))}
        </div>
      )}
      {clearing && (
        <ConfirmDialog title="Clear history" action="Clear history" onClose={() => setClearing(false)} onConfirm={clear}>
          Delete all {runs} finished practice run{runs === 1 ? "" : "s"} for {scope}, with their marks and times? The exams, their questions and answers stay.
          {!filtered && courses.length > 1 ? " To clear one course only, pick it in the course list first." : ""}
          {running ? " The run you have going now is kept." : ""} This can't be undone.
        </ConfirmDialog>
      )}
    </Win>
  );
}

function ExamItem({ exam }: { exam: Exam }) {
  const course = useStore((s) => s.ws.courses.find((c) => c.id === exam.courseId));
  const runs = finished(exam);
  const last = runs.at(-1);
  const open = openAttempt(exam);
  return (
    <li className="exam-item">
      <Icon name="exam" size={30} />
      <a className="exam-item-main" href={`#/exams/${exam.id}`}>
        <strong>{exam.title}</strong>
        <span className="small muted">
          {[exam.date && fmtDay(exam.date), `${exam.questions.length} question${exam.questions.length === 1 ? "" : "s"}`,
            runs.length ? `practised ${runs.length}×, last ${pct(attemptScore(exam, last!).ratio)}` : "not practised yet"].filter(Boolean).join(" · ")}
        </span>
      </a>
      <CourseTag course={course} />
      <a className={`btn ${open ? "btn-primary" : ""}`} href={`#/exams/${exam.id}/practice`}>{open ? "Continue" : "Practise"}</a>
    </li>
  );
}

export function ExamRoom({ courseFilter }: { courseFilter?: string }) {
  const ws = useStore((s) => s.ws);
  const [picked, setCourse] = useState(courseFilter ?? "");
  const [adding, setAdding] = useState(false);
  // A link to a course that's gone (removed, or replaced by a sync) shows every course.
  const course = ws.courses.some((c) => c.id === picked) ? picked : "";
  const exams = (ws.exams ?? []).filter((e) => !course || e.courseId === course);
  const courses = ws.courses.filter((c) => !course || c.id === course);
  const inProgress = exams.find(openAttempt);

  return (
    <>
      <Win title="Exam room" icon="exam" color="pink">
        <div className="stack">
          <div className="hello">
            <Critter kind="bunny" size={64} full mood="happy" label="Pip" />
            <div className="bubble">
              <p>Practise old exams with a timer, mark how each question went, and see which parts of the course need more work.</p>
            </div>
          </div>
          {inProgress && (
            <div className="banner">
              <span>You have a practice run going for <strong>{inProgress.title}</strong>.</span>
              <a className="btn btn-primary" href={`#/exams/${inProgress.id}/practice`}>Continue</a>
            </div>
          )}
          <div className="row">
            <div style={{ width: 240 }}><CourseSelect value={course} onChange={setCourse} allLabel="All courses" /></div>
            {ws.courses.length > 0 && <Btn icon="upload" variant="primary" onClick={() => setAdding(true)}>Add an old exam</Btn>}
          </div>
        </div>
      </Win>
      <Overview exams={exams} courses={courses} filtered={!!course} />
      <Win title="Old exams" icon="book" color="pink">
        {ws.courses.length === 0 ? <Empty mood="sleepy"><strong>Add a course first</strong>Exams belong to a course.</Empty>
          : exams.length === 0 ? <Empty><strong>No old exams yet</strong>Choose Add an old exam, then pick one from the course's Canvas or upload a PDF from the course web page.</Empty>
            : <ul>{[...exams].sort((a, b) => (b.date ?? b.createdAt).localeCompare(a.date ?? a.createdAt)).map((e) => <ExamItem key={e.id} exam={e} />)}</ul>}
      </Win>
      {adding && <AddExam defaultCourse={course || ws.courses[0]?.id} onClose={() => setAdding(false)} />}
    </>
  );
}

/* ---------- Adding an exam ---------- */

type Stage =
  | { name: "choose"; error?: string }
  | { name: "reading"; fileName: string; withAnswers: boolean }
  | { name: "review"; file?: StoredFile; solutions?: StoredFile; draft: ExamDraft | null; warnings: string[] };

const deleteFile = (id: string) => api(`/api/exams/files/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => undefined);

function AddExam({ defaultCourse, onClose }: { defaultCourse?: string; onClose: () => void }) {
  const courses = useStore((s) => s.ws.courses);
  const stored = useStore((s) => s.ws.exams);
  const exams = stored ?? [];
  const aiReady = useStore((s) => s.status?.ai.configured);
  const [courseId, setCourseId] = useState(defaultCourse ?? "");
  const [stage, setStage] = useState<Stage>({ name: "choose" });
  /** Uploaded files until the exam is saved, so cancelling doesn't leave them behind. */
  const pending = useRef<string[]>([]);

  const close = () => {
    pending.current.forEach((id) => void deleteFile(id));
    onClose();
  };

  async function read(file: ExamSource, answers?: ExamSource) {
    const course = courses.find((c) => c.id === courseId);
    const form = new FormData();
    appendSource(form, "file", file);
    if (answers) appendSource(form, "solutions", answers);
    form.append("courseName", course ? [course.code, course.name].filter(Boolean).join(" ") : "");
    form.append("topics", JSON.stringify(courseTopics(exams, courseId)));
    setStage({ name: "reading", fileName: sourceName(file), withAnswers: !!answers });
    try {
      const result = await api<ExamReadResult>("/api/exams/read", { method: "POST", body: form });
      pending.current = [result.fileId, result.solutions?.fileId].filter((x): x is string => !!x);
      setStage({ name: "review", file: result, solutions: result.solutions, draft: result.draft, warnings: result.warnings });
    } catch (err) {
      setStage({ name: "choose", error: (err as Error).message });
    }
  }

  return (
    <Dialog title="Add an old exam" icon="exam" onClose={close} wide>
      {stage.name === "choose" && (
        <ChooseExam
          error={stage.error} aiReady={!!aiReady} courseId={courseId} setCourseId={setCourseId}
          onRead={read} onManual={() => setStage({ name: "review", draft: null, warnings: [] })}
        />
      )}
      {stage.name === "reading" && (
        <div className="boot" style={{ padding: 32 }} role="status">
          <Critter kind="bunny" size={84} full mood="happy" className="chew" />
          <div>Pip is reading {stage.fileName}…</div>
          <div className="small muted">{stage.withAnswers ? "Finding the questions, what each one tests and its answer." : "Finding the questions and what each one tests."}</div>
        </div>
      )}
      {stage.name === "review" && (
        <ReviewExam
          stage={stage} courseId={courseId} topics={courseTopics(exams, courseId)}
          onSaved={(id) => { pending.current = []; onClose(); go(`/exams/${id}`); }}
          onBack={close}
        />
      )}
    </Dialog>
  );
}

const ACCEPT = ".pdf,.docx,.txt,.md";

/** A drop zone for one file, with a way to pick it from Canvas instead. Shows the chosen file once picked. */
function FileDrop({ title, hint, file, onFile, onCanvas }: {
  title: string; hint: string; file?: ExamSource; onFile: (f?: ExamSource) => void; onCanvas?: () => void;
}) {
  const [over, setOver] = useState(false);
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile({ kind: "upload", file: f }); };
  if (file) {
    return (
      <div className="drop drop-done">
        <Icon name="exam" size={36} />
        <strong>{sourceName(file)}</strong>
        {file.kind === "canvas" && <span className="small muted">From Canvas</span>}
        <button type="button" className="linkish small" onClick={() => onFile(undefined)}>Choose another file</button>
      </div>
    );
  }
  return (
    <div className="drop-slot">
      <label className={`drop ${over ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
        <input type="file" accept={ACCEPT} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile({ kind: "upload", file: f }); }} />
        <Icon name="upload" size={40} />
        <strong style={{ fontFamily: "var(--pixel)", fontSize: 18 }}>{title}</strong>
        <span className="muted small">{hint}</span>
      </label>
      {onCanvas && <Btn icon="book" onClick={onCanvas}>Choose from Canvas</Btn>}
    </div>
  );
}

/** The Canvas course to pick files from, when the chosen course came from Canvas and Canvas is connected. */
function useCanvasCourse(courseId: string): number | undefined {
  const canvasId = useStore((s) => s.ws.courses.find((c) => c.id === courseId)?.canvasId);
  const connected = useStore((s) => s.status?.canvas.connected);
  return connected ? canvasId : undefined;
}

function ChooseExam({ error, aiReady, courseId, setCourseId, onRead, onManual }: {
  error?: string; aiReady: boolean; courseId: string; setCourseId: (id: string) => void;
  onRead: (exam: ExamSource, answers?: ExamSource) => void; onManual: () => void;
}) {
  const [exam, setExam] = useState<ExamSource>();
  const [answers, setAnswers] = useState<ExamSource>();
  const [picking, setPicking] = useState<"exam" | "answers" | null>(null);
  const canvasCourse = useCanvasCourse(courseId);
  // Canvas files belong to one course, so they're dropped when the course changes.
  const pickCourse = (id: string) => {
    if (exam?.kind === "canvas") setExam(undefined);
    if (answers?.kind === "canvas") setAnswers(undefined);
    setCourseId(id);
  };

  if (picking && canvasCourse !== undefined) {
    return (
      <CanvasFilePicker
        courseCanvasId={canvasCourse} want={picking} onCancel={() => setPicking(null)}
        onPick={(s) => { (picking === "exam" ? setExam : setAnswers)(s); setPicking(null); }}
      />
    );
  }
  const fromCanvas = (which: "exam" | "answers") => canvasCourse === undefined ? undefined : () => setPicking(which);
  return (
    <div className="stack">
      <div className="form-grid"><Field label="Course"><CourseSelect value={courseId} onChange={pickCourse} /></Field></div>
      <div className="drop-pair">
        <FileDrop title="The exam" hint="PDF, DOCX, TXT or MD, up to 20 MB" file={exam} onFile={setExam} onCanvas={fromCanvas("exam")} />
        <FileDrop title="Answer sheet (optional)" hint="Answers or worked solutions, to check your work" file={answers} onFile={setAnswers} onCanvas={fromCanvas("answers")} />
      </div>
      {!aiReady && <div className="warn">Without a Claude API key, Burrow keeps the files and you type in the question numbers and topics yourself. <a href="#/settings">Add a key in Settings</a> to have them filled in.</div>}
      {error && <div className="err" role="alert">{error}</div>}
      <p className="small muted">
        {aiReady
          ? `Claude lists the questions and the topic each one tests${answers ? ", and copies each answer from the answer sheet" : ""}. You check everything before saving.`
          : "You can add an answer sheet later too, from the exam's page."}
      </p>
      <div className="row between">
        <Btn onClick={onManual}>No file? Add questions by hand</Btn>
        <Btn variant="primary" icon="upload" disabled={!exam} onClick={() => exam && onRead(exam, answers)}>{aiReady ? "Read the exam" : "Upload"}</Btn>
      </div>
    </div>
  );
}

function ReviewExam({ stage, courseId, topics, onSaved, onBack }: {
  stage: Extract<Stage, { name: "review" }>; courseId: string; topics: string[]; onSaved: (id: string) => void; onBack: () => void;
}) {
  const update = useStore((s) => s.update);
  const setToast = useStore((s) => s.setToast);
  const { draft, file, solutions } = stage;
  const [title, setTitle] = useState(draft?.title || file?.fileName.replace(/\.[^.]+$/, "") || "");
  const [date, setDate] = useState(draft?.date ?? "");
  const [minutes, setMinutes] = useState(draft?.durationMinutes ? String(draft.durationMinutes) : "");
  const [questions, setQuestions] = useState<ExamQuestion[]>(() => (draft?.questions ?? []).map((q) => ({ id: uid(), ...q })));
  const missingTopics = questions.filter((q) => !q.topic.trim()).length;

  function save() {
    const id = uid();
    const exam: Exam = {
      id, courseId, title: title.trim() || "Old exam", date: date || undefined,
      durationMinutes: Number(minutes) > 0 ? Number(minutes) : undefined,
      fileId: file?.fileId, fileName: file?.fileName,
      solutionFileId: solutions?.fileId, solutionFileName: solutions?.fileName,
      questions: questions.filter((q) => q.label.trim()).map((q) => ({ ...q, label: q.label.trim(), topic: q.topic.trim() })),
      attempts: [], createdAt: new Date().toISOString(),
    };
    update((d) => { (d.exams ??= []).push(exam); });
    setToast(`Added ${exam.title}.`);
    onSaved(id);
  }

  return (
    <div className="stack">
      {file && !draft && <p className="small">Burrow kept <strong>{file.fileName}</strong>{solutions ? <> and <strong>{solutions.fileName}</strong></> : null}. Add the questions below; the topic is what the overview groups by.</p>}
      {draft && <p className="small">Check the questions, topics{solutions ? " and answers" : ""}. Using the same topic names across exams makes the overview more useful.</p>}
      {stage.warnings.length > 0 && <div className="warn"><ul>{stage.warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>}
      <div className="form-grid">
        <Field label="Name"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tentamen 2025-01-14" /></Field>
        <Field label="Date given (optional)"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Writing time, minutes"><input value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="300" /></Field>
      </div>
      <QuestionsEditor questions={questions} topics={topics} onChange={setQuestions} />
      {missingTopics > 0 && questions.length > 0 && <p className="small muted">{missingTopics} question{missingTopics === 1 ? " has" : "s have"} no topic yet. You can add topics later too.</p>}
      <div className="row between">
        <Btn onClick={onBack}>Cancel</Btn>
        <Btn variant="primary" icon="plus" disabled={!title.trim() && !file} onClick={save}>Save exam</Btn>
      </div>
    </div>
  );
}

/* ---------- One exam ---------- */

function attemptLine(exam: Exam, a: ExamAttempt): string {
  const s = attemptScore(exam, a);
  const parts = [fmtDay(localDay(new Date(a.startedAt))), clock(elapsedMs(a)), s.points ? `${s.points.got} / ${s.points.of} p` : `${s.marked} marked`];
  return `${parts.join(" · ")}`;
}

/** Adds, replaces or removes an exam's answer sheet. With a Claude key, new answers fill in the questions that have none. */
function AnswerSheet({ exam, edit }: { exam: Exam; edit: (fn: (e: Exam) => void) => void }) {
  const file = useExamFile(exam.solutionFileId);
  const aiReady = useStore((s) => s.status?.ai.configured);
  const setToast = useStore((s) => s.setToast);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [warnings, setWarnings] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const canvasCourse = useCanvasCourse(exam.courseId);
  const [picking, setPicking] = useState(false);

  async function upload(f: ExamSource) {
    setPicking(false);
    const form = new FormData();
    appendSource(form, "solutions", f);
    form.append("questions", JSON.stringify(exam.questions.map((q) => ({ label: q.label, summary: q.summary }))));
    setBusy(true); setError(undefined); setWarnings([]);
    try {
      const r = await api<SolutionsResult>("/api/exams/solutions", { method: "POST", body: form });
      const old = exam.solutionFileId;
      const byLabel = new Map(r.answers.map((a) => [a.label, a.answer]));
      let filled = 0;
      edit((x) => {
        x.solutionFileId = r.fileId; x.solutionFileName = r.fileName;
        for (const q of x.questions) {
          const a = byLabel.get(q.label);
          if (a && !q.answer) { q.answer = a; filled++; }
        }
      });
      if (old) void deleteFile(old);
      setWarnings(r.warnings);
      setToast(filled ? `Added the answer sheet and ${filled} answer${filled === 1 ? "" : "s"}.` : "Added the answer sheet.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const remove = () => {
    if (exam.solutionFileId) void deleteFile(exam.solutionFileId);
    edit((x) => { x.solutionFileId = undefined; x.solutionFileName = undefined; });
  };

  return (
    <div className="stack">
      <div className="row">
        <strong>Answer sheet</strong>
        {exam.solutionFileId ? (
          <>
            {file.url && <a className="btn" href={file.url} target="_blank" rel="noreferrer noopener" download={exam.solutionFileId.endsWith(".docx") ? exam.solutionFileName : undefined}>Open {exam.solutionFileName ?? "answers"} ↗</a>}
            <Btn disabled={busy} onClick={() => input.current?.click()}>Replace</Btn>
            <Btn disabled={busy} onClick={remove}>Remove</Btn>
          </>
        ) : <Btn icon="upload" disabled={busy} onClick={() => input.current?.click()}>Add an answer sheet</Btn>}
        {canvasCourse !== undefined && !picking && <Btn icon="book" disabled={busy} onClick={() => setPicking(true)}>{exam.solutionFileId ? "Replace from Canvas" : "Choose from Canvas"}</Btn>}
        <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload({ kind: "upload", file: f }); }} />
      </div>
      {picking && canvasCourse !== undefined && <CanvasFilePicker courseCanvasId={canvasCourse} want="answers" onPick={(s) => void upload(s)} onCancel={() => setPicking(false)} />}
      {busy && <p className="small muted" role="status">{aiReady ? "Pip is reading the answers…" : "Uploading…"}</p>}
      {!busy && !exam.solutionFileId && <p className="small muted">Answers or worked solutions, so you can check your work while you mark it.{aiReady ? " Claude copies each question's answer into the list below." : ""}</p>}
      {error && <div className="err" role="alert">{error}</div>}
      {warnings.length > 0 && <div className="warn"><ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>}
    </div>
  );
}

export function ExamDetail({ examId }: { examId: string }) {
  const ws = useStore((s) => s.ws);
  const update = useStore((s) => s.update);
  const exam = ws.exams?.find((e) => e.id === examId);
  const file = useExamFile(exam?.fileId);
  const [deleting, setDeleting] = useState(false);
  if (!exam) return <Win title="Not found"><Empty mood="sleepy"><strong>That exam has wandered off.</strong><a href="#/exams">Back to the exam room</a></Empty></Win>;

  const edit = (fn: (e: Exam) => void) => update((d) => { const e = d.exams?.find((x) => x.id === examId); if (e) fn(e); });
  const runs = finished(exam);
  const stats = topicStats([exam]);

  return (
    <>
      <Win title={exam.title} icon="exam" color="pink" onClose={() => go("/exams")}>
        <div className="stack">
          <div className="row">
            <a className="btn btn-primary" href={`#/exams/${exam.id}/practice`}>{openAttempt(exam) ? "Continue practice" : "Start practice"}</a>
            {file.url && <a className="btn" href={file.url} target="_blank" rel="noreferrer noopener" download={exam.fileId?.endsWith(".docx") ? exam.fileName : undefined}>Open {exam.fileName ?? "file"} ↗</a>}
            {file.error && <span className="small err">{file.error}</span>}
            <span style={{ flex: 1 }} />
            <Btn variant="danger" icon="trash" onClick={() => setDeleting(true)}>Delete exam</Btn>
          </div>
          <div className="form-grid">
            <Field label="Name"><input value={exam.title} onChange={(e) => edit((x) => { x.title = e.target.value; })} /></Field>
            <Field label="Course"><CourseSelect value={exam.courseId} onChange={(v) => edit((x) => { x.courseId = v; })} /></Field>
            <Field label="Date given"><input type="date" value={exam.date ?? ""} onChange={(e) => edit((x) => { x.date = e.target.value || undefined; })} /></Field>
            <Field label="Writing time, minutes">
              <input value={exam.durationMinutes ?? ""} inputMode="numeric" onChange={(e) => edit((x) => { const n = Number(e.target.value.replace(/\D/g, "")); x.durationMinutes = n > 0 ? n : undefined; })} />
            </Field>
          </div>
          <AnswerSheet exam={exam} edit={edit} />
        </div>
      </Win>
      <Win title={`Questions (${exam.questions.length})`} icon="tasks" color="pink" collapseId="examQuestions">
        <QuestionsEditor questions={exam.questions} topics={courseTopics(ws.exams ?? [], exam.courseId)} onChange={(list) => edit((x) => { x.questions = list; })} />
      </Win>
      <Win title="Your runs" icon="clock" color="pink">
        {runs.length === 0 ? <p className="muted">No finished practice runs yet.</p> : (
          <div className="stack">
            <ul>
              {[...runs].reverse().map((a) => (
                <li key={a.id} className="reading">
                  <div style={{ flex: 1 }}><strong>{pct(attemptScore(exam, a).ratio)}</strong> <span className="small muted">{attemptLine(exam, a)}</span></div>
                  <button className="mini" aria-label="Delete this run" onClick={() => edit((x) => { x.attempts = x.attempts.filter((y) => y.id !== a.id); })}>×</button>
                </li>
              ))}
            </ul>
            {stats.length > 0 && <><h3 className="group-title"><span>Topics in this exam</span></h3><TopicRows stats={stats} courseId={exam.courseId} /></>}
          </div>
        )}
      </Win>
      {deleting && (
        <ConfirmDialog
          title="Delete exam" action="Delete exam" onClose={() => setDeleting(false)}
          onConfirm={() => {
            [exam.fileId, exam.solutionFileId].forEach((id) => { if (id) void deleteFile(id); });
            update((d) => { d.exams = d.exams?.filter((e) => e.id !== exam.id); });
            go("/exams");
          }}
        >Delete “{exam.title}”, its files and all {exam.attempts.length} practice run{exam.attempts.length === 1 ? "" : "s"}? Its marks leave the overview too. This can't be undone.</ConfirmDialog>
      )}
    </>
  );
}

/* ---------- Practice ---------- */

const MARKS: { mark: Mark; label: string; icon: string }[] = [
  { mark: "right", label: "Right", icon: "✓" }, { mark: "partly", label: "Partly", icon: "~" }, { mark: "wrong", label: "Wrong", icon: "✗" },
];

type TimerMode = "exam" | "custom" | "none";

function StartPanel({ exam, onStart }: { exam: Exam; onStart: (limit?: number) => void }) {
  const [mode, setMode] = useState<TimerMode>(exam.durationMinutes ? "exam" : "custom");
  const [custom, setCustom] = useState(String(exam.durationMinutes ?? 60));
  const limit = mode === "exam" ? exam.durationMinutes : mode === "custom" ? Number(custom) || undefined : undefined;
  const options: { mode: TimerMode; title: string; sub: string }[] = [
    ...(exam.durationMinutes ? [{ mode: "exam" as const, title: "Exam time", sub: clock(exam.durationMinutes * 60_000) }] : []),
    { mode: "custom", title: "My own time", sub: "Pick the minutes" },
    { mode: "none", title: "No limit", sub: "Just time me" },
  ];
  return (
    <div className="stack" style={{ maxWidth: 560 }}>
      <p>Work through the exam as if it were real, then mark each question right, partly right or wrong.</p>
      <div className="stack" style={{ gap: 8 }}>
        <span className="field-label" id="timer-pick">Timer</span>
        <div className="timer-opts" role="group" aria-labelledby="timer-pick">
          {options.map((o) => (
            <button key={o.mode} type="button" className="timer-opt" aria-pressed={mode === o.mode} onClick={() => setMode(o.mode)}>
              <strong>{o.title}</strong>
              <span className="small">{o.sub}</span>
            </button>
          ))}
        </div>
        {mode === "custom" && (
          <label className="row small">
            Count down from
            <input value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" style={{ width: 72 }} aria-label="Minutes" autoFocus />
            minutes
          </label>
        )}
      </div>
      <div><Btn variant="primary" icon="clock" disabled={mode === "custom" && !Number(custom)} onClick={() => onStart(limit)}>Start the timer</Btn></div>
      <p className="small muted">Leaving this page doesn't stop the timer, just like a real exam. Pause it if you need a break.</p>
    </div>
  );
}

function Timer({ attempt, onPause, onResume }: { attempt: ExamAttempt; onPause: () => void; onResume: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!attempt.runningSince) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [attempt.runningSince]);
  const used = elapsedMs(attempt);
  const limit = attempt.limitMinutes ? attempt.limitMinutes * 60_000 : undefined;
  const over = limit !== undefined && used >= limit;
  const left = limit !== undefined ? limit - used : undefined;
  return (
    <div className={`timer ${over ? "over" : ""} ${!attempt.runningSince ? "paused" : ""}`} role="timer" aria-live="off">
      <div className="timer-face">{left === undefined ? clock(used) : over ? `+${clock(-left)}` : clock(left)}</div>
      <div className="small">
        {over ? "Time's up! Finish the question you're on." : left !== undefined ? "left" : "elapsed"}
        {!attempt.runningSince && " · paused"}
      </div>
      {attempt.runningSince ? <Btn onClick={onPause}>Pause</Btn> : <Btn variant="primary" onClick={onResume}>Resume</Btn>}
    </div>
  );
}

function Summary({ exam, attempt }: { exam: Exam; attempt: ExamAttempt }) {
  const score = attemptScore(exam, attempt);
  const stats = topicStats([{ ...exam, attempts: [attempt] }]);
  const wrong = exam.questions.filter((q) => attempt.marks[q.id] === "wrong" || attempt.marks[q.id] === "partly");
  return (
    <div className="stack">
      <div className="hello">
        <Critter kind="bunny" size={72} full mood={score.ratio !== null && score.ratio >= 0.5 ? "happy" : "normal"} className="hop" />
        <div className="bubble">
          <h1>{pct(score.ratio)}{score.points ? ` · ${score.points.got} / ${score.points.of} p` : ""}</h1>
          <p>{score.marked} of {exam.questions.length} questions marked in {clock(elapsedMs(attempt))}.</p>
        </div>
      </div>
      {stats.length > 0 && <TopicRows stats={stats} courseId={exam.courseId} />}
      {wrong.length > 0 && (
        <div className="trouble">
          <strong>Go back to these:</strong>
          <ul>
            {wrong.map((q) => (
              <li key={q.id}>
                {q.label}{q.summary ? <>: <MathText text={q.summary} /></> : null} <span className="small muted">({q.topic || "no topic"})</span>
                {q.answer && <div className="small">Answer: <MathText text={q.answer} /></div>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="row">
        <a className="btn btn-primary" href="#/exams">Back to the exam room</a>
        <a className="btn" href={`#/exams/${exam.id}`}>See all runs</a>
      </div>
    </div>
  );
}

/** The exam, or its answer sheet, beside the questions. */
function Paper({ exam }: { exam: Exam }) {
  const [showing, setShowing] = useState<"exam" | "answers">("exam");
  const id = showing === "answers" ? exam.solutionFileId : exam.fileId;
  const name = showing === "answers" ? exam.solutionFileName : exam.fileName;
  const file = useExamFile(viewable(id) ? id : undefined);
  return (
    <div className="paper">
      <div className="row between paper-bar">
        {exam.solutionFileId ? (
          <div className="seg" role="group" aria-label="Show">
            <button type="button" aria-pressed={showing === "exam"} onClick={() => setShowing("exam")}>Exam</button>
            <button type="button" aria-pressed={showing === "answers"} onClick={() => setShowing("answers")}>Answer sheet</button>
          </div>
        ) : <span className="small muted">{exam.fileName}</span>}
        {file.url && <a className="small" href={file.url} target="_blank" rel="noreferrer noopener">Open in a new tab ↗</a>}
      </div>
      {file.url ? <iframe key={file.url} className="exam-frame" src={file.url} title={showing === "answers" ? `Answers: ${exam.title}` : `Exam: ${exam.title}`} />
        : file.error ? <div className="err">{file.error}</div>
          : id && viewable(id) ? <p className="muted" role="status">Opening {name ?? "the file"}…</p>
            : <Empty><strong>{id ? "Word files can't be shown here" : "No file for this exam"}</strong>{id ? "Open it from the exam's page in Word, or save it as PDF." : "Work from your paper copy."}</Empty>}
    </div>
  );
}

export function ExamPractice({ examId }: { examId: string }) {
  const exam = useStore((s) => s.ws.exams?.find((e) => e.id === examId));
  const update = useStore((s) => s.update);
  const [doneId, setDoneId] = useState<string | null>(null);
  const [shown, setShown] = useState<Set<string>>(() => new Set());
  if (!exam) return <Win title="Not found"><Empty mood="sleepy"><strong>That exam has wandered off.</strong><a href="#/exams">Back to the exam room</a></Empty></Win>;

  const attempt = openAttempt(exam);
  const done = doneId ? exam.attempts.find((a) => a.id === doneId) : undefined;
  const editAttempt = (fn: (a: ExamAttempt) => void) => update((d) => {
    const a = d.exams?.find((e) => e.id === examId)?.attempts.find((x) => x.id === attempt?.id);
    if (a) fn(a);
  });
  const now = () => new Date().toISOString();
  const pause = () => editAttempt((a) => { a.elapsedMs = elapsedMs(a); a.runningSince = undefined; });
  const resume = () => editAttempt((a) => { a.runningSince = now(); });
  const start = (limit?: number) => update((d) => {
    d.exams?.find((e) => e.id === examId)?.attempts.push({ id: uid(), startedAt: now(), limitMinutes: limit, elapsedMs: 0, runningSince: now(), marks: {} });
  });
  const finish = () => {
    const id = attempt!.id;
    editAttempt((a) => { a.elapsedMs = elapsedMs(a); a.runningSince = undefined; a.finishedAt = now(); });
    setDoneId(id);
  };
  const abandon = () => update((d) => { const e = d.exams?.find((x) => x.id === examId); if (e) e.attempts = e.attempts.filter((a) => a.id !== attempt?.id); });

  const title = `${exam.title}${done ? " · results" : ""}`;
  if (done) return <Win title={title} icon="exam" color="pink"><Summary exam={exam} attempt={done} /></Win>;
  if (!attempt) {
    return (
      <Win title={title} icon="exam" color="pink" onClose={() => go(`/exams/${exam.id}`)}>
        {exam.questions.length === 0
          ? <Empty><strong>This exam has no questions yet</strong><a href={`#/exams/${exam.id}`}>Add them first</a>, so you can mark how each one went.</Empty>
          : <StartPanel exam={exam} onStart={start} />}
      </Win>
    );
  }

  const score = attemptScore(exam, attempt);
  const answered = exam.questions.filter((q) => q.answer);
  const allShown = answered.length > 0 && answered.every((q) => shown.has(q.id));
  const toggle = (id: string) => setShown((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div className="practice">
      <Win title={title} icon="exam" color="pink" onClose={() => go(`/exams/${exam.id}`)} className="practice-paper">
        <Paper exam={exam} />
      </Win>
      <Win title="Your answers" icon="tasks" color="pink" className="practice-marks">
        <Timer attempt={attempt} onPause={pause} onResume={resume} />
        <div className="row between small">
          <span>Marked {score.marked} of {exam.questions.length}{score.ratio !== null ? ` · ${pct(score.ratio)} so far` : ""}</span>
          {answered.length > 0 && (
            <button type="button" className="linkish" onClick={() => setShown(allShown ? new Set() : new Set(answered.map((q) => q.id)))}>
              {allShown ? "Hide answers" : "Show all answers"}
            </button>
          )}
        </div>
        <ul className="q-list">
          {exam.questions.map((q) => {
            const current = attempt.marks[q.id];
            return (
              <li key={q.id} className={`q-row ${current ? `is-${current}` : ""}`}>
                <div className="q-text">
                  <strong>{q.label}</strong>{q.points ? <span className="small muted"> · {q.points} p</span> : null}
                  {q.topic && <span className="small muted"> · {q.topic}</span>}
                  {q.summary && <div className="small"><MathText text={q.summary} /></div>}
                  {q.answer && (shown.has(q.id)
                    ? <div className="q-answer small"><button type="button" className="linkish" onClick={() => toggle(q.id)}>Answer:</button> <MathText text={q.answer} /></div>
                    : <button type="button" className="linkish small" onClick={() => toggle(q.id)}>Show answer</button>)}
                </div>
                <div className="mark-btns" role="group" aria-label={`How question ${q.label} went`}>
                  {MARKS.map((m) => (
                    <button
                      key={m.mark} type="button" className={`mark-btn m-${m.mark}`} aria-pressed={current === m.mark} title={m.label}
                      aria-label={`${m.label}: question ${q.label}`}
                      onClick={() => editAttempt((a) => { if (a.marks[q.id] === m.mark) delete a.marks[q.id]; else a.marks[q.id] = m.mark; })}
                    >{m.icon}</button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="row between">
          <AbandonButton onConfirm={abandon} />
          <Btn variant="primary" onClick={finish} disabled={score.marked === 0}>Finish and see results</Btn>
        </div>
      </Win>
    </div>
  );
}

function AbandonButton({ onConfirm }: { onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Btn onClick={() => setAsking(true)}>Discard run</Btn>
      {asking && <ConfirmDialog title="Discard run" action="Discard" onClose={() => setAsking(false)} onConfirm={onConfirm}>Throw away this practice run and its marks? They won't count in the overview.</ConfirmDialog>}
    </>
  );
}
