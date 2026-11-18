import { useRef, useState, type DragEvent } from "react";
import { cleanDrafts, type CardAmount, type CardDraftResult, type DraftCard } from "../../shared/cardDraft";
import { courseTopics } from "../../shared/exams";
import { today } from "../lib/dates";
import { api, createCard, useStore } from "../store";
import { MathText } from "../ui/MathText";
import { Critter, Icon } from "../ui/Pixel";
import { Btn, ConfirmDialog, CourseSelect, Dialog, Field } from "../ui/kit";
import { CanvasFilePicker } from "./CanvasFilePicker";
import { CardField, TopicInput } from "./CardField";

type Stage =
  | { name: "choose"; error?: string }
  | { name: "reading"; fileName: string }
  | { name: "review"; result: CardDraftResult };

/** A file picked on a course's Files tab. The server downloads it from Canvas. */
export interface CanvasFileRef { courseCanvasId: number; id: number; name: string }

const AMOUNT_LABEL: Record<CardAmount, string> = { few: "A few (about 10)", some: "Some (about 20)", many: "Lots (about 40)" };

/**
 * Drafts cards from a file with Claude. focus pre-fills what to focus on, such as a topic the
 * student loses points on in the exam room.
 */
export function CardsFromFile({ courseId, canvasFile, focus: initialFocus, onClose }: {
  courseId?: string; canvasFile?: CanvasFileRef; focus?: string; onClose: () => void;
}) {
  const courses = useStore((s) => s.ws.courses);
  const [course, setCourse] = useState(courseId ?? courses[0]?.id ?? "");
  const [stage, setStage] = useState<Stage>({ name: "choose" });
  const [leaving, setLeaving] = useState(false);
  // Drafted cards cost a Claude call, so closing the review asks first.
  const close = () => (stage.name === "review" ? setLeaving(true) : onClose());

  async function make(file: File | CanvasFileRef, amount: CardAmount, focus: string, images: boolean) {
    const { exams, cards } = useStore.getState().ws;
    const topics = courseTopics(exams ?? [], course, cards);
    const request = !(file instanceof File)
      ? () => api<CardDraftResult>("/api/cards/from-canvas", {
        method: "POST", json: { courseId: file.courseCanvasId, fileId: file.id, amount, focus, topics, images },
      })
      : () => {
        const form = new FormData();
        form.append("file", file);
        form.append("amount", amount);
        form.append("focus", focus);
        form.append("topics", JSON.stringify(topics));
        if (images) form.append("images", "1");
        return api<CardDraftResult>("/api/cards/from-file", { method: "POST", body: form });
      };
    setStage({ name: "reading", fileName: file.name });
    try {
      setStage({ name: "review", result: await request() });
    } catch (err) {
      setStage({ name: "choose", error: (err as Error).message });
    }
  }

  return (
    <Dialog title="Make cards from a file" icon="cards" onClose={close} wide>
      {stage.name === "choose" && (
        <Choose error={stage.error} course={course} setCourse={courseId ? undefined : setCourse} canvasFile={canvasFile} initialFocus={initialFocus} onMake={make} />
      )}
      {stage.name === "reading" && (
        <div className="boot" style={{ padding: 32 }} role="status">
          <Critter kind="bunny" size={84} full mood="happy" className="chew" />
          <div>Pip is writing cards from {stage.fileName}…</div>
          <div className="small muted">This can take a minute or two for long slides.</div>
        </div>
      )}
      {stage.name === "review" && (
        <Review result={stage.result} courseId={course} backLabel={canvasFile ? "Back" : "Use another file"} onBack={() => setStage({ name: "choose" })} onClose={onClose} />
      )}
      {leaving && stage.name === "review" && (
        <ConfirmDialog title="Throw away these cards?" action="Throw them away" onClose={() => setLeaving(false)} onConfirm={onClose}>
          None of the {stage.result.cards.length} drafted card{stage.result.cards.length === 1 ? " has" : "s have"} been added yet. Close anyway?
        </ConfirmDialog>
      )}
    </Dialog>
  );
}

