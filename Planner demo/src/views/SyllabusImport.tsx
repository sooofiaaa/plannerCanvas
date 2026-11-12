import { useRef, useState, type DragEvent } from "react";
import { applySyllabus, newCourse, type SyllabusSelection } from "../../shared/merge";
import type { ParsedSyllabus, SyllabusParseResult } from "../../shared/syllabus";
import { api, go, uid, useStore } from "../store";
import { Critter, Icon } from "../ui/Pixel";
import { Btn, CourseSelect, Dialog, Field } from "../ui/kit";

type Stage =
  | { name: "choose"; error?: string }
  | { name: "reading"; fileName: string }
  | { name: "review"; result: SyllabusParseResult };

export function SyllabusImport({ courseId, onClose }: { courseId?: string; onClose: () => void }) {
  const [stage, setStage] = useState<Stage>({ name: "choose" });
  const aiReady = useStore((s) => s.status?.ai.configured);

  async function read(label: string, request: () => Promise<SyllabusParseResult>) {
    setStage({ name: "reading", fileName: label });
    try {
      setStage({ name: "review", result: await request() });
    } catch (err) {
      setStage({ name: "choose", error: (err as Error).message });
    }
  }

  function upload(file: File) {
    const form = new FormData();
    form.append("file", file);
    void read(file.name, () => api<SyllabusParseResult>("/api/syllabus/parse", { method: "POST", body: form }));
  }

  function fromUrl(url: string) {
    let label = url;
    try { label = new URL(url.includes("://") ? url : `https://${url}`).hostname; } catch { /* the server explains bad addresses */ }
    void read(label, () => api<SyllabusParseResult>("/api/syllabus/parse-url", { method: "POST", json: { url } }));
  }

  /** Pasted text goes through the normal upload path as a plain-text file. */
  function fromText(text: string) {
    upload(new File([text], "Pasted syllabus.txt", { type: "text/plain" }));
  }

  return (
    <Dialog title="Feed Pip a syllabus" icon="upload" onClose={onClose} wide>
      {stage.name === "choose" && <Choose error={stage.error} aiReady={!!aiReady} onFile={upload} onUrl={fromUrl} onText={fromText} />}
      {stage.name === "reading" && (
        <div className="boot" style={{ padding: 32 }} role="status">
          <Critter kind="bunny" size={84} full mood="happy" className="chew" />
          <div>Pip is reading {stage.fileName}…</div>
          <div className="small muted">This can take up to a minute for a long document.</div>
        </div>
      )}
      {stage.name === "review" && <Review result={stage.result} initialCourse={courseId} onClose={onClose} />}
    </Dialog>
  );
}

