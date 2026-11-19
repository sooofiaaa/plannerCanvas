import { produce } from "immer";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { mergeCanvas, newCourse, removeCourses, type SyncSummary } from "../shared/merge";
import { localDay } from "../shared/srs";
import { mergeTimetable, type TimetableEvent, type TimetableSummary } from "../shared/timetable";
import type {
  CanvasSyncPayload, ConnectionStatus, Course, Note, Workspace,
} from "../shared/types";
import { emptyWorkspace } from "../shared/types";
import { sampleWorkspace } from "./lib/seed";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const headers = new Headers(rest.headers);
  headers.set("x-burrow", "1");
  if (json !== undefined) headers.set("content-type", "application/json");
  let res: Response;
  try {
    res = await fetch(path, { ...rest, headers, body: json !== undefined ? JSON.stringify(json) : rest.body });
  } catch {
    throw new ApiError("Couldn't reach the Burrow server. Is it running?", 0);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fallback = res.status >= 500 ? "Couldn't reach the Burrow server. Is it running?" : `Request failed (${res.status})`;
    throw new ApiError(body.error ?? fallback, res.status);
  }
  return body as T;
}

export const uid = () => crypto.randomUUID();

type SaveState = "saved" | "saving" | "conflict" | "error";

interface Store {
  ws: Workspace;
  rev: number;
  loaded: boolean;
  loadError?: string;
  saveState: SaveState;
  status: ConnectionStatus | null;
  syncing: boolean;
  toast: string | null;
  /** Puts back what the toast reports, like a deleted task. */
  toastUndo?: () => void;
  /** Counts toasts, so a new one with the same text still gets its own timer. */
  toastId: number;
  update: (fn: (draft: Workspace) => void) => void;
  replace: (ws: Workspace) => void;
  setToast: (t: string | null, undo?: () => void) => void;
  load: () => Promise<void>;
  refreshStatus: () => Promise<void>;
  setStatus: (s: ConnectionStatus) => void;
  syncNow: () => Promise<void>;
}

export const useStore = create<Store>((set, get) => ({
  ws: emptyWorkspace(),
  rev: 0,
  loaded: false,
  saveState: "saved",
  status: null,
  syncing: false,
  toast: null,
  toastId: 0,
  update: (fn) => set((s) => ({ ws: produce(s.ws, fn) })),
  replace: (ws) => set({ ws }),
  setToast: (toast, undo) => set((s) => ({ toast, toastUndo: undo, toastId: s.toastId + 1 })),
  setStatus: (status) => set({ status }),
  load: async () => {
    try {
      const stored = await api<{ rev: number; data: Workspace | null }>("/api/workspace");
      set({ ws: stored.data ?? sampleWorkspace(), rev: stored.rev, loaded: true, loadError: undefined });
      if (!stored.data) scheduleSave();
    } catch (err) {
      set({ loadError: (err as Error).message });
    }
    await get().refreshStatus();
  },
  refreshStatus: async () => {
    try { set({ status: await api<ConnectionStatus>("/api/status") }); } catch { /* shown by load error */ }
  },
  /** Syncs whatever is connected. Canvas runs first so new courses exist before classes are matched to them. */
  syncNow: async () => {
    if (get().syncing) return;
    set({ syncing: true });
    const messages: string[] = [];
    const { status } = get();
    if (status?.canvas.connected) {
      try {
        const skip = (get().ws.removed ?? []).flatMap((r) => r.course.canvasId ?? []);
        const payload = await api<CanvasSyncPayload>("/api/canvas/sync", { method: "POST", json: { skip } });
        const { workspace, summary } = mergeCanvas(get().ws, payload, uid, new Date().toISOString());
        set({ ws: workspace });
        messages.push(syncMessage(summary, payload.warnings));
      } catch (err) {
        messages.push(`Canvas: ${(err as Error).message}`);
      }
    }
    if (status?.timeedit.connected) {
      try {
        const { events } = await api<{ events: TimetableEvent[] }>("/api/timeedit/sync", { method: "POST" });
        const { workspace, summary } = mergeTimetable(get().ws, events, uid, localDay(new Date()));
        set({ ws: workspace });
        messages.push(timetableMessage(summary));
      } catch (err) {
        messages.push(`TimeEdit: ${(err as Error).message}`);
      }
    }
    set({ syncing: false });
    get().setToast(messages.join(" ") || "Connect Canvas or TimeEdit in Settings to sync.");
  },
}));

