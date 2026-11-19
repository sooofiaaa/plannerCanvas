import { useEffect, useState } from "react";
import { Critter, Icon, type IconName } from "./ui/Pixel";
import { Btn } from "./ui/kit";
import { retrySave, useRoute, useStore } from "./store";
import { Dashboard } from "./views/Dashboard";
import { CourseView } from "./views/CourseView";
import { CalendarView } from "./views/CalendarView";
import { TasksView } from "./views/TasksView";
import { NotesView } from "./views/NotesView";
import { CardsView, PracticeView } from "./views/CardsView";
import { SettingsView } from "./views/SettingsView";
import { ManageCoursesView } from "./views/ManageCoursesView";
import { GradesView } from "./views/GradesView";
import { ExamDetail, ExamPractice, ExamRoom } from "./views/ExamRoom";

/** short is the label on a phone, where all eight have to fit in one row. */
const NAV: { href: string; key: string; label: string; short?: string; icon: IconName }[] = [
  { href: "#/", key: "", label: "Desktop", short: "Home", icon: "home" },
  { href: "#/calendar", key: "calendar", label: "Calendar", short: "Cal", icon: "calendar" },
  { href: "#/tasks", key: "tasks", label: "Tasks", icon: "tasks" },
  { href: "#/notes", key: "notes", label: "Notes", icon: "note" },
  { href: "#/cards", key: "cards", label: "Flashcards", short: "Cards", icon: "cards" },
  { href: "#/exams", key: "exams", label: "Exam room", short: "Exams", icon: "exam" },
  { href: "#/grades", key: "grades", label: "Grades", icon: "star" },
  { href: "#/settings", key: "settings", label: "Settings", short: "Setup", icon: "gear" },
];

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20_000);
    return () => clearInterval(t);
  }, []);
  return <time>{now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</time>;
}

const SAVE_LABEL = { saved: "Saved", saving: "Saving…", error: "Not saved!", conflict: "Not saved!" };

function Taskbar() {
  const saveState = useStore((s) => s.saveState);
  const status = useStore((s) => s.status);
  const syncing = useStore((s) => s.syncing);
  const syncNow = useStore((s) => s.syncNow);
  const courses = useStore((s) => s.ws.courses);
  const route = useRoute();
  return (
    <footer className="taskbar">
      <a className="brand" href="#/" aria-label="Burrow home">
        <Critter kind="bunny" size={24} mood="happy" />
        <span className="brand-name">Burrow</span>
      </a>
      <nav className="task-courses" aria-label="Courses">
        {courses.map((c) => (
          <a
            key={c.id} className="task-course" data-color={c.color} href={`#/courses/${c.id}`} title={c.name}
            aria-current={route[0] === "courses" && route[1] === c.id ? "page" : undefined}
          >
            <Critter kind={c.critter} size={20} />
            <span>{c.code || c.name}</span>
          </a>
        ))}
      </nav>
      {(status?.canvas.connected || status?.timeedit.connected) && (
        <Btn icon="sync" onClick={syncNow} disabled={syncing}>{syncing ? "Syncing…" : "Sync"}</Btn>
      )}
      <div className="tray">
        <span className="row" style={{ gap: 4 }} role="status">
          <Icon name="floppy" size={15} />
          <span className={saveState === "conflict" || saveState === "error" ? "save-conflict" : ""}>{SAVE_LABEL[saveState]}</span>
        </span>
        <Clock />
      </div>
    </footer>
  );
}

function Toast() {
  const toast = useStore((s) => s.toast);
  const undo = useStore((s) => s.toastUndo);
  const id = useStore((s) => s.toastId);
  const setToast = useStore((s) => s.setToast);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), undo ? 10_000 : 7000);
    return () => clearTimeout(t);
  }, [toast, undo, id, setToast]);
  if (!toast) return null;
  return (
    <div className="toast" role="status">
      <Critter kind="bunny" size={28} mood="happy" />
      <span>{toast}</span>
      {undo && <Btn onClick={() => { undo(); setToast(null); }}>Undo</Btn>}
      <button className="mini" aria-label="Dismiss" onClick={() => setToast(null)}>×</button>
    </div>
  );
}

function Page({ route }: { route: string[] }) {
  switch (route[0]) {
    case "courses": return <CourseView courseId={route[1]} tab={route[2]} />;
    case "calendar": return <CalendarView initialDay={route[1]} />;
    case "tasks": return <TasksView />;
    case "notes": return <NotesView noteId={route[1]} />;
    case "cards": return <CardsView />;
    case "practice": return (
      <PracticeView
        key={route.join("/")} scope={route[1] ?? "all"} topic={route[2] === "topic" ? route[3] : undefined}
        mode={route[2] === "extra" || route[2] === "hard" || (route[2] === "topic" && route[3]) ? (route[2] as "extra" | "hard" | "topic") : "due"}
      />
    );
    case "settings": return <SettingsView />;
    case "manage": return <ManageCoursesView />;
    case "grades": return <GradesView />;
    case "exams":
      if (!route[1]) return <ExamRoom />;
      if (route[1] === "for") return <ExamRoom key={route[2]} courseFilter={route[2]} />;
      return route[2] === "practice" ? <ExamPractice key={route[1]} examId={route[1]} /> : <ExamDetail key={route[1]} examId={route[1]} />;
    default: return <Dashboard />;
  }
}

export default function App() {
  const route = useRoute();
  const loaded = useStore((s) => s.loaded);
  const loadError = useStore((s) => s.loadError);
  const load = useStore((s) => s.load);
  const saveState = useStore((s) => s.saveState);
  const wallpaper = useStore((s) => s.ws.prefs.wallpaper);

  useEffect(() => { void load(); }, [load]);

  if (!loaded) {
    return (
      <div className="boot">
        <Critter kind="bunny" size={96} full mood={loadError ? "sleepy" : "happy"} className={loadError ? "" : "hop"} />
        <div>{loadError ?? "Digging your burrow…"}</div>
        {loadError && <Btn onClick={() => void load()}>Try again</Btn>}
      </div>
    );
  }

  const section = route[0] === "practice" ? "cards" : route[0] ?? "";
  return (
    <div className="desk" data-wall={wallpaper}>
      <nav className="desk-icons" aria-label="Main">
        {NAV.map((n) => (
          <a key={n.key} className="desk-icon" href={n.href} aria-current={section === n.key ? "page" : undefined}>
            <Icon name={n.icon} size={40} />
            <span className="lbl-long">{n.label}</span>
            <span className="lbl-short" aria-hidden>{n.short ?? n.label}</span>
          </a>
        ))}
      </nav>
      <main className="desk-main">
        <div className="desk-inner">
          {saveState === "conflict" && (
            <div className="banner" role="alert">
              <span>Burrow was changed in another tab, so this tab stopped saving to protect your newer work.</span>
              <Btn onClick={() => location.reload()}>Reload</Btn>
            </div>
          )}
          {saveState === "error" && (
            <div className="banner" role="alert">
              <span>Your latest changes couldn't be saved. Check that the Burrow server is running.</span>
              <Btn onClick={retrySave}>Try again</Btn>
            </div>
          )}
          <Page route={route} />
        </div>
      </main>
      <Taskbar />
      <Toast />
    </div>
  );
}
