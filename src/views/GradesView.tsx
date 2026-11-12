import { useState, type FormEvent } from "react";
import { GRADE_LABELS, parseCredits, weightedGpa } from "../../shared/gpa";
import type { FinalGrade, Workspace } from "../../shared/types";
import { uid, useStore } from "../store";
import { Critter } from "../ui/Pixel";
import { Btn, Empty, Field, Win } from "../ui/kit";

const GRADES = Object.keys(GRADE_LABELS) as FinalGrade[];

export function GradeSelect({ value, onChange, label }: { value?: FinalGrade; onChange: (g?: FinalGrade) => void; label: string }) {
  return (
    <select aria-label={label} value={value ?? ""} onChange={(e) => onChange((e.target.value || undefined) as FinalGrade | undefined)}>
      <option value="">No grade yet</option>
      {GRADES.map((g) => <option key={g} value={g}>{GRADE_LABELS[g]}</option>)}
    </select>
  );
}

type Where = "desk" | "removed" | "past";
interface Row { id: string; where: Where; code: string; name: string; term?: string; credits?: string; finalGrade?: FinalGrade }

function rowsOf(ws: Workspace): Row[] {
  return [
    ...ws.courses.map((c) => ({ ...c, where: "desk" as const })),
    ...(ws.removed ?? []).map((r) => ({ ...r.course, where: "removed" as const })),
    ...(ws.pastCourses ?? []).map((p) => ({ ...p, where: "past" as const })),
  ];
}

/** Finds the editable record behind a row inside an Immer draft. */
function target(d: Workspace, row: Row): { credits?: string; finalGrade?: FinalGrade } | undefined {
  if (row.where === "desk") return d.courses.find((c) => c.id === row.id);
  if (row.where === "removed") return d.removed?.find((r) => r.course.id === row.id)?.course;
  return d.pastCourses?.find((p) => p.id === row.id);
}

const SECTIONS: [Where, string][] = [["desk", "On your desk"], ["removed", "Removed from your desk"], ["past", "Added here"]];

function AddPastCourse() {
  const update = useStore((s) => s.update);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [credits, setCredits] = useState("");
  const [grade, setGrade] = useState<FinalGrade | undefined>();
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() && !code.trim()) return;
    update((d) => {
      (d.pastCourses ??= []).push({ id: uid(), code: code.trim(), name: name.trim() || code.trim(), credits: credits.trim() || undefined, finalGrade: grade });
    });
    setCode(""); setName(""); setCredits(""); setGrade(undefined);
  }
  return (
    <form className="form-grid grade-form" onSubmit={submit}>
      <Field label="Code"><input value={code} onChange={(e) => setCode(e.target.value)} placeholder="SF1624" /></Field>
      <Field label="Course name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Algebra and Geometry" /></Field>
      <Field label="Credits (hp)"><input value={credits} onChange={(e) => setCredits(e.target.value)} inputMode="decimal" placeholder="7.5" /></Field>
      <Field label="Grade"><GradeSelect value={grade} onChange={setGrade} label="Grade" /></Field>
      <Btn type="submit" icon="plus" disabled={!name.trim() && !code.trim()}>Add course</Btn>
    </form>
  );
}