function syncMessage(s: SyncSummary, warnings: string[]): string {
  const base = `Synced ${s.courses} course${s.courses === 1 ? "" : "s"}: ${s.newTasks} new deadline${s.newTasks === 1 ? "" : "s"}, ${s.newAnnouncements} new announcement${s.newAnnouncements === 1 ? "" : "s"}.`;
  const graded = s.newGrades ? `${base} ${s.newGrades} new result${s.newGrades === 1 ? "" : "s"} on the Grading tab.` : base;
  const kept = s.keptSamples
    ? `${graded} The sample course${s.keptSamples === 1 ? " with your exams is" : "s with your exams are"} kept on the Manage courses page, under Removed courses.`
    : graded;
  return warnings.length ? `${kept} Some data was skipped: ${warnings[0]}` : kept;
}

function timetableMessage(s: TimetableSummary): string {
  const parts = [`${s.added} class${s.added === 1 ? "" : "es"} added`, `${s.updated} updated`];
  if (s.cancelled) parts.push(`${s.cancelled} cancelled`);
  const base = `TimeEdit: ${parts.join(", ")}.`;
  return s.unmatched.length
    ? `${base} ${s.unmatched.length} course${s.unmatched.length === 1 ? "" : "s"} in TimeEdit didn't match one here (${s.unmatched.slice(0, 3).join(", ")}). Add them as courses with the same code to see those classes.`
    : base;
}

/* Autosave: debounced, one request at a time, stops on a revision conflict. */
let timer: ReturnType<typeof setTimeout> | undefined;
let inFlight = false;
let again = false;

function scheduleSave() {
  clearTimeout(timer);
  useStore.setState({ saveState: "saving" });
  timer = setTimeout(flush, 400);
}

async function flush() {
  timer = undefined;
  if (inFlight) { again = true; return; }
  inFlight = true;
  const { ws, rev } = useStore.getState();
  try {
    const result = await api<{ rev: number }>("/api/workspace", { method: "PUT", json: { rev, data: ws } });
    useStore.setState({ rev: result.rev, saveState: again || timer ? "saving" : "saved" });
  } catch (err) {
    again = false;
    timer = undefined;
    useStore.setState({ saveState: err instanceof ApiError && err.status === 409 ? "conflict" : "error" });
  } finally {
    inFlight = false;
    if (again) { again = false; flush(); }
  }
}

export const retrySave = scheduleSave;

useStore.subscribe((s, prev) => {
  if (s.loaded && prev.loaded && s.ws !== prev.ws && s.saveState !== "conflict") scheduleSave();
});

window.addEventListener("pagehide", () => {
  if (!timer) return;
  const { ws, rev } = useStore.getState();
  void fetch("/api/workspace", {
    method: "PUT", keepalive: true,
    headers: { "content-type": "application/json", "x-burrow": "1" },
    body: JSON.stringify({ rev, data: ws }),
  });
});

/* Actions shared between views */
export function addCourse(fields: Partial<Course> & { name: string }): string {
  const id = uid();
  useStore.getState().update((d) => { d.courses.push(newCourse(d, id, fields)); });
  return id;
}

export function removeFromDesk(ids: string[]) {
  const { update, setToast } = useStore.getState();
  update((d) => removeCourses(d, ids, new Date().toISOString()));
  setToast(`Removed ${ids.length} course${ids.length === 1 ? "" : "s"}. You can restore from Manage courses.`);
}

export function createNote(courseId: string, lectureId?: string, title = "Untitled note"): string {
  const id = uid();
  const now = new Date().toISOString();
  const note: Note = { id, courseId, lectureId, title, html: "", createdAt: now, updatedAt: now };
  useStore.getState().update((d) => { d.notes.push(note); });
  return id;
}

export function createCard(fields: { courseId: string; lectureId?: string; noteId?: string; front: string; back: string; topic?: string }, today: string) {
  useStore.getState().update((d) => {
    d.cards.push({
      id: uid(), ...fields, due: today, intervalDays: 0, ease: 2.5, reps: 0, lapses: 0,
      createdAt: new Date().toISOString(),
    });
  });
}

/** A broken link like "%E0%A4" would otherwise throw and freeze navigation. */
function safeDecode(part: string): string {
  try { return decodeURIComponent(part); } catch { return part; }
}

/* Hash routing: #/courses/abc/schedule -> ["courses", "abc", "schedule"] */
function parseHash(): string[] {
  return location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(safeDecode);
}

export function useRoute(): string[] {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => { setRoute(parseHash()); document.querySelector(".desk-main")?.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export const go = (path: string) => { location.hash = path; };
