import { useMemo, useState } from "react";
import { dueCounts } from "../../shared/srs";
import type { Announcement, CritterKey, ColorKey, Workspace } from "../../shared/types";
import { addDays, bucketOf, byDateTime, notOver, upcomingTasks, BUCKETS, daysUntil, dayNumber, dayOf, fmtDue, mondayOf, relDue, sessionsOnDay, today, weekdayShort, type Bucket } from "../lib/dates";
import { addCourse, go, useStore } from "../store";
import { Critter, CRITTER_NAMES } from "../ui/Pixel";
import { Btn, CourseTag, Dialog, Empty, Field, Meter, TaskRow, Win } from "../ui/kit";
import { SyllabusImport } from "./SyllabusImport";

function greeting(ws: Workspace) {
  const open = ws.tasks.filter((t) => !t.done && t.due);
  const overdue = open.filter((t) => bucketOf(t.due) === "Overdue" && daysUntil(t.due!) >= -14);
  const dueToday = open.filter((t) => bucketOf(t.due) === "Today");
  // Today's tasks are counted above, so the week count starts tomorrow.
  const week = open.filter((t) => { const n = daysUntil(t.due!); return n >= 1 && n <= 7; });
  const next = open.filter((t) => bucketOf(t.due) !== "Overdue").sort((a, b) => dayOf(a.due!).localeCompare(dayOf(b.due!)))[0];
  const parts: string[] = [];
  if (overdue.length) parts.push(`${overdue.length} ${overdue.length === 1 ? "thing is" : "things are"} past due.`);
  if (dueToday.length) parts.push(`${dueToday.length} due today.`);
  if (week.length) parts.push(`${week.length}${dueToday.length ? " more" : ""} due in the next 7 days.`);
  if (next) parts.push(`Next up: ${next.title}, ${relDue(next.due!)}.`);
  const hour = new Date().getHours();
  const hello = hour < 5 ? "Up late?" : hour < 12 ? "Good morning!" : hour < 18 ? "Hi there!" : "Good evening!";
  return {
    hello,
    line: parts.join(" ") || "Nothing is due soon. Enjoy the quiet, or get ahead on some flashcards.",
    mood: overdue.length ? "normal" as const : "happy" as const,
  };
}

function WeekStrip({ ws }: { ws: Workspace }) {
  const now = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(now), i));
  const colorOf = (id: string) => ws.courses.find((c) => c.id === id)?.color;
  return (
    <div className="week">
      {days.map((day) => {
        const items = [
          ...ws.tasks.filter((t) => !t.done && t.due && dayOf(t.due) === day).map((t) => ({ id: t.id, courseId: t.courseId, exam: t.kind === "exam" })),
          ...sessionsOnDay(ws.lectures, ws.tasks, day).map((l) => ({ id: l.id, courseId: l.courseId, exam: l.kind === "exam" })),
        ];
        return (
          <a key={day} href={`#/calendar/${day}`} className={`week-day ${day === now ? "today" : ""}`} aria-label={`${weekdayShort(day)} ${dayNumber(day)}, ${items.length} items`}>
            <small>{weekdayShort(day)}</small>
            <b>{dayNumber(day)}</b>
            <span className="dots">{items.slice(0, 6).map((it) => <i key={it.id} data-color={colorOf(it.courseId)} className={it.exam ? "exam" : ""} />)}</span>
          </a>
        );
      })}
    </div>
  );
}