export function GradesView() {
  const ws = useStore((s) => s.ws);
  const update = useStore((s) => s.update);
  const hiddenIds = new Set(ws.gradesHidden ?? []);
  const all = rowsOf(ws);
  const rows = all.filter((r) => !hiddenIds.has(r.id));
  const hidden = all.filter((r) => hiddenIds.has(r.id));
  const setHidden = (id: string, hide: boolean) => update((d) => {
    const ids = (d.gradesHidden ?? []).filter((x) => x !== id);
    d.gradesHidden = hide ? [...ids, id] : ids;
  });
  const result = weightedGpa(rows);
  const critter = (row: Row) => (row.where === "past" ? undefined : (ws.courses.find((c) => c.id === row.id) ?? ws.removed?.find((r) => r.course.id === row.id)?.course));

  return (
    <>
      <Win title="Grades" icon="star" color="yellow">
        <div className="stack">
          <div className="tiles">
            <div className="tile gpa-tile">
              <h3>Weighted average</h3>
              <div className="gpa-big">{result.gpa === null ? "–" : result.gpa.toFixed(2)}</div>
              <div className="small">
                {result.counted === 0 ? "Pick a grade for a finished course to see your average." :
                  `Over ${result.credits.toLocaleString("en-GB")} hp from ${result.counted} course${result.counted === 1 ? "" : "s"}`}
              </div>
            </div>
            <div className="tile" style={{ backgroundColor: "#fff" }}>
              <h3>How it's worked out</h3>
              <p className="small">Total (grade × credits) ÷ total credits, the way KTH ranks exchange applications. A = 5, B = 4.5, C = 4, D = 3.5, E = 3, and F = 0.</p>
              <p className="small">A course you didn't complete counts as F, so choose F for it. Pass/fail courses and courses with no grade yet are left out.</p>
            </div>
          </div>
          {result.missingCredits > 0 && (
            <p className="banner" role="status">
              {result.missingCredits} graded course{result.missingCredits === 1 ? " is" : "s are"} left out because the credits are missing. Fill them in below.
            </p>
          )}
          <p className="small muted">This is an estimate. For exchange applications, your international coordinator calculates the official average.</p>
        </div>
      </Win>

      <Win title="Your courses" icon="book" color="yellow">
        {rows.length === 0 ? <Empty><strong>No courses to show</strong>Add a past course below{hidden.length ? ", or show a hidden one" : ""}.</Empty> : (
          <div className="stack">
            {SECTIONS.map(([where, title]) => {
              const list = rows.filter((r) => r.where === where);
              if (list.length === 0) return null;
              return (
                <section key={where}>
                  <h3 className="group-title">{title}</h3>
                  <ul>
                    {list.map((row) => {
                      const c = critter(row);
                      const graded = row.finalGrade && row.finalGrade !== "P";
                      const noCredits = graded && parseCredits(row.credits) === undefined;
                      return (
                        <li key={row.id} className="grade-row">
                          {c ? <Critter kind={c.critter} size={28} mood={where === "removed" ? "sleepy" : "normal"} /> : <span className="grade-dot" aria-hidden />}
                          <div className="grade-name">
                            <strong>{row.name}</strong>
                            <div className="small muted">{[row.code, row.term].filter(Boolean).join(" · ")}</div>
                          </div>
                          <label className={`grade-credits ${noCredits ? "is-missing" : ""}`}>
                            <input
                              value={row.credits ?? ""} inputMode="decimal" placeholder="hp" aria-label={`Credits for ${row.name}`}
                              onChange={(e) => update((d) => { const t = target(d, row); if (t) t.credits = e.target.value || undefined; })}
                            />
                          </label>
                          <GradeSelect
                            value={row.finalGrade} label={`Grade for ${row.name}`}
                            onChange={(g) => update((d) => { const t = target(d, row); if (t) t.finalGrade = g; })}
                          />
                          {where === "past" ? (
                            <button className="mini" aria-label={`Delete ${row.name}`} onClick={() => update((d) => { d.pastCourses = d.pastCourses?.filter((p) => p.id !== row.id); })}>×</button>
                          ) : (
                            <button className="mini" title="Hide from grades" aria-label={`Hide ${row.name} from grades`} onClick={() => setHidden(row.id, true)}>×</button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </Win>

      {hidden.length > 0 && (
        <Win title={`Hidden courses (${hidden.length})`} icon="book" color="yellow" collapseId="gradesHidden">
          <div className="stack">
            <p className="small">These aren't shown above or counted in your average. They stay on your desk and in Canvas as before.</p>
            <ul>
              {hidden.map((row) => (
                <li key={row.id} className="grade-row">
                  <div className="grade-name">
                    <strong>{row.name}</strong>
                    <div className="small muted">{[row.code, row.term, row.finalGrade && `Grade ${row.finalGrade}`].filter(Boolean).join(" · ")}</div>
                  </div>
                  <Btn onClick={() => setHidden(row.id, false)}>Show</Btn>
                </li>
              ))}
            </ul>
          </div>
        </Win>
      )}

      <Win title="Add a past course" icon="plus" color="yellow">
        <div className="stack">
          <p className="small">For finished courses that aren't in Burrow. They only appear here, not on your desk.</p>
          <AddPastCourse />
        </div>
      </Win>
    </>
  );
}
