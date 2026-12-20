import { useState } from "react";
import { dueCounts, isDue, isStruggling } from "../../shared/srs";
import type { Course, Lecture, Task, Workspace } from "../../shared/types";
import { byDateTime, dayOf, fmtDay, fmtDue, notOver, relDue, today, upcomingTasks } from "../lib/dates";
import { createNote, go, removeFromDesk, useStore } from "../store";
import { Critter } from "../ui/Pixel";
import { Btn, Empty, Meter, resultLabel, TaskRow, Win } from "../ui/kit";
import { cardTopics } from "../../shared/exams";
import { AddCardForm, CardList, MasteryBar, topicPracticeHref } from "./CardsView";
import { GradeSelect } from "./GradesView";
import { CanvasFilesTab } from "./CanvasFiles";
import { CardsFromFile } from "./CardsFromFile";
import { NewsItem } from "./Dashboard";
import { SyllabusImport } from "./SyllabusImport";
import { AddTaskForm } from "./TasksView";

/* Every course gets exactly these tabs, in this order, whatever its teacher did on Canvas. */
const TABS = [
  ["overview", "Overview"], ["schedule", "Schedule"], ["deadlines", "Deadlines"], ["readings", "Readings"], ["files", "Files"],
  ["grading", "Grading"], ["notes", "Notes"], ["cards", "Flashcards"], ["news", "Announcements"],
] as const;

function NeedsSyllabus({ course, what, onUpload }: { course: Course; what: string; onUpload: () => void }) {
  return (
    <Empty critter={course.critter} mood="sleepy">
      <strong>No {what} yet</strong>
      <div>Give Pip the syllabus and this fills in by itself.</div>
      <Btn icon="upload" onClick={onUpload} style={{ marginTop: 6 }}>Upload syllabus</Btn>
    </Empty>
  );
}

function FinalGradeFields({ course }: { course: Course }) {
  const update = useStore((s) => s.update);
  const set = (fn: (c: Course) => void) => update((d) => { const c = d.courses.find((x) => x.id === course.id); if (c) fn(c); });
  return (
    <div className="final-grade">
      <label className="field"><span className="field-label">Final grade</span>
        <GradeSelect value={course.finalGrade} label="Final grade" onChange={(g) => set((c) => { c.finalGrade = g; })} />
      </label>
      <label className="field"><span className="field-label">Credits</span>
        <input value={course.credits ?? ""} inputMode="decimal" placeholder="7.5 hp" onChange={(e) => set((c) => { c.credits = e.target.value || undefined; })} />
      </label>
      <a className="small" href="#/grades">See your average</a>
    </div>
  );
}