function Choose({ error, aiReady, onFile, onUrl, onText }: {
  error?: string; aiReady: boolean; onFile: (f: File) => void; onUrl: (url: string) => void; onText: (text: string) => void;
}) {
  const [over, setOver] = useState(false);
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  };
  return (
    <div className="stack">
      <label
        className={`drop ${over ? "over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <input ref={input} type="file" accept=".pdf,.docx,.txt,.md" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); }} />
        <Icon name="upload" size={48} />
        <strong style={{ fontFamily: "var(--pixel)", fontSize: 19 }}>Drop a syllabus or kurs-PM here</strong>
        <span className="muted small">or click to choose a PDF, DOCX, TXT or MD file (up to 20 MB)</span>
      </label>
      <form className="import-alt" onSubmit={(e) => { e.preventDefault(); if (url.trim()) onUrl(url.trim()); }}>
        <Field label="Or read it from a web page" hint="A public syllabus page, or a link straight to a PDF or Word file.">
          <div className="card-field">
            <input type="text" inputMode="url" autoComplete="url" spellCheck={false} aria-label="Syllabus web address" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.university.edu/course/syllabus" />
            <Btn type="submit" disabled={!url.trim()}>Read page</Btn>
          </div>
        </Field>
      </form>
      <details className="import-alt">
        <summary>Or paste the text</summary>
        <p className="small muted">For pages behind a login, like Canvas: open the page, select all, copy and paste it here.</p>
        <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} aria-label="Syllabus text" />
        <div style={{ marginTop: 6 }}><Btn disabled={text.trim().length < 40} onClick={() => onText(text)}>Read text</Btn></div>
      </details>
      {error && <div className="err" role="alert">{error}</div>}
      {!aiReady && (
        <div className="warn">
          <strong>AI reading is off.</strong> Without a Claude API key, Pip can only do a quick pattern scan. <a href="#/settings">Add a key in Settings</a> for a full read.
        </div>
      )}
      <p className="small muted">You'll review everything Pip finds before it's added to your course.</p>
    </div>
  );
}

function Review({ result, initialCourse, onClose }: { result: SyllabusParseResult; initialCourse?: string; onClose: () => void }) {
  const [data, setData] = useState<ParsedSyllabus>(result.syllabus);
  const [target, setTarget] = useState(initialCourse ?? "__new");
  const [pick, setPick] = useState<SyllabusSelection>(() => ({
    schedule: data.schedule.map(() => true),
    deliverables: data.deliverables.map(() => true),
    readings: data.readings.map(() => true),
  }));
  const [name, setName] = useState(data.course.name ?? "");
  const replace = useStore((s) => s.replace);
  const setToast = useStore((s) => s.setToast);

  const toggle = (sec: keyof SyllabusSelection, i: number) =>
    setPick((p) => ({ ...p, [sec]: p[sec].map((v, j) => (j === i ? !v : v)) }));

  const editSchedule = (i: number, f: { title?: string; date?: string | null }) =>
    setData((d) => ({ ...d, schedule: d.schedule.map((s, j) => (j === i ? { ...s, ...f } : s)) }));
  const editDeliverable = (i: number, f: { title?: string; due?: string | null }) =>
    setData((d) => ({ ...d, deliverables: d.deliverables.map((s, j) => (j === i ? { ...s, ...f } : s)) }));

  const total = pick.schedule.filter(Boolean).length + pick.deliverables.filter(Boolean).length + pick.readings.filter(Boolean).length;
  const missingDates = data.deliverables.filter((x, i) => pick.deliverables[i] && !x.due).length;

  function save() {
    const now = new Date().toISOString();
    let ws = useStore.getState().ws;
    let courseId = target;
    if (target === "__new") {
      courseId = uid();
      const c = newCourse(ws, courseId, { name: name.trim() || result.fileName, code: data.course.code ?? "", term: data.course.term ?? undefined, source: "syllabus" });
      ws = { ...ws, courses: [...ws.courses, c] };
    }
    replace(applySyllabus(ws, courseId, data, pick, result.fileName, uid, now));
    setToast(`Added ${total} item${total === 1 ? "" : "s"} from ${result.fileName}.`);
    onClose();
    go(`/courses/${courseId}`);
  }

  return (
    <div className="stack">
      <div className="row">
        <Critter kind="bunny" size={44} mood="happy" />
        <div style={{ flex: 1, minWidth: 200 }}>
          <strong style={{ fontFamily: "var(--pixel)", fontSize: 18 }}>Here's what Pip found</strong>
          <div className="small muted">{result.method === "ai" ? "Read by Claude." : "Found by quick scan, so it may be incomplete."} Untick or fix anything that looks off.</div>
        </div>
      </div>

      <div className="form-grid">
        <Field label="Add to"><CourseSelect value={target} onChange={setTarget} includeNew /></Field>
        {target === "__new" && <Field label="Course name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>}
      </div>

      {data.warnings.length > 0 && (
        <div className="warn"><strong>Double-check these:</strong><ul>{data.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>
      )}

      <div className="review-list stack">
        {data.deliverables.length > 0 && (
          <section className="review-sec">
            <h3>Deadlines and exams ({data.deliverables.length})</h3>
            {data.deliverables.map((x, i) => (
              <div className={`review-row ${x.due ? "" : "no-date"}`} key={i}>
                <input type="checkbox" className="pix-check" checked={pick.deliverables[i]} onChange={() => toggle("deliverables", i)} aria-label={`Include ${x.title}`} />
                <input value={x.title} onChange={(e) => editDeliverable(i, { title: e.target.value })} aria-label="Title" />
                <input type="date" value={x.due ?? ""} onChange={(e) => editDeliverable(i, { due: e.target.value || null })} aria-label={`Due date for ${x.title}`} />
              </div>
            ))}
          </section>
        )}
        {data.schedule.length > 0 && (
          <section className="review-sec">
            <h3>Schedule ({data.schedule.length})</h3>
            {data.schedule.map((x, i) => (
              <div className={`review-row ${x.date ? "" : "no-date"}`} key={i}>
                <input type="checkbox" className="pix-check" checked={pick.schedule[i]} onChange={() => toggle("schedule", i)} aria-label={`Include ${x.title}`} />
                <input value={x.title} onChange={(e) => editSchedule(i, { title: e.target.value })} aria-label="Title" />
                <input type="date" value={x.date ?? ""} onChange={(e) => editSchedule(i, { date: e.target.value || null })} aria-label={`Date for ${x.title}`} />
              </div>
            ))}
          </section>
        )}
        {data.readings.length > 0 && (
          <section className="review-sec">
            <h3>Reading list ({data.readings.length})</h3>
            {data.readings.map((x, i) => (
              <div className="reading" style={{ padding: "5px 8px" }} key={i}>
                <input type="checkbox" className="pix-check" checked={pick.readings[i]} onChange={() => toggle("readings", i)} aria-label={`Include ${x.title}`} />
                <div>{x.title}{x.author ? ` by ${x.author}` : ""}{x.chapters ? ` (${x.chapters})` : ""}{!x.required && <span className="chip" style={{ marginLeft: 6 }}>Optional</span>}</div>
              </div>
            ))}
          </section>
        )}
        {data.grading.components.length > 0 && (
          <section className="review-sec">
            <h3>Grading</h3>
            {data.grading.components.map((g, i) => (
              <div className="reading" style={{ padding: "5px 8px" }} key={i}><strong>{g.weight ?? "–"}</strong><span>{g.name}</span></div>
            ))}
          </section>
        )}
      </div>

      <div className="row between">
        <span className="small muted">{missingDates > 0 ? `${missingDates} deadline${missingDates === 1 ? " has" : "s have"} no date yet.` : ""}</span>
        <div className="row">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" onClick={save} disabled={target === "__new" && !name.trim()}>Add to course</Btn>
        </div>
      </div>
    </div>
  );
}