function DueSoon({ ws }: { ws: Workspace }) {
  const groups = useMemo(() => {
    const open = ws.tasks
      .filter((t) => !t.done && t.due && daysUntil(t.due) >= -14 && daysUntil(t.due) <= 14)
      .sort((a, b) => a.due!.localeCompare(b.due!));
    const map = new Map<Bucket, typeof open>();
    for (const t of open) {
      const b = bucketOf(t.due);
      map.set(b, [...(map.get(b) ?? []), t]);
    }
    return BUCKETS.filter((b) => map.has(b)).map((b) => [b, map.get(b)!] as const);
  }, [ws.tasks]);

  if (!groups.length) return <Empty mood="happy"><strong>All clear!</strong>Nothing due in the next two weeks.</Empty>;
  return (
    <>
      {groups.map(([bucket, tasks]) => (
        <div key={bucket}>
          <h3 className={`group-title ${bucket === "Overdue" ? "late" : bucket === "Today" ? "now" : ""}`}><span>{bucket}</span></h3>
          <ul>{tasks.map((t) => <TaskRow key={t.id} task={t} />)}</ul>
        </div>
      ))}
    </>
  );
}

function CourseCard({ courseId, ws }: { courseId: string; ws: Workspace }) {
  const course = ws.courses.find((c) => c.id === courseId)!;
  const tasks = ws.tasks.filter((t) => t.courseId === courseId);
  const done = tasks.filter((t) => t.done).length;
  const next = upcomingTasks(tasks)[0];
  const now = today();
  const session = ws.lectures.filter((l) => l.courseId === courseId && notOver(l)).sort(byDateTime)[0];
  const due = dueCounts(ws.cards.filter((c) => c.courseId === courseId), now).session;
  const unread = ws.announcements.filter((a) => a.courseId === courseId && !a.read).length;
  return (
    <a className="course-card" data-color={course.color} href={`#/courses/${course.id}`}>
      <div className="course-card-head">
        <Critter kind={course.critter} size={40} />
        <div>
          <div className="code">{course.code || "No code"}</div>
          <h3>{course.name}</h3>
        </div>
      </div>
      <Meter value={done} max={tasks.length} label="Tasks done" />
      <dl>
        <dt>Next due</dt><dd>{next ? `${next.title} (${relDue(next.due!)})` : "Nothing"}</dd>
        <dt>Next class</dt><dd>{session ? `${session.title}` : "Not scheduled"}</dd>
        <dt>Waiting</dt><dd>{due} card{due === 1 ? "" : "s"}, {unread} new post{unread === 1 ? "" : "s"}</dd>
      </dl>
    </a>
  );
}

export function NewsItem({ item, showCourse }: { item: Announcement; showCourse?: boolean }) {
  const course = useStore((s) => s.ws.courses.find((c) => c.id === item.courseId));
  const update = useStore((s) => s.update);
  return (
    <li className={`news ${item.read ? "" : "unread"}`}>
      <details onToggle={(e) => {
        if (e.currentTarget.open && !item.read) update((d) => { const a = d.announcements.find((x) => x.id === item.id); if (a) a.read = true; });
      }}>
        <summary>
          <span className="news-title">{item.title}</span>
          {showCourse && <CourseTag course={course} />}
          <span className="small muted">{fmtDue(item.postedAt)}</span>
        </summary>
        <div className="news-body">
          {item.body}
          {item.author && <div className="small muted" style={{ marginTop: 6 }}>From {item.author}</div>}
          {item.url && <div className="small"><a href={item.url} target="_blank" rel="noreferrer noopener">Open in Canvas ↗</a></div>}
        </div>
      </details>
    </li>
  );
}

const CRITTERS: CritterKey[] = ["bunny", "cat", "frog", "bear", "chick", "hamster"];
const COLORS: ColorKey[] = ["pink", "teal", "yellow", "lilac", "peach", "mint"];