function Overview({ course, ws }: { course: Course; ws: Workspace }) {
  const now = today();
  const tasks = ws.tasks.filter((t) => t.courseId === course.id);
  const nextTask = upcomingTasks(tasks)[0];
  const nextSession = ws.lectures.filter((l) => l.courseId === course.id && notOver(l)).sort(byDateTime)[0];
  const exam = [...tasks.filter((t) => t.kind === "exam" && t.due && !t.done).map((t) => dayOf(t.due!)),
    ...ws.lectures.filter((l) => l.courseId === course.id && l.kind === "exam" && l.date && l.date >= now).map((l) => l.date!)].sort()[0];
  const { session: dueCards, waiting: newWaiting } = dueCounts(ws.cards.filter((c) => c.courseId === course.id), now);
  const readDone = course.readings.filter((r) => r.done).length;
  return (
    <div className="stack">
      {course.description && <p>{course.description}</p>}
      <div className="tiles four" data-color={course.color}>
        <div className="tile"><h3>Next deadline</h3><div className="big">{nextTask ? nextTask.title : "Nothing due"}</div>{nextTask && <div className="small">{relDue(nextTask.due!)}</div>}</div>
        <div className="tile"><h3>Next class</h3><div className="big">{nextSession ? nextSession.title : "Not scheduled"}</div>{nextSession && <div className="small">{fmtDay(nextSession.date!)}{nextSession.time ? `, ${nextSession.time}` : ""}{nextSession.location ? ` in ${nextSession.location}` : ""}</div>}</div>
        <div className="tile"><h3>Exam</h3><div className="big">{exam ? fmtDay(exam) : "No date yet"}</div>{exam && <div className="small">{relDue(exam)}</div>}<a className="small" href={`#/exams/for/${course.id}`}>Practise old exams</a></div>
        <div className="tile"><h3>Progress</h3><div className="big">{tasks.filter((t) => t.done).length} / {tasks.length} tasks</div><Meter value={tasks.filter((t) => t.done).length} max={tasks.length} label="Tasks done" /><div className="small">{readDone} / {course.readings.length} readings, {dueCards} card{dueCards === 1 ? "" : "s"} due{newWaiting > 0 && ` (${newWaiting} more new waiting)`}</div></div>
      </div>
      <div className="tiles">
        <div className="tile" style={{ backgroundColor: "#fff" }}>
          <h3>Teachers</h3>
          {course.instructors.length === 0 ? <div className="muted">Not listed</div> : (
            <ul>{course.instructors.map((p) => (
              <li key={p.name}><strong>{p.name}</strong>{p.role ? ` · ${p.role}` : ""}{p.email && <div className="small"><a href={`mailto:${p.email}`}>{p.email}</a></div>}</li>
            ))}</ul>
          )}
          {course.officeHours && <div className="small muted" style={{ marginTop: 4 }}>Office hours: {course.officeHours}</div>}
        </div>
        <div className="tile" style={{ backgroundColor: "#fff" }}>
          <h3>Course facts</h3>
          <div>{course.term ?? "Term not listed"}{course.credits ? ` · ${course.credits}` : ""}</div>
          <div className="small muted" style={{ overflowWrap: "anywhere" }}>{course.syllabusFile ? `From ${course.syllabusFile}` : "No syllabus uploaded yet"}</div>
          {course.canvasId !== undefined && <div className="small muted">Linked to Canvas</div>}
          <FinalGradeFields course={course} />
        </div>
      </div>
      {course.policies.length > 0 && (
        <div>
          <h3 className="group-title">Good to know</h3>
          <ul>{course.policies.map((p) => <li key={p.title} className="reading"><div><strong>{p.title}.</strong> {p.summary}</div></li>)}</ul>
        </div>
      )}
    </div>
  );
}

/** Scores and teacher comments from Canvas, newest result first. */
function Results({ tasks }: { tasks: Task[] }) {
  const list = tasks
    .filter((t) => resultLabel(t) || t.feedback?.length)
    .sort((a, b) => (b.gradedAt ?? "").localeCompare(a.gradedAt ?? "") || (b.due ?? "").localeCompare(a.due ?? ""));
  if (list.length === 0) return null;
  return (
    <div>
      <h3 className="group-title">Your results</h3>
      <ul>
        {list.map((t) => (
          <li key={t.id} className="result">
            <div className="result-head">
              <strong>{t.title}</strong>
              {t.gradedAt && <span className="small muted">{fmtDue(t.gradedAt)}</span>}
              <span className={resultLabel(t) ? "chip chip-score" : "chip"}>{resultLabel(t) ?? "No result yet"}</span>
            </div>
            {t.feedback && t.feedback.length > 0 && (
              <details>
                <summary className="small">Feedback ({t.feedback.length})</summary>
                {t.feedback.map((f, i) => (
                  <div key={i} className="feedback">
                    <div className="small muted">{[f.author, fmtDue(f.at)].filter(Boolean).join(" · ")}</div>
                    {f.comment}
                  </div>
                ))}
              </details>
            )}
          </li>
        ))}
      </ul>
      <p className="small muted">From Canvas. Results show up once your teacher publishes them.</p>
    </div>
  );
}

