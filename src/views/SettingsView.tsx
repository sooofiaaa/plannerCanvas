import { useState } from "react";
import type { ConnectionStatus, Wallpaper } from "../../shared/types";
import { emptyWorkspace } from "../../shared/types";
import { api, useStore } from "../store";
import { Btn, ConfirmDialog, Field, Win } from "../ui/kit";

function CanvasCard() {
  const status = useStore((s) => s.status);
  const setStatus = useStore((s) => s.setStatus);
  const syncNow = useStore((s) => s.syncNow);
  const syncing = useStore((s) => s.syncing);
  const demo = useStore((s) => s.ws.demo);
  const lastSync = useStore((s) => s.ws.lastSyncAt);
  const [domain, setDomain] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(undefined);
    try {
      setStatus(await api<ConnectionStatus>("/api/canvas/connect", { method: "POST", json: { domain, token } }));
      setToken("");
      await syncNow();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setStatus(await api<ConnectionStatus>("/api/canvas", { method: "DELETE" }));
  }

  return (
    <Win title="Canvas" icon="sync" color="teal">
      {status?.canvas.connected ? (
        <div className="stack">
          <div className="row"><span className="status-pill ok">Connected</span><span>{status.canvas.userName} at {status.canvas.domain}</span></div>
          {lastSync && <div className="small muted">Last synced {new Date(lastSync).toLocaleString("en-GB")}</div>}
          <div className="row">
            <Btn icon="sync" variant="primary" onClick={syncNow} disabled={syncing}>{syncing ? "Syncing…" : "Sync now"}</Btn>
            <Btn onClick={disconnect}>Disconnect</Btn>
          </div>
          <p className="small muted">Burrow only reads from Canvas. It never submits or changes anything.</p>
        </div>
      ) : (
        <form className="stack" onSubmit={connect}>
          <ol className="steps">
            <li>Open Canvas in your browser and go to <strong>Account → Settings</strong>.</li>
            <li>Under Approved Integrations, choose <strong>New Access Token</strong>.</li>
            <li>Copy the token and paste it below.</li>
          </ol>
          <Field label="Canvas address"><input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="canvas.university.edu" required /></Field>
          <Field label="Access token" hint="Stored only on this computer."><input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" required /></Field>
          {error && <div className="err" role="alert">{error}</div>}
          {demo && <p className="small muted">Your first sync replaces the sample data. Notes and flashcards you added to it go too; sample courses with your old exams are kept under Manage courses.</p>}
          <div><Btn type="submit" variant="primary" disabled={busy}>{busy ? "Connecting…" : "Connect and sync"}</Btn></div>
        </form>
      )}
    </Win>
  );
}

function TimeEditCard() {
  const status = useStore((s) => s.status);
  const setStatus = useStore((s) => s.setStatus);
  const syncNow = useStore((s) => s.syncNow);
  const syncing = useStore((s) => s.syncing);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(undefined);
    try {
      setStatus(await api<ConnectionStatus>("/api/timeedit/connect", { method: "POST", json: { url: link } }));
      setLink("");
      await syncNow();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Win title="TimeEdit schedule" icon="calendar" color="peach">
      {status?.timeedit.connected ? (
        <div className="stack">
          <div className="row"><span className="status-pill ok">Connected</span><span>{status.timeedit.host}</span></div>
          <div className="row">
            <Btn icon="sync" variant="primary" onClick={syncNow} disabled={syncing}>{syncing ? "Syncing…" : "Sync now"}</Btn>
            <Btn onClick={async () => setStatus(await api<ConnectionStatus>("/api/timeedit", { method: "DELETE" }))}>Disconnect</Btn>
          </div>
          <p className="small muted">Classes go to the course with the same course code. Classes already added stay when you disconnect.</p>
        </div>
      ) : (
        <form className="stack" onSubmit={connect}>
          <ol className="steps">
            <li>Open your schedule in TimeEdit with all your courses in it.</li>
            <li>Choose <strong>Subscribe</strong> (Prenumerera) and copy the link it shows.</li>
            <li>Paste the link below.</li>
          </ol>
          <Field label="Calendar link" hint="Stored only on this computer. Anyone with the link can see your schedule.">
            <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://cloud.timeedit.net/…/ri….ics" autoComplete="off" spellCheck={false} required />
          </Field>
          {error && <div className="err" role="alert">{error}</div>}
          <div><Btn type="submit" variant="primary" disabled={busy || !link.trim()}>{busy ? "Connecting…" : "Connect and sync"}</Btn></div>
        </form>
      )}
    </Win>
  );
}

