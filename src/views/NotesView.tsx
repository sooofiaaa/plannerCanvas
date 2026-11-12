import { Mathematics } from "@tiptap/extension-mathematics";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";
import type { Note } from "../../shared/types";
import { fmtDay, today } from "../lib/dates";
import { createCard, createNote, go, useStore } from "../store";
import { Btn, ConfirmDialog, CourseSelect, Dialog, Empty, Field, Win } from "../ui/kit";
import { CardField } from "./CardField";
import { MathDialog } from "./MathDialog";

function CardFromNote({ note, back, onClose }: { note: Note; back: string; onClose: () => void }) {
  const [front, setFront] = useState("");
  const [answer, setAnswer] = useState(back);
  const setToast = useStore((s) => s.setToast);
  return (
    <Dialog title="Make a flashcard" icon="cards" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        if (!front.trim() || !answer.trim()) return;
        createCard({ courseId: note.courseId, lectureId: note.lectureId, noteId: note.id, front: front.trim(), back: answer.trim() }, today());
        setToast("Flashcard added to this course.");
        onClose();
      }}>
        <CardField label="Question" rows={2} autoFocus value={front} onChange={setFront} />
        <CardField label="Answer" rows={3} value={answer} onChange={setAnswer} />
        <div className="row between"><span /><Btn type="submit" variant="primary" disabled={!front.trim() || !answer.trim()}>Add card</Btn></div>
      </form>
    </Dialog>
  );
}

function Editor({ note }: { note: Note }) {
  const update = useStore((s) => s.update);
  const [cardBack, setCardBack] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [math, setMath] = useState<{ latex: string; block: boolean; pos?: number } | null>(null);

  const edit = (fn: (n: Note) => void) => update((d) => {
    const n = d.notes.find((x) => x.id === note.id);
    if (n) { fn(n); n.updatedAt = new Date().toISOString(); }
  });

  const editor = useEditor({
    extensions: [
      StarterKit,
      Mathematics.configure({
        katexOptions: { throwOnError: false },
        inlineOptions: { onClick: (node, pos) => setMath({ latex: node.attrs.latex, block: false, pos }) },
        blockOptions: { onClick: (node, pos) => setMath({ latex: node.attrs.latex, block: true, pos }) },
      }),
    ],
    content: note.html,
    shouldRerenderOnTransaction: true,
    onUpdate: ({ editor: e }) => edit((n) => { n.html = e.getHTML(); }),
  });
  if (!editor) return null;

  const { from, to, empty } = editor.state.selection;
  // Formulas are single nodes with no text inside, so without this they'd vanish from flashcards.
  const selected = empty ? "" : editor.state.doc.textBetween(from, to, "\n", (node) => {
    if (node.attrs.latex === undefined) return "";
    const mark = node.type.name === "blockMath" ? "$$$" : "$$";
    return `${mark}${node.attrs.latex}${mark}`;
  }).trim();

  function saveMath(latex: string, block: boolean) {
    const pos = math?.pos;
    const chain = editor!.chain().focus();
    if (pos !== undefined) (block ? chain.updateBlockMath({ latex, pos }) : chain.updateInlineMath({ latex, pos })).run();
    else (block ? chain.deleteSelection().insertBlockMath({ latex }) : chain.deleteSelection().insertInlineMath({ latex })).run();
    setMath(null);
  }

  function removeMath() {
    if (math?.pos === undefined) return;
    const chain = editor!.chain().focus();
    (math.block ? chain.deleteBlockMath({ pos: math.pos }) : chain.deleteInlineMath({ pos: math.pos })).run();
    setMath(null);
  }

  const tools: [string, string, () => void, boolean][] = [
    ["B", "Bold", () => editor.chain().focus().toggleBold().run(), editor.isActive("bold")],
    ["I", "Italic", () => editor.chain().focus().toggleItalic().run(), editor.isActive("italic")],
    ["H1", "Heading", () => editor.chain().focus().toggleHeading({ level: 2 }).run(), editor.isActive("heading", { level: 2 })],
    ["H2", "Subheading", () => editor.chain().focus().toggleHeading({ level: 3 }).run(), editor.isActive("heading", { level: 3 })],
    ["•", "Bullet list", () => editor.chain().focus().toggleBulletList().run(), editor.isActive("bulletList")],
    ["1.", "Numbered list", () => editor.chain().focus().toggleOrderedList().run(), editor.isActive("orderedList")],
    ["“”", "Highlight box", () => editor.chain().focus().toggleBlockquote().run(), editor.isActive("blockquote")],
    ["<>", "Code", () => editor.chain().focus().toggleCode().run(), editor.isActive("code")],
    ["∑", "Insert math", () => setMath({ latex: selected, block: false }), false],
  ];

  return (
    <div className="stack">
      <input className="note-title" value={note.title} aria-label="Note title" onChange={(e) => edit((n) => { n.title = e.target.value; })} />
      <div className="form-grid">
        <Field label="Course"><CourseSelect value={note.courseId} onChange={(v) => edit((n) => { n.courseId = v; n.lectureId = undefined; })} /></Field>
      </div>
      <div className="editor">
        <div className="toolbar" role="toolbar" aria-label="Formatting">
          {tools.map(([label, name, run, on]) => (
            <button key={name} type="button" className={`tool ${on ? "on" : ""}`} title={name} aria-label={name} aria-pressed={on} onClick={run}>{label}</button>
          ))}
          <span style={{ flex: 1 }} />
          <Btn icon="cards" disabled={!selected} title={selected ? "" : "Select some text first"} onClick={() => setCardBack(selected)}>Make card from selection</Btn>
        </div>
        <EditorContent editor={editor} />
      </div>
      <div className="row between">
        <span className="small muted">Autosaves as you type</span>
        <Btn variant="danger" icon="trash" onClick={() => setConfirmingDelete(true)}>Delete note</Btn>
      </div>
      {confirmingDelete && (
        <ConfirmDialog
          title="Delete note" action="Delete note" onClose={() => setConfirmingDelete(false)}
          onConfirm={() => { update((d) => { d.notes = d.notes.filter((n) => n.id !== note.id); }); go("/notes"); }}
        >Delete “{note.title || "Untitled note"}”? This can't be undone.</ConfirmDialog>
      )}
      {math && <MathDialog initial={math.latex} block={math.block} editing={math.pos !== undefined} onSave={saveMath} onRemove={removeMath} onClose={() => setMath(null)} />}
      {cardBack !== null && <CardFromNote note={note} back={cardBack} onClose={() => setCardBack(null)} />}
    </div>
  );
}

