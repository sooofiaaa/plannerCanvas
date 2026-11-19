import { useRef, useState } from "react";
import { dayNumber, dayOf, dueParts, fmtDay, monthGrid, monthLabel, sessionsOnDay, shiftMonth, startTime, today } from "../lib/dates";
import { useStore } from "../store";
import { Btn, TaskRow, Win } from "../ui/kit";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A deadline's time on its chip. Most Canvas deadlines are 23:59, which only says "end of the day", so it's left off. */
const chipTime = (due?: string) => {
  const { time } = dueParts(due);
  return time === "23:59" ? "" : time;
};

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
  const details = useRef<HTMLDivElement>(null);
  /** The day's list sits under the month, often off screen, so it's brought into view. */
  const pick = (day: string) => {
    setSelected(day);
    requestAnimationFrame(() => {
      const box = details.current?.getBoundingClientRect();
      if (box && box.top > window.innerHeight - 120) details.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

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
            // Classes first, by start time, then deadlines, as the day runs.
            const shown = [...sessions.map((l) => ({ id: l.id, title: l.title, courseId: l.courseId, session: true, time: startTime(l.time) })),
              ...tasks.map((t) => ({ id: t.id, title: t.title, courseId: t.courseId, session: false, time: chipTime(t.due) }))].slice(0, 3);
            return (
              <button
                key={day}
                className={`cal-cell ${day.slice(0, 7) !== month ? "other" : ""} ${day === now ? "today" : ""} ${day === selected ? "sel" : ""}`}
                aria-label={`${fmtDay(day)}, ${count} item${count === 1 ? "" : "s"}`}
                aria-pressed={day === selected}
                onClick={() => pick(day)}
              >
                <span className="cal-num">{dayNumber(day)}</span>
                {shown.map((e) => (
                  <span key={e.id} className={`cal-ev ${e.session ? "session" : ""}`} data-color={colorOf(e.courseId)}>
                    {e.time && <b className="cal-time">{e.time}</b>}{e.title}
                  </span>
                ))}
                {count > 3 && <span className="cal-more">+{count - 3} more</span>}
              </button>
            );
          })}
        </div>
        <div className="cal-key small muted" aria-hidden>
          <span><i className="cal-ev" /> Deadline</span>
          <span><i className="cal-ev session" /> Class</span>
          <span>Click a day to see everything on it.</span>
        </div>
      </Win>
      <div ref={details} className="cal-details">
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
      </div>
    </>
  );
}
