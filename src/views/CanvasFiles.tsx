import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { FILES_FRESH_MS, type CanvasFile, type Course, type CourseFiles } from "../../shared/types";
import { fmtDay, localDay } from "../lib/dates";
import { api, useStore } from "../store";
import { Btn, Empty } from "../ui/kit";
import { CardsFromFile, type CanvasFileRef } from "./CardsFromFile";

/** The file types Claude can read for flashcards. */
export const READABLE = /\.(pdf|docx|txt|md)$/i;

function size(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("en-GB", { maximumFractionDigits: 1 })} MB`;
}

export type FilesState =
  | { name: "loading" }
  | { name: "error"; message: string }
  /** checking: asking Canvas for a newer list in the background. problem: that check failed. */
  | ({ name: "ready"; checking: boolean; problem?: string } & CourseFiles);

/**
 * A course's Canvas files. The server remembers each list, so it shows at once; a list older than
 * ten minutes is then checked against Canvas in the background and swapped in when it arrives.
 */
export function useCourseFiles(canvasId: number | undefined, enabled = true) {
  const [state, setState] = useState<FilesState>({ name: "loading" });
  const request = useRef(0);
  const load = useCallback((fresh: boolean) => {
    if (canvasId === undefined || !enabled) return;
    const n = ++request.current;
    setState((s) => (s.name === "ready" ? { ...s, checking: true, problem: undefined } : { name: "loading" }));
    api<CourseFiles>(`/api/canvas/courses/${canvasId}/files${fresh ? "?fresh=1" : ""}`)
      .then((list) => {
        if (n !== request.current) return;
        const stale = !fresh && Date.now() - Date.parse(list.fetchedAt) > FILES_FRESH_MS;
        setState({ name: "ready", checking: false, ...list });
        if (stale) load(true);
      })
      .catch((err: Error) => {
        if (n !== request.current) return;
        setState((s) => (s.name === "ready" ? { ...s, checking: false, problem: err.message } : { name: "error", message: err.message }));
      });
  }, [canvasId, enabled]);
  useEffect(() => { load(false); return () => { request.current++; }; }, [load]);
  return { state, refresh: () => load(true) };
}

/** "just now", "5 min ago", "2 h ago". */
export function fetchedAgo(iso: string, now = Date.now()): string {
  const min = Math.round((now - Date.parse(iso)) / 60_000);
  if (min < 1) return "just now";
  return min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
}
type Order = "newest" | "module";

/** What was opened last time in this course's Files tab. */
function remembered(canvasId: number | undefined): Record<string, boolean> {
  try {
    const saved = JSON.parse(localStorage.getItem(`burrow.files.${canvasId}`) ?? "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

/** A section or page that folds open and shut, with how many files it holds. */
function Fold({ title, count, level, open, onToggle, children }: {
  title: string; count: number; level: 3 | 4; open: boolean; onToggle: (open: boolean) => void; children: ReactNode;
}) {
  return (
    <details className={`fold fold-${level}`} open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary><span className="fold-title">{title}</span> <span className="small muted">{count} file{count === 1 ? "" : "s"}</span></summary>
      {children}
    </details>
  );
}

/** Within a section: files placed straight in it first, then each page's files under the page's title. */
function byPage(files: CanvasFile[]): { page?: string; files: CanvasFile[] }[] {
  const pages = [...new Set(files.flatMap((f) => f.page ?? []))];
  return [{ files: files.filter((f) => !f.page) }, ...pages.map((page) => ({ page, files: files.filter((f) => f.page === page) }))]
    .filter((p) => p.files.length);
}

/** Lists the course's files live from Canvas. Nothing is downloaded until you make cards from one. */
export function CanvasFilesTab({ course }: { course: Course }) {
  const connected = useStore((s) => s.status?.canvas.connected);
  const domain = useStore((s) => s.status?.canvas.domain);
  const canvasId = course.canvasId;
  const { state, refresh } = useCourseFiles(canvasId, !!connected);
  const [showAll, setShowAll] = useState(false);
  const [making, setMaking] = useState<CanvasFileRef | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [opened, setOpened] = useState<Record<string, boolean>>(() => remembered(canvasId));
  const setOpen = (next: Record<string, boolean>) => {
    setOpened(next);
    try { localStorage.setItem(`burrow.files.${canvasId}`, JSON.stringify(next)); } catch { /* only a convenience */ }
  };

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
        <div><Btn icon="sync" onClick={refresh}>Try again</Btn></div>
      </div>
    );
  }

  const readable = state.files.filter((f) => READABLE.test(f.name));
  const others = state.files.length - readable.length;
  const shown = showAll ? state.files : readable;
  const inModules = state.modules.length > 0 && state.files.some((f) => f.module);
  // When Files is turned off, every file comes from a module or page, and the course's own order reads best.
  const by: Order = inModules ? order ?? (state.files.every((f) => f.module) ? "module" : "newest") : "newest";
  const groups = by === "module"
    ? [...state.modules.map((m) => ({ title: m, files: shown.filter((f) => f.module === m) })), { title: "Only in Files", files: shown.filter((f) => !f.module) }]
    // Files from modules and pages come after the Files tab's own, so the dates are sorted here. Undated ones go last.
    : [{ title: "", files: [...shown].sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")) }];

  const sections = groups.filter((g) => g.files.length);
  // Few sections start open; with many, they start shut so the list is easy to scan.
  const isOpen = (key: string, byDefault: boolean) => opened[key] ?? byDefault;
  // The browser also reports a fold's first opening, so only real changes are saved.
  const toggle = (key: string, byDefault: boolean, value: boolean) => { if (isOpen(key, byDefault) !== value) setOpen({ ...opened, [key]: value }); };
  const foldKeys = by === "module" ? sections.flatMap((g) => [`s:${g.title}`, ...byPage(g.files).flatMap((p) => p.page ? [`p:${g.title}/${p.page}`] : [])]) : [];
  const allOpen = sections.every((g) => isOpen(`s:${g.title}`, sections.length <= 3));

  const row = (f: CanvasFile) => (
    <li key={f.id} className="file-row">
      <div className="file-name">
        <strong>{f.name}</strong>
        <div className="small muted">{[f.size > 0 && size(f.size), f.updatedAt && `updated ${fmtDay(localDay(new Date(f.updatedAt)))}`, by === "newest" && [f.module, f.page].filter(Boolean).join(" › "), !f.available && "locked"].filter(Boolean).join(" · ")}</div>
      </div>
      {READABLE.test(f.name) && f.available && (
        <Btn icon="cards" onClick={() => setMaking({ courseCanvasId: canvasId, id: f.id, name: f.name })}>Make cards</Btn>
      )}
      {domain && <a className="btn" href={`https://${domain}/courses/${canvasId}/files/${f.id}`} target="_blank" rel="noreferrer noopener">Open in Canvas ↗</a>}
    </li>
  );

  return (
    <div className="stack">
      <div className="row between">
        <span className="small">Make flashcards straight from your course's slides and notes, wherever the course keeps them: Files, Modules, Pages or the overview.</span>
        <div className="row">
          <span className="small muted" role="status">{state.checking ? "Checking Canvas for new files…" : `Listed ${fetchedAgo(state.fetchedAt)}`}</span>
          <Btn icon="sync" onClick={refresh} disabled={state.checking}>Refresh</Btn>
        </div>
      </div>
      {state.problem && <div className="warn">Couldn't check Canvas for new files, so this is the list from {fetchedAgo(state.fetchedAt)}: {state.problem}</div>}
      <div className="row">
        {inModules && (
          <div className="seg" role="group" aria-label="Order">
            <button type="button" aria-pressed={by === "newest"} onClick={() => setOrder("newest")}>Newest first</button>
            <button type="button" aria-pressed={by === "module"} onClick={() => setOrder("module")}>By section</button>
          </div>
        )}
        {by === "module" && sections.length > 1 && (
          <Btn onClick={() => setOpen(Object.fromEntries(foldKeys.map((k) => [k, !allOpen])))}>{allOpen ? "Close all" : "Open all"}</Btn>
        )}
        {others > 0 && (
          <label className="row small">
            <input type="checkbox" className="pix-check" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
            <span>Show other files too ({others})</span>
          </label>
        )}
      </div>
      {shown.length === 0 ? (
        <Empty critter={course.critter} mood="sleepy">
          <strong>{state.files.length === 0 ? "No files in this course" : "No PDFs or Word files here"}</strong>
          {state.files.length === 0 ? "Canvas lists none in Files, Modules, Pages or the course overview. Download the file from Canvas and use Make cards from a file." : "Tick the box above to see the other files."}
        </Empty>
      ) : by === "newest" ? (
        <ul>{groups[0].files.map(row)}</ul>
      ) : sections.map((g) => {
        const pages = byPage(g.files);
        const named = pages.filter((p) => p.page);
        return (
          <Fold key={g.title} title={g.title} count={g.files.length} level={3}
            open={isOpen(`s:${g.title}`, sections.length <= 3)} onToggle={(v) => toggle(`s:${g.title}`, sections.length <= 3, v)}>
            {pages.map((p) => p.page ? (
              <div key={p.page} className="file-page">
                <Fold title={p.page} count={p.files.length} level={4}
                  open={isOpen(`p:${g.title}/${p.page}`, named.length <= 3)} onToggle={(v) => toggle(`p:${g.title}/${p.page}`, named.length <= 3, v)}>
                  <ul>{p.files.map(row)}</ul>
                </Fold>
              </div>
            ) : <ul key="">{p.files.map(row)}</ul>)}
          </Fold>
        );
      })}
      {making && <CardsFromFile courseId={course.id} canvasFile={making} onClose={() => setMaking(null)} />}
    </div>
  );
}