export function NotesView({ noteId }: { noteId?: string }) {
  const ws = useStore((s) => s.ws);
  const [filter, setFilter] = useState("");
  const note = ws.notes.find((n) => n.id === noteId);
  const list = ws.notes.filter((n) => !filter || n.courseId === filter).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const courseName = (id: string) => { const c = ws.courses.find((x) => x.id === id); return c?.code || c?.name || ""; };
  const defaultCourse = filter || ws.courses[0]?.id;

  return (
    <div className="notes">
      <Win title="Notebook" icon="note" color="yellow">
        <div className="stack">
          <CourseSelect value={filter} onChange={setFilter} allLabel="All courses" />
          <Btn icon="plus" disabled={!defaultCourse} onClick={() => go(`/notes/${createNote(defaultCourse!)}`)}>New note</Btn>
          {list.length === 0 ? <p className="muted small">No notes here yet.</p> : (
            <ul>
              {list.map((n) => (
                <li key={n.id}>
                  <a className="note-item" href={`#/notes/${n.id}`} aria-current={n.id === noteId ? "page" : undefined}>
                    {n.title || "Untitled note"}
                    <small>{courseName(n.courseId)} · {fmtDay(n.updatedAt.slice(0, 10))}</small>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Win>
      <Win title={note ? note.title || "Untitled note" : "Notes"} icon="note">
        {note ? <Editor key={note.id} note={note} /> : <Empty><strong>Pick a note</strong>Or start a new one. Notes stay linked to their course and class.</Empty>}
      </Win>
    </div>
  );
}