function Choose({ error, course, setCourse, canvasFile: given, initialFocus, onMake }: {
  error?: string; course: string; setCourse?: (id: string) => void; canvasFile?: CanvasFileRef; initialFocus?: string;
  onMake: (f: File | CanvasFileRef, amount: CardAmount, focus: string, images: boolean) => void;
}) {
  const aiReady = useStore((s) => s.status?.ai.configured);
  const hasCourses = useStore((s) => s.ws.courses.length > 0);
  const courseCanvasId = useStore((s) => (s.status?.canvas.connected ? s.ws.courses.find((c) => c.id === course)?.canvasId : undefined));
  const [file, setFile] = useState<File | null>(null);
  const [picked, setPicked] = useState<CanvasFileRef | undefined>();
  const [picking, setPicking] = useState(false);
  const canvasFile = given ?? picked;
  const [amount, setAmount] = useState<CardAmount>("some");
  const [focus, setFocus] = useState(initialFocus ?? "");
  const [images, setImages] = useState(false);
  const name = (file ?? canvasFile)?.name ?? "";
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) setFile(f);
  };

  if (!aiReady) {
    return (
      <div className="warn">
        <strong>This needs a Claude API key.</strong> Claude reads the file and writes the cards. <a href="#/settings">Add a key in Settings</a>.
      </div>
    );
  }
  if (!hasCourses) return <p>Add a course first, so the cards have a deck to go in.</p>;
  if (picking && courseCanvasId !== undefined) {
    return (
      <CanvasFilePicker
        courseCanvasId={courseCanvasId} want="notes" onCancel={() => setPicking(false)}
        onPick={(s) => { if (s.kind === "canvas") { setPicked({ courseCanvasId: s.courseCanvasId, id: s.id, name: s.name }); setFile(null); } setPicking(false); }}
      />
    );
  }

  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); const f = file ?? canvasFile; if (f && course) onMake(f, amount, focus, images); }}>
      {canvasFile ? (
        <div className="warn" style={{ backgroundColor: "var(--face)" }}>
          <strong>{canvasFile.name}</strong>
          <div className="small muted">From Canvas. Burrow downloads it and sends it to Claude.</div>
          {!given && <button type="button" className="linkish small" onClick={() => setPicked(undefined)}>Choose another file</button>}
        </div>
      ) : <label
        className={`drop ${over ? "over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <input ref={input} type="file" accept=".pdf,.docx,.txt,.md" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <Icon name="upload" size={48} />
        <strong style={{ fontFamily: "var(--pixel)", fontSize: 19 }}>{file ? file.name : "Drop lecture slides or notes here"}</strong>
        <span className="muted small">{file ? "Click to choose a different file" : "or click to choose a PDF, DOCX, TXT or MD file (up to 20 MB)"}</span>
      </label>}
      {!canvasFile && courseCanvasId !== undefined && <div><Btn icon="book" onClick={() => setPicking(true)}>Choose from Canvas</Btn></div>}
      <div className="form-grid">
        {setCourse && <Field label="Deck"><CourseSelect value={course} onChange={(id) => { setPicked(undefined); setCourse(id); }} /></Field>}
        <Field label="How many cards">
          <select value={amount} onChange={(e) => setAmount(e.target.value as CardAmount)}>
            {(Object.keys(AMOUNT_LABEL) as CardAmount[]).map((a) => <option key={a} value={a}>{AMOUNT_LABEL[a]}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Focus on (optional)" hint="For example: only chapter 3, or definitions and theorems.">
        <input value={focus} onChange={(e) => setFocus(e.target.value)} maxLength={500} />
      </Field>
      {(!name || /\.pdf$/i.test(name)) && (
        <label className="row small">
          <input type="checkbox" className="pix-check" checked={images} onChange={(e) => setImages(e.target.checked)} />
          <span>Let Claude see the slides as pictures, for formulas, diagrams or handwriting. Costs a lot more; without it, Burrow sends only the text, unless the slides are mostly pictures.</span>
        </label>
      )}
      {error && <div className="err" role="alert">{error}</div>}
      <div className="row between">
        <span className="small muted">You'll check every card before it's added. PowerPoint files: save them as PDF first.</span>
        <Btn type="submit" variant="primary" icon="cards" disabled={!(file || canvasFile) || !course}>Make cards</Btn>
      </div>
    </form>
  );
}

function DraftRow({ card, courseId, picked, onPick, onChange }: {
  card: DraftCard; courseId: string; picked: boolean; onPick: (on: boolean) => void; onChange: (c: DraftCard) => void;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <li className={`draft ${picked ? "" : "is-off"}`}>
      <input type="checkbox" className="pix-check" checked={picked} onChange={(e) => onPick(e.target.checked)} aria-label={`Add card: ${card.front}`} />
      {editing ? (
        <div className="draft-edit">
          <CardField label="Question" value={card.front} onChange={(front) => onChange({ ...card, front })} autoFocus />
          <CardField label="Answer" value={card.back} onChange={(back) => onChange({ ...card, back })} rows={3} />
          <Field label="Topic"><TopicInput courseId={courseId} value={card.topic ?? ""} onChange={(topic) => onChange({ ...card, topic: topic || undefined })} /></Field>
          <div><Btn onClick={() => setEditing(false)} disabled={!card.front.trim() || !card.back.trim()}>Done</Btn></div>
        </div>
      ) : (
        <div className="draft-text">
          <div className="draft-front"><MathText text={card.front} /></div>
          <div className="draft-back"><MathText text={card.back} /></div>
          <div className="row">
            {card.topic && <span className="chip chip-topic">{card.topic}</span>}
            {card.duplicate && <span className="chip">Already in this deck</span>}
          </div>
        </div>
      )}
      {!editing && <button type="button" className="mini" aria-label={`Edit card: ${card.front}`} title="Edit" onClick={() => setEditing(true)}>✎</button>}
    </li>
  );
}

function Review({ result, courseId, backLabel, onBack, onClose }: {
  result: CardDraftResult; courseId: string; backLabel: string; onBack: () => void; onClose: () => void;
}) {
  const ws = useStore((s) => s.ws);
  const setToast = useStore((s) => s.setToast);
  const course = ws.courses.find((c) => c.id === courseId);
  const [cards, setCards] = useState(() => cleanDrafts(result.cards, ws.cards.filter((c) => c.courseId === courseId).map((c) => c.front)));
  const [picked, setPicked] = useState(() => cards.map((c) => !c.duplicate));
  const count = picked.filter((p, i) => p && cards[i].front.trim() && cards[i].back.trim()).length;

  function add() {
    const day = today();
    cards.forEach((c, i) => {
      if (picked[i] && c.front.trim() && c.back.trim()) createCard({ courseId, front: c.front.trim(), back: c.back.trim(), topic: c.topic?.trim() || undefined }, day);
    });
    setToast(`Added ${count} card${count === 1 ? "" : "s"} to ${course?.code || course?.name || "your deck"}.`);
    onClose();
  }

  return (
    <div className="stack">
      <div className="row between">
        <span><strong>{cards.length} card{cards.length === 1 ? "" : "s"}</strong> from {result.fileName}{course ? ` for ${course.code || course.name}` : ""}</span>
        <span className="row">
          <Btn onClick={() => setPicked(cards.map(() => true))}>Tick all</Btn>
          <Btn onClick={() => setPicked(cards.map(() => false))}>Untick all</Btn>
        </span>
      </div>
      {result.readAs === "text" && (
        <p className="small muted">Burrow sent only the text of this PDF to keep the cost down. If formulas or diagrams came out wrong, go back and tick "Let Claude see the slides as pictures".</p>
      )}
      {result.warnings.length > 0 && <div className="warn"><ul>{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>}
      <ul className="drafts">
        {cards.map((c, i) => (
          <DraftRow
            key={i} card={c} courseId={courseId} picked={picked[i]}
            onPick={(on) => setPicked((p) => p.map((x, j) => (j === i ? on : x)))}
            onChange={(next) => setCards((cs) => cs.map((x, j) => (j === i ? next : x)))}
          />
        ))}
      </ul>
      <div className="row between">
        <Btn onClick={onBack}>{backLabel}</Btn>
        <Btn variant="primary" icon="plus" disabled={count === 0} onClick={add}>Add {count} card{count === 1 ? "" : "s"}</Btn>
      </div>
    </div>
  );
}