function SessionRow({ lecture, ws }: { lecture: Lecture; ws: Workspace }) {
  const note = ws.notes.find((n) => n.lectureId === lecture.id);
  const cardCount = ws.cards.filter((c) => c.lectureId === lecture.id).length;
  const past = lecture.date ? lecture.date < today() : false;
  return (
    <li className={`session ${past ? "past" : ""} ${lecture.kind === "exam" ? "exam" : ""}`}>
      <div className="session-date">{lecture.date ? fmtDay(lecture.date) : "Date TBA"}</div>
      <div>
        <strong>{lecture.title}</strong>
        <div className="small muted">{[lecture.time, lecture.location, ...lecture.readings].filter(Boolean).join(" · ")}</div>
      </div>
      <div className="row">
        {cardCount > 0 && <span className="chip">{cardCount} card{cardCount === 1 ? "" : "s"}</span>}
        <Btn icon="note" onClick={() => go(`/notes/${note?.id ?? createNote(lecture.courseId, lecture.id, lecture.title)}`)}>{note ? "Open note" : "Take notes"}</Btn>
      </div>
    </li>
  );
}

export function CourseView({ courseId, tab = "overview" }: { courseId?: string; tab?: string }) {
  const ws = useStore((s) => s.ws);
  const update = useStore((s) => s.update);
  const [uploading, setUploading] = useState(false);
  const [cardsFromFile, setCardsFromFile] = useState(false);
  const course = ws.courses.find((c) => c.id === courseId);
  if (!course) return <Win title="Not found"><Empty mood="sleepy"><strong>That course has wandered off.</strong><a href="#/">Back to the desktop</a></Empty></Win>;

  const openUpload = () => setUploading(true);
  const lectures = ws.lectures.filter((l) => l.courseId === course.id).sort(byDateTime);
  const tasks = ws.tasks.filter((t) => t.courseId === course.id).sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? "9").localeCompare(b.due ?? "9"));
  const notes = ws.notes.filter((n) => n.courseId === course.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const news = ws.announcements.filter((a) => a.courseId === course.id).sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  const cards = ws.cards.filter((c) => c.courseId === course.id);
  const active = TABS.some(([k]) => k === tab) ? tab : "overview";

  return (
    <Win title={`${course.code ? `${course.code} · ` : ""}${course.name}`} icon="book" color={course.color}>
      <div className="course-head">
        <Critter kind={course.critter} size={64} full mood="happy" />
        <div>
          <h1>{course.name}</h1>
          <div className="muted">{[course.code, course.term, course.credits].filter(Boolean).join(" · ")}</div>
        </div>
        <Btn icon="upload" onClick={openUpload}>{course.syllabusFile ? "Update syllabus" : "Upload syllabus"}</Btn>
        <Btn icon="trash" onClick={() => { removeFromDesk([course.id]); go("/"); }}>Remove</Btn>
      </div>
      {/* On a phone the nine tabs don't fit, so they become a list to pick from. */}
      <div className="tab-pick">
        <select aria-label="Course section" value={active} onChange={(e) => go(`/courses/${course.id}/${e.target.value}`)}>
          {TABS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      <nav className="tabs" aria-label="Course sections">
        {TABS.map(([key, label]) => (
          <a key={key} className="tab" href={`#/courses/${course.id}/${key}`} aria-current={active === key ? "page" : undefined}>{label}</a>
        ))}
      </nav>
      <div className="tab-body">
        {active === "overview" && <Overview course={course} ws={ws} />}
        {active === "schedule" && (lectures.length
          ? <ul>{lectures.map((l) => <SessionRow key={l.id} lecture={l} ws={ws} />)}</ul>
          : <NeedsSyllabus course={course} what="schedule" onUpload={openUpload} />)}
        {active === "deadlines" && (
          <div className="stack">
            <AddTaskForm fixedCourse={course.id} />
            {tasks.length ? <ul>{tasks.map((t) => <TaskRow key={t.id} task={t} showCourse={false} />)}</ul>
              : <NeedsSyllabus course={course} what="deadlines" onUpload={openUpload} />}
          </div>
        )}
        {active === "readings" && (course.readings.length ? (
          <ul>{course.readings.map((r, i) => (
            <li key={`${r.title}-${i}`} className={`reading ${r.done ? "is-done" : ""}`}>
              <input type="checkbox" className="pix-check" checked={!!r.done} aria-label={`Mark ${r.title} read`}
                onChange={(e) => update((d) => { d.courses.find((c) => c.id === course.id)!.readings[i].done = e.target.checked; })} />
              <div style={{ flex: 1 }}>
                <span className="task-title">{r.title}</span>
                <div className="small muted">{[r.author, r.chapters].filter(Boolean).join(" · ")}</div>
              </div>
              <span className="chip">{r.required ? "Required" : "Optional"}</span>
            </li>
          ))}</ul>
        ) : <NeedsSyllabus course={course} what="reading list" onUpload={openUpload} />)}
        {active === "files" && <CanvasFilesTab course={course} />}
        {active === "grading" && (
          <div className="stack">
            <Results tasks={tasks} />
            {course.grading.components.length || course.grading.scale ? (
          <div className="stack">
            {course.grading.scale && <p><strong>Grade scale:</strong> {course.grading.scale}</p>}
            {course.grading.components.length > 0 && (
              <table className="plain">
                <thead><tr><th>Part</th><th>Weight</th><th>Notes</th></tr></thead>
                <tbody>{course.grading.components.map((g) => <tr key={g.name}><td><strong>{g.name}</strong></td><td>{g.weight ?? "–"}</td><td>{g.notes ?? ""}</td></tr>)}</tbody>
              </table>
            )}
            {course.grading.passRequirements.length > 0 && (
              <div><h3 className="group-title">To pass</h3><ul className="tiptap" style={{ listStyle: "square", paddingLeft: 20 }}>{course.grading.passRequirements.map((p) => <li key={p}>{p}</li>)}</ul></div>
            )}
          </div>
            ) : <NeedsSyllabus course={course} what="grading info" onUpload={openUpload} />}
          </div>
        )}
        {active === "notes" && (
          <div className="stack">
            <div><Btn icon="plus" onClick={() => go(`/notes/${createNote(course.id)}`)}>New note</Btn></div>
            {notes.length === 0 ? <Empty critter={course.critter}><strong>No notes yet</strong>Take notes here, or start from a class on the Schedule tab.</Empty> : (
              <ul>{notes.map((n) => <li key={n.id}><a className="note-item" href={`#/notes/${n.id}`}>{n.title}<small>Edited {fmtDay(n.updatedAt.slice(0, 10))}</small></a></li>)}</ul>
            )}
          </div>
        )}
        {active === "cards" && (
          <div className="stack">
            {cards.length > 0 && (
              <>
                <MasteryBar cards={cards} />
                <div className="row">
                  {cards.some((c) => isDue(c, today())) && <a className="btn btn-primary" href={`#/practice/${course.id}`}>Practise due cards</a>}
                  {cards.some(isStruggling) && <a className="btn" href={`#/practice/${course.id}/hard`}>Practise hard ones ({cards.filter(isStruggling).length})</a>}
                  <a className="btn" href={`#/practice/${course.id}/extra`}>Practise all cards</a>
                </div>
                {cardTopics(cards).length > 0 && (
                  <div className="card-filter" aria-label="Practise a topic">
                    <span className="small">Practise a topic:</span>
                    {cardTopics(cards).map((t) => (
                      <a key={t.topic} className="task-course" data-color={course.color} href={topicPracticeHref(course.id, t.topic)}>
                        <span>{t.topic}</span><span className="muted">{t.count}</span>
                      </a>
                    ))}
                  </div>
                )}
              </>
            )}
            <div><Btn icon="upload" onClick={() => setCardsFromFile(true)}>Make cards from a file</Btn></div>
            <AddCardForm fixedCourse={course.id} />
            <CardList cards={cards} scope={course.id} />
          </div>
        )}
        {active === "news" && (news.length
          ? <ul>{news.map((a) => <NewsItem key={a.id} item={a} />)}</ul>
          : <Empty critter={course.critter} mood="sleepy"><strong>No announcements</strong>They'll appear here after a Canvas sync.</Empty>)}
      </div>
      {uploading && <SyllabusImport courseId={course.id} onClose={() => setUploading(false)} />}
      {cardsFromFile && <CardsFromFile courseId={course.id} onClose={() => setCardsFromFile(false)} />}
    </Win>
  );
}
