import { useState } from "react";
import { restoreCourse } from "../../shared/merge";
import type { Course } from "../../shared/types";
import { removeFromDesk, useStore } from "../store";
import { Critter } from "../ui/Pixel";
import { Btn, Win } from "../ui/kit";

const NO_TERM = "No term listed";

/** Groups by term so a whole old semester can be cleared at once. */
function byTerm(courses: Course[]): [string, Course[]][] {
  const groups = new Map<string, Course[]>();
  for (const c of courses) {
    const term = c.term ?? NO_TERM;
    groups.set(term, [...(groups.get(term) ?? []), c]);
  }
  return [...groups];
}

export function ManageCoursesView() {
  const ws = useStore((s) => s.ws);
  const update = useStore((s) => s.update);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const removed = ws.removed ?? [];
  const count = [...picked].filter((id) => ws.courses.some((c) => c.id === id)).length;

  function toggle(ids: string[], on: boolean) {
    setPicked((p) => {
      const next = new Set(p);
      for (const id of ids) { if (on) next.add(id); else next.delete(id); }
      return next;
    });
  }

  return (
    <>
      <Win title="Manage courses" icon="book" color="teal">
        <div className="stack">
          <p className="small">Removed courses leave your desktop, calendar and lists, and Canvas syncs won't bring them back. Your notes and flashcards are kept, so you can restore a course any time. Nothing changes on Canvas.</p>
          {ws.courses.length === 0 ? <p className="muted">No courses on your desk.</p> : (
            <div>
              {byTerm(ws.courses).map(([term, courses]) => {
                const ids = courses.map((c) => c.id);
                return (
                  <section key={term}>
                    <label className="manage-group">
                      <input
                        type="checkbox" className="pix-check" aria-label={`Select all in ${term}`}
                        checked={ids.every((id) => picked.has(id))} onChange={(e) => toggle(ids, e.target.checked)}
                      />
                      <span>{term}</span>
                    </label>
                    <ul>
                      {courses.map((c) => (
                        <li key={c.id}>
                          <label className="manage-row">
                            <input type="checkbox" className="pix-check" checked={picked.has(c.id)} onChange={(e) => toggle([c.id], e.target.checked)} />
                            <Critter kind={c.critter} size={28} />
                            <div><strong>{c.name}</strong>{c.code && <div className="small muted">{c.code}</div>}</div>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
              <div className="manage-bar">
                <Btn variant="danger" icon="trash" disabled={count === 0} onClick={() => { removeFromDesk([...picked]); setPicked(new Set()); }}>
                  {count === 0 ? "Remove selected" : `Remove ${count} course${count === 1 ? "" : "s"}`}
                </Btn>
              </div>
            </div>
          )}
        </div>
      </Win>
      {removed.length > 0 && (
        <Win title="Removed courses" icon="trash" color="lilac">
          <ul>
            {removed.map((r) => (
              <li key={r.course.id} className="manage-row" style={{ cursor: "default" }}>
                <Critter kind={r.course.critter} size={28} mood="sleepy" />
                <div>
                  <strong>{r.course.name}</strong>
                  <div className="small muted">{[r.course.code, r.course.term, `${r.notes.length} note${r.notes.length === 1 ? "" : "s"}`, `${r.cards.length} card${r.cards.length === 1 ? "" : "s"}`, r.exams?.length ? `${r.exams.length} old exam${r.exams.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}</div>
                </div>
                <Btn onClick={() => update((d) => restoreCourse(d, r.course.id))}>Restore</Btn>
              </li>
            ))}
          </ul>
        </Win>
      )}
    </>
  );
}