function AiCard() {
  const status = useStore((s) => s.status);
  const setStatus = useStore((s) => s.setStatus);
  const [key, setKey] = useState("");
  const [error, setError] = useState<string>();
  async function save(value: string) {
    setError(undefined);
    try {
      setStatus(await api<ConnectionStatus>("/api/ai-key", { method: "PUT", json: { key: value } }));
      setKey("");
    } catch (err) { setError((err as Error).message); }
  }
  return (
    <Win title="Claude" icon="key" color="lilac">
      <div className="stack">
        <div className="row">
          <span className={`status-pill ${status?.ai.configured ? "ok" : ""}`}>{status?.ai.configured ? "Claude is on" : "Quick scan only"}</span>
          {status?.ai.configured && <span className="small muted">{status.ai.model}{status.ai.cardsModel && status.ai.cardsModel !== status.ai.model ? `, ${status.ai.cardsModel} for flashcards` : ""}</span>}
        </div>
        <p className="small">With a Claude API key, Pip reads full syllabi in Swedish or English, including scanned PDFs, turns old exams into practice runs and makes flashcards from your slides. Files are sent to Anthropic's API to be read, and each one is billed to your API account. Flashcards use a cheaper model and cost the least.</p>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (key.trim()) void save(key); }}>
          <Field label="Claude API key" hint={<>Create one at <a href="https://platform.claude.com" target="_blank" rel="noreferrer noopener">platform.claude.com</a>. Stored only on this computer.</>}>
            <input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
          </Field>
          {error && <div className="err" role="alert">{error}</div>}
          <div className="row">
            <Btn type="submit" variant="primary" disabled={!key.trim()}>Save key</Btn>
            {status?.ai.configured && <Btn onClick={() => void save("")}>Remove key</Btn>}
          </div>
        </form>
      </div>
    </Win>
  );
}

const WALLS: Wallpaper[] = ["strawberry", "mint", "lemon", "lilac"];

export function SettingsView() {
  const ws = useStore((s) => s.ws);
  const update = useStore((s) => s.update);
  const replace = useStore((s) => s.replace);
  const [erasing, setErasing] = useState(false);

  function exportData() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(ws, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `burrow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="settings">
      <CanvasCard />
      <TimeEditCard />
      <AiCard />
      <Win title="Wallpaper" icon="heart">
        <div className="wall-pick">
          {WALLS.map((w) => (
            <button key={w} data-wall={w} aria-pressed={ws.prefs.wallpaper === w} onClick={() => update((d) => { d.prefs.wallpaper = w; })}>
              {w[0].toUpperCase() + w.slice(1)}
            </button>
          ))}
        </div>
      </Win>
      <Win title="Your data" icon="floppy">
        <div className="stack">
          <p className="small">Everything is saved in the <code>.data</code> folder on this computer.</p>
          <div className="row">
            <Btn onClick={exportData}>Download backup</Btn>
            <Btn variant="danger" icon="trash" onClick={() => setErasing(true)}>{ws.demo ? "Clear sample data" : "Erase everything"}</Btn>
          </div>
        </div>
        {erasing && (
          <ConfirmDialog
            title={ws.demo ? "Clear sample data" : "Erase everything"} action={ws.demo ? "Clear" : "Erase everything"}
            onClose={() => setErasing(false)} onConfirm={() => replace({ ...emptyWorkspace(), prefs: ws.prefs })}
          >{ws.demo ? "Clear the sample data and start with an empty desktop?" : "Delete all courses, including removed ones, and all notes, tasks, flashcards and old exams? This can't be undone."}</ConfirmDialog>
        )}
      </Win>
    </div>
  );
}
