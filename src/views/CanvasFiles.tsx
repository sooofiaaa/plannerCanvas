import { useCallback, useEffect, useState } from "react";
import type { CanvasFile, Course } from "../../shared/types";
import { fmtDay, localDay } from "../lib/dates";
import { api, useStore } from "../store";
import { Btn, Empty } from "../ui/kit";
import { CardsFromFile, type CanvasFileRef } from "./CardsFromFile";

/** The file types Claude can read for flashcards. */
const READABLE = /\.(pdf|docx|txt|md)$/i;

function size(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("en-GB", { maximumFractionDigits: 1 })} MB`;
}

type State = { name: "loading" } | { name: "error"; message: string } | { name: "ready"; files: CanvasFile[] };

/** Lists the course's files live from Canvas. Nothing is downloaded until you make cards from one. */
export function CanvasFilesTab({ course }: { course: Course }) {
  const connected = useStore((s) => s.status?.canvas.connected);
  const domain = useStore((s) => s.status?.canvas.domain);
  const [state, setState] = useState<State>({ name: "loading" });
  const [showAll, setShowAll] = useState(false);
  const [making, setMaking] = useState<CanvasFileRef | null>(null);
  const canvasId = course.canvasId;

  const load = useCallback(() => {
    if (canvasId === undefined || !connected) return;
    setState({ name: "loading" });
    api<{ files: CanvasFile[] }>(`/api/canvas/courses/${canvasId}/files`)
      .then(({ files }) => setState({ name: "ready", files }))
      .catch((err: Error) => setState({ name: "error", message: err.message }));
  }, [canvasId, connected]);
  useEffect(load, [load]);

  if (canvasId === undefined) {
    return <Empty critter={course.critter} mood="sleepy"><strong>Not linked to Canvas</strong>Files show up here for courses that come from a Canvas sync.</Empty>;
  }
  if (!connected) {
    return <Empty critter={course.critter} mood="sleepy"><strong>Canvas isn't connected</strong><a href="#/settings">Connect Canvas in Settings</a> to see this course's files.</Empty>;
  }
  if (state.name === "loading") return <p className="muted" role="status">Fetching files from Canvas…</p>;
  if (state.name === "error") {
    return (
      <div className="stack">
        <div className="err" role="alert">{state.message}</div>
        <div><Btn icon="sync" onClick={load}>Try again</Btn></div>
      </div>
    );
  }

  const readable = state.files.filter((f) => READABLE.test(f.name));
  const others = state.files.length - readable.length;
  const shown = showAll ? state.files : readable;
  return (
    <div className="stack">
      <div className="row between">
        <span className="small">Make flashcards straight from your course's slides and notes. Newest files first.</span>
        <Btn icon="sync" onClick={load}>Refresh</Btn>
      </div>
      {others > 0 && (
        <label className="row small">
          <input type="checkbox" className="pix-check" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          <span>Show other files too ({others})</span>
        </label>
      )}
      {shown.length === 0 ? (
        <Empty critter={course.critter} mood="sleepy">
          <strong>{state.files.length === 0 ? "No files in this course" : "No PDFs or Word files here"}</strong>
          {state.files.length === 0 ? "Some teachers put files in Modules instead. Download them from Canvas and use Make cards from a file." : "Tick the box above to see the other files."}
        </Empty>
      ) : (
        <ul>
          {shown.map((f) => (
            <li key={f.id} className="file-row">
              <div className="file-name">
                <strong>{f.name}</strong>
                <div className="small muted">{[size(f.size), f.updatedAt && `updated ${fmtDay(localDay(new Date(f.updatedAt)))}`, !f.available && "locked"].filter(Boolean).join(" · ")}</div>
              </div>
              {READABLE.test(f.name) && f.available && (
                <Btn icon="cards" onClick={() => setMaking({ courseCanvasId: canvasId, id: f.id, name: f.name })}>Make cards</Btn>
              )}
              {domain && <a className="btn" href={`https://${domain}/courses/${canvasId}/files/${f.id}`} target="_blank" rel="noreferrer noopener">Open in Canvas ↗</a>}
            </li>
          ))}
        </ul>
      )}
      {making && <CardsFromFile courseId={course.id} canvasFile={making} onClose={() => setMaking(null)} />}
    </div>
  );
}
