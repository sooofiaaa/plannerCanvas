import { useMemo, useState } from "react";
import type { Task } from "../../shared/types";
import { bucketOf, BUCKETS, joinDue, type Bucket } from "../lib/dates";
import { uid, useStore } from "../store";
import { Btn, CourseSelect, Empty, Field, TaskRow, Win } from "../ui/kit";

export function AddTaskForm({ fixedCourse }: { fixedCourse?: string }) {
  const courses = useStore((s) => s.ws.courses);
  const allLectures = useStore((s) => s.ws.lectures);
  const update = useStore((s) => s.update);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [time, setTime] = useState("");
  const [courseState, setCourse] = useState("");
  const [lectureId, setLectureId] = useState("");
  const courseId = fixedCourse ?? (courseState || courses[0]?.id || "");
  const lectures = allLectures.filter((l) => l.courseId === courseId);

  if (courses.length === 0) return null;
  return (
    <form className="form-grid" onSubmit={(e) => {
      e.preventDefault();
      if (!title.trim() || !courseId) return;
      const task: Task = {
        id: uid(), courseId, lectureId: lectureId || undefined, title: title.trim(),
        kind: "todo", due: joinDue(due, time), done: false, source: "manual",
      };
      update((d) => { d.tasks.push(task); });
      setTitle(""); setDue(""); setTime(""); setLectureId("");
    }}>
      <Field label="New task"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing?" /></Field>
      {!fixedCourse && <Field label="Course"><CourseSelect value={courseId} onChange={(v) => { setCourse(v); setLectureId(""); }} /></Field>}
      <Field label="Class (optional)">
        <select value={lectureId} onChange={(e) => setLectureId(e.target.value)}>
          <option value="">None</option>
          {lectures.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
        </select>
      </Field>
      <Field label="Due"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
      <Field label="Time (optional)"><input type="time" value={time} disabled={!due} onChange={(e) => setTime(e.target.value)} /></Field>
      <Btn type="submit" icon="plus" variant="primary" disabled={!title.trim()}>Add</Btn>
    </form>
  );
}

export function TasksView() {
  const tasks = useStore((s) => s.ws.tasks);
  const [course, setCourse] = useState("");
  const [showDone, setShowDone] = useState(false);

  const groups = useMemo(() => {
    const list = tasks
      .filter((t) => (!course || t.courseId === course) && t.done === showDone)
      .sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));
    const map = new Map<Bucket, Task[]>();
    for (const t of list) {
      const b = bucketOf(t.due);
      map.set(b, [...(map.get(b) ?? []), t]);
    }
    return BUCKETS.filter((b) => map.has(b)).map((b) => [b, map.get(b)!] as const);
  }, [tasks, course, showDone]);

  return (
    <Win title="All tasks" icon="tasks" color="yellow">
      <div className="stack">
        <AddTaskForm />
        <div className="row">
          <div style={{ width: 240 }}><CourseSelect value={course} onChange={setCourse} allLabel="All courses" /></div>
          <Btn aria-pressed={!showDone} className={!showDone ? "btn-primary" : ""} onClick={() => setShowDone(false)}>To do</Btn>
          <Btn aria-pressed={showDone} className={showDone ? "btn-primary" : ""} onClick={() => setShowDone(true)}>Done</Btn>
        </div>
        {groups.length === 0
          ? <Empty mood="happy"><strong>{showDone ? "Nothing finished yet" : "All done!"}</strong>{showDone ? "Ticked-off tasks land here." : "Your list is empty."}</Empty>
          : groups.map(([bucket, list]) => (
            <div key={bucket}>
              <h3 className={`group-title ${bucket === "Overdue" && !showDone ? "late" : bucket === "Today" ? "now" : ""}`}><span>{bucket}</span></h3>
              <ul>{list.map((t) => <TaskRow key={t.id} task={t} />)}</ul>
            </div>
          ))}
      </div>
    </Win>
  );
}