export function AddCourseDialog({ onClose }: { onClose: () => void }) {
  const count = useStore((s) => s.ws.courses.length);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [critter, setCritter] = useState<CritterKey>(CRITTERS[count % CRITTERS.length]);
  return (
    <Dialog title="Add a course" icon="book" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        const id = addCourse({ name: name.trim(), code: code.trim(), critter, color: COLORS[count % COLORS.length] });
        onClose();
        go(`/courses/${id}`);
      }}>
        <Field label="Course name"><input value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></Field>
        <Field label="Course code (optional)"><input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. MAT1042" /></Field>
        <div className="field">
          <span className="field-label">Course buddy</span>
          <div className="critter-pick">
            {CRITTERS.map((c) => (
              <button type="button" key={c} aria-pressed={critter === c} aria-label={CRITTER_NAMES[c]} onClick={() => setCritter(c)}><Critter kind={c} size={36} /></button>
            ))}
          </div>
        </div>
        <div className="row between">
          <span />
          <Btn type="submit" variant="primary" disabled={!name.trim()}>Add course</Btn>
        </div>
      </form>
    </Dialog>
  );
}

export function Dashboard() {
  const ws = useStore((s) => s.ws);
  const status = useStore((s) => s.status);
  const [dialog, setDialog] = useState<"course" | "syllabus" | null>(null);
  const g = greeting(ws);
  const now = today();
  const { session: dueCards, waiting: newWaiting } = dueCounts(ws.cards, now);
  const news = [...ws.announcements].sort((a, b) => b.postedAt.localeCompare(a.postedAt)).slice(0, 5);

  return (
    <>
      {ws.demo && (
        <div className="banner">
          <span><strong>This is sample data</strong> so you can look around. It's replaced when you connect Canvas, or you can clear it in Settings.</span>
          {!status?.canvas.connected && <a className="btn" href="#/settings">Connect Canvas</a>}
        </div>
      )}
      <div className="dash">
        <div className="col">
          <Win title="Hello from Pip" icon="heart" collapseId="hello">
            <div className="hello">
              <Critter kind="bunny" size={72} full mood={g.mood} className="hop" label="Pip the bunny" />
              <div className="bubble" aria-live="polite">
                <h1>{g.hello}</h1>
                <p>{g.line}</p>
              </div>
            </div>
            <WeekStrip ws={ws} />
          </Win>
          <Win title="Due soon" icon="clock" color="yellow" right={<a className="btn" href="#/tasks">All tasks</a>}>
            <DueSoon ws={ws} />
          </Win>
        </div>
        <div className="col">
          <Win title="My courses" icon="book" color="teal">
            {ws.courses.length === 0
              ? <Empty mood="sleepy"><strong>No courses yet</strong>Connect Canvas, drop in a syllabus, or add one by hand.</Empty>
              : <div className="course-grid">{ws.courses.map((c) => <CourseCard key={c.id} courseId={c.id} ws={ws} />)}</div>}
            <div className="row" style={{ marginTop: 12 }}>
              <Btn icon="upload" onClick={() => setDialog("syllabus")}>Add from syllabus</Btn>
              <Btn icon="plus" onClick={() => setDialog("course")}>Add course</Btn>
              {ws.courses.length + (ws.removed?.length ?? 0) > 0 && <a className="btn" href="#/manage">Manage courses</a>}
            </div>
          </Win>
          <Win title="Flashcards" icon="cards" color="lilac" collapseId="cards">
            <div className="row between">
              <span>{dueCards === 0 ? "No cards to review today. Nice work!" : <><strong>{dueCards} card{dueCards === 1 ? "" : "s"}</strong> ready to review{newWaiting > 0 && `, and ${newWaiting} more new waiting`}.</>}</span>
              {dueCards > 0 && <a className="btn btn-primary" href="#/practice/all">Practise</a>}
            </div>
          </Win>
          <Win title="Announcements" icon="mail" color="peach" collapseId="news">
            {news.length === 0
              ? <p className="muted">Course announcements from Canvas show up here.</p>
              : <ul>{news.map((a) => <NewsItem key={a.id} item={a} showCourse />)}</ul>}
          </Win>
        </div>
      </div>
      {dialog === "course" && <AddCourseDialog onClose={() => setDialog(null)} />}
      {dialog === "syllabus" && <SyllabusImport onClose={() => setDialog(null)} />}
    </>
  );
}
