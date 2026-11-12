import { useState } from "react";
import { dayNumber, dayOf, fmtDay, monthGrid, monthLabel, sessionsOnDay, shiftMonth, today } from "../lib/dates";
import { useStore } from "../store";
import { Btn, TaskRow, Win } from "../ui/kit";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function CalendarView({ initialDay }: { initialDay?: string }) {
  const ws = useStore((s) => s.ws);
  const now = today();
  const [selected, setSelected] = useState(initialDay ?? now);
  const [anchor, setAnchor] = useState(initialDay ?? now);
  const days = monthGrid(anchor);
  const month = anchor.slice(0, 7);
  const colorOf = (id: string) => ws.courses.find((c) => c.id === id)?.color;

  const tasksOn = (day: string) => ws.tasks.filter((t) => t.due && dayOf(t.due) === day);
  const sessionsOn = (day: string) => sessionsOnDay(ws.lectures, ws.tasks, day);

  return (
    <>
      <Win
        title={monthLabel(anchor)} icon="calendar"
        right={
          <div className="row" style={{ gap: 4 }}>
            <Btn aria-label="Previous month" onClick={() => setAnchor(shiftMonth(anchor, -1))}>◀</Btn>
            <Btn onClick={() => { setAnchor(now); setSelected(now); }}>Today</Btn>
            <Btn aria-label="Next month" onClick={() => setAnchor(shiftMonth(anchor, 1))}>▶</Btn>
          </div>
        }
      >
        <div className="cal-head" aria-hidden>{WEEK.map((d) => <div key={d}>{d}</div>)}</div>
        <div className="cal-grid">
          {days.map((day) => {
            const tasks = tasksOn(day).filter((t) => !t.done);
            const sessions = sessionsOn(day);
            const count = tasks.length + sessions.length;
            const shown = [...tasks.map((t) => ({ id: t.id, title: t.title, courseId: t.courseId, session: false })),
              ...sessions.map((l) => ({ id: l.id, title: l.title, courseId: l.courseId, session: true }))].slice(0, 3);
            return (
              <button
                key={day}
                className={`cal-cell ${day.slice(0, 7) !== month ? "other" : ""} ${day === now ? "today" : ""} ${day === selected ? "sel" : ""}`}
                aria-label={`${fmtDay(day)}, ${count} item${count === 1 ? "" : "s"}`}
                aria-pressed={day === selected}
                onClick={() => setSelected(day)}
              >
                <span className="cal-num">{dayNumber(day)}</span>
                {shown.map((e) => <span key={e.id} className={`cal-ev ${e.session ? "session" : ""}`} data-color={colorOf(e.courseId)}>{e.title}</span>)}
                {count > 3 && <span className="cal-more">+{count - 3} more</span>}
              </button>
            );
          })}
        </div>
      </Win>
      <Win title={fmtDay(selected)} icon="clock" color="yellow">
        {tasksOn(selected).length + sessionsOn(selected).length === 0 ? <p className="muted">Nothing on this day.</p> : (
          <>
            {sessionsOn(selected).length > 0 && (
              <ul>
                {sessionsOn(selected).map((l) => {
                  const c = ws.courses.find((x) => x.id === l.courseId);
                  return (
                    <li key={l.id} className="reading">
                      <div style={{ flex: 1 }}>
                        <strong>{l.title}</strong>
                        <div className="small muted">{[l.time, l.location].filter(Boolean).join(" · ")}</div>
                      </div>
                      <a className="course-tag" data-color={c?.color} href={`#/courses/${l.courseId}/schedule`}>{c?.code || c?.name}</a>
                    </li>
                  );
                })}
              </ul>
            )}
            <ul>{tasksOn(selected).map((t) => <TaskRow key={t.id} task={t} />)}</ul>
          </>
        )}
      </Win>
    </>
  );
}
