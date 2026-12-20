import { useCallback, useEffect, useState } from "react";
import {
  dueCounts, dueQueue, intervalLabel, isDue, isStruggling, MASTERY_ORDER, masteryCounts, masteryOf, neverPractised, NEW_PER_SESSION, recordGrade, schedule,
  type Grade, type Mastery,
} from "../../shared/srs";
import { cardTopics, sameTopic } from "../../shared/exams";
import type { Card } from "../../shared/types";
import { fmtDay, today } from "../lib/dates";
import { createCard, useStore } from "../store";
import { Critter } from "../ui/Pixel";
import { MathText } from "../ui/MathText";
import { Btn, CourseSelect, CourseTag, Empty, Field, Meter, Win } from "../ui/kit";
import { CardField, TopicInput } from "./CardField";
import { CardsFromFile } from "./CardsFromFile";

const MASTERY_LABEL: Record<Mastery, string> = { easy: "Easy", good: "Okay", hard: "Hard", again: "Again", new: "Not practised" };

/** How you rated each card the last time you practised it. */
export function MasteryBar({ cards }: { cards: Card[] }) {
  const counts = masteryCounts(cards);
  const parts = MASTERY_ORDER.filter((m) => counts[m] > 0);
  const summary = parts.map((m) => `${counts[m]} ${MASTERY_LABEL[m].toLowerCase()}`).join(" · ");
  if (cards.length === 0) return null;
  return (
    <div className="mastery-wrap">
      <div className="mastery" role="img" aria-label={`Last ratings: ${summary}`}>
        {parts.map((m) => <i key={m} className={`m-${m}`} style={{ flexGrow: counts[m] }} />)}
      </div>
      <div className="small muted">{summary}</div>
    </div>
  );
}

const GradeChip = ({ card }: { card: Card }) => {
  const m = masteryOf(card);
  return <span className={`chip m-${m}`} title={card.lastPracticed ? `Last practised ${fmtDay(card.lastPracticed)}` : undefined}>{MASTERY_LABEL[m]}</span>;
};

export function AddCardForm({ fixedCourse }: { fixedCourse?: string }) {
  const courses = useStore((s) => s.ws.courses);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [topic, setTopic] = useState("");
  const [courseState, setCourse] = useState("");
  const courseId = fixedCourse ?? (courseState || courses[0]?.id || "");
  if (courses.length === 0) return null;
  return (
    <form className="form-grid" onSubmit={(e) => {
      e.preventDefault();
      if (!front.trim() || !back.trim()) return;
      createCard({ courseId, front: front.trim(), back: back.trim(), topic: topic.trim() || undefined }, today());
      setFront(""); setBack("");
    }}>
      <CardField label="Question" value={front} onChange={setFront} />
      <CardField label="Answer" value={back} onChange={setBack} />
      {!fixedCourse && <Field label="Course"><CourseSelect value={courseId} onChange={setCourse} /></Field>}
      <Field label="Topic (optional)"><TopicInput courseId={courseId} value={topic} onChange={setTopic} placeholder="e.g. Eigenvalues" /></Field>
      <Btn type="submit" icon="plus" variant="primary" disabled={!front.trim() || !back.trim()}>Add card</Btn>
    </form>
  );
}

/** The card's topic as a chip. Click it to change the topic; an empty box removes it. */
function TopicChip({ card }: { card: Card }) {
  const update = useStore((s) => s.update);
  const [value, setValue] = useState<string | null>(null);
  if (value === null) {
    return (
      <button type="button" className={`chip chip-topic ${card.topic ? "" : "chip-empty"}`} title="Change the topic" onClick={() => setValue(card.topic ?? "")}>
        {card.topic || "+ topic"}
      </button>
    );
  }
  const save = () => {
    const topic = value.trim() || undefined;
    if (topic !== card.topic) update((d) => { const c = d.cards.find((x) => x.id === card.id); if (c) c.topic = topic; });
    setValue(null);
  };
  return (
    <TopicInput
      courseId={card.courseId} value={value} onChange={setValue} autoFocus aria-label="Topic" className="topic-input"
      onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } if (e.key === "Escape") setValue(null); }}
    />
  );
}

type CardSort = "due" | "newest" | "hardest";
const SORTS: Record<CardSort, string> = { due: "Due soonest", newest: "Newest first", hardest: "Hardest first" };
/** Lower is harder: cards you last got wrong, then hard ones, then unpractised ones. */
const HARDNESS: Record<Mastery, number> = { again: 0, hard: 1, new: 2, good: 3, easy: 4 };
const NO_TOPIC = "\u0000none";

/**
 * Every card with search, sorting and a topic filter, so a big deck stays easy to work through.
 * scope is the course id, or "all" on the Flashcards page, and is used for "Practise these".
 */
export function CardList({ cards, showCourse, scope }: { cards: Card[]; showCourse?: boolean; scope: string }) {
  const setToast = useStore((s) => s.setToast);
  const ws = useStore((s) => s.ws);
  const update = useStore((s) => s.update);
  const [hardOnly, setHardOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<CardSort>("due");
  const [topic, setTopic] = useState("");
  if (cards.length === 0) return <Empty><strong>No cards yet</strong>Add one above, or select text in a note and press "Make card".</Empty>;
  // The course filter only applies to the mixed list on the Flashcards page.
  const hiddenCourses = new Set(showCourse ? ws.prefs.hiddenCardCourses ?? [] : []);
  const visible = cards.filter((c) => !hiddenCourses.has(c.courseId));
  const hardCount = visible.filter(isStruggling).length;
  const topics = cardTopics(visible);
  const pickedTopic = topic === NO_TOPIC || topics.some((t) => t.topic === topic) ? topic : "";
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = visible
    .filter((c) => !hardOnly || isStruggling(c))
    .filter((c) => !pickedTopic || (pickedTopic === NO_TOPIC ? !c.topic?.trim() : sameTopic(c.topic, pickedTopic)))
    .filter((c) => words.every((w) => `${c.front} ${c.back} ${c.topic ?? ""}`.toLowerCase().includes(w)))
    .sort((a, b) => sort === "due" ? a.due.localeCompare(b.due)
      : sort === "newest" ? b.createdAt.localeCompare(a.createdAt)
      : HARDNESS[masteryOf(a)] - HARDNESS[masteryOf(b)] || b.lapses - a.lapses);
  const decks = showCourse ? ws.courses.filter((course) => cards.some((c) => c.courseId === course.id)) : [];
  const toggleCourse = (id: string) => update((d) => {
    const ids = d.prefs.hiddenCardCourses ?? [];
    d.prefs.hiddenCardCourses = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
  });
  return (
    <div className="stack">
      {decks.length > 0 && (
        <div className="card-filter" role="group" aria-label="Show cards from">
          <span className="small">Show cards from:</span>
          {decks.map((course) => (
            <button
              key={course.id} type="button" className="task-course" data-color={course.color}
              aria-pressed={!hiddenCourses.has(course.id)} title={course.name} onClick={() => toggleCourse(course.id)}
            >
              <Critter kind={course.critter} size={16} />
              <span>{course.code || course.name}</span>
              <span className="muted">{cards.filter((c) => c.courseId === course.id).length}</span>
            </button>
          ))}
          {hiddenCourses.size > 0 && (
            <button type="button" className="linkish small" onClick={() => update((d) => { d.prefs.hiddenCardCourses = []; })}>Show all</button>
          )}
        </div>
      )}
      <div className="card-tools">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search questions, answers and topics" aria-label="Search cards" />
        {topics.length > 0 && (
          <select value={pickedTopic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic">
            <option value="">All topics</option>
            {topics.map((t) => <option key={t.topic} value={t.topic}>{t.topic} ({t.count})</option>)}
            <option value={NO_TOPIC}>No topic</option>
          </select>
        )}
        <select value={sort} onChange={(e) => setSort(e.target.value as CardSort)} aria-label="Sort">
          {(Object.keys(SORTS) as CardSort[]).map((k) => <option key={k} value={k}>{SORTS[k]}</option>)}
        </select>
      </div>
      <div className="row between">
        {hardCount > 0 ? (
          <label className="row small">
            <input type="checkbox" className="pix-check" checked={hardOnly} onChange={(e) => setHardOnly(e.target.checked)} />
            <span>Only show cards you found hard ({hardCount})</span>
          </label>
        ) : <span />}
        <span className="row small muted">
          {shown.length === visible.length ? `${shown.length} card${shown.length === 1 ? "" : "s"}` : `${shown.length} of ${visible.length} cards`}
          {pickedTopic && pickedTopic !== NO_TOPIC && shown.length > 0 && <a className="btn" href={topicPracticeHref(scope, pickedTopic)}>Practise {pickedTopic}</a>}
        </span>
      </div>
      {shown.length === 0 && <p className="muted small">{visible.length === 0 ? "No cards to show. Pick a course above to see its cards." : "No card matches. Try another search or topic."}</p>}
      <ul>
        {shown.map((c) => (
          <li key={c.id} className="card-row">
            <div><strong><MathText text={c.front} /></strong></div>
            <div className="muted"><MathText text={c.back} /></div>
            <div className="row">
              {showCourse && <CourseTag course={ws.courses.find((x) => x.id === c.courseId)} />}
              <TopicChip card={c} />
              <GradeChip card={c} />
              <span className="chip">{isDue(c, today()) ? "Due now" : `Due ${fmtDay(c.due)}`}</span>
            </div>
            <button className="mini" aria-label={`Delete card ${c.front}`} onClick={() => {
              const at = ws.cards.findIndex((x) => x.id === c.id);
              update((d) => { d.cards = d.cards.filter((x) => x.id !== c.id); });
              setToast("Deleted the card.", () => update((d) => { d.cards.splice(Math.min(at, d.cards.length), 0, c); }));
            }}>×</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CardsView() {
  const ws = useStore((s) => s.ws);
  const now = today();
  // Practise all takes on at most NEW_PER_SESSION new cards in total, so this isn't the sum of the decks' counts.
  const { session: totalDue, waiting: totalWaiting } = dueCounts(ws.cards, now);
  const [fromFile, setFromFile] = useState(false);
  return (
    <>
      <Win title="Flashcard decks" icon="cards" color="lilac">
        <div className="stack">
          <div className="row between">
            <span>{totalDue === 0 ? "Nothing to review today." : <><strong>{totalDue} card{totalDue === 1 ? "" : "s"}</strong> ready across your courses{totalWaiting > 0 && `, and ${totalWaiting} more new waiting`}.</>}</span>
            <span className="row">
              {ws.courses.length > 0 && <Btn icon="upload" onClick={() => setFromFile(true)}>Make cards from a file</Btn>}
              {totalDue > 0
                ? <a className="btn btn-primary" href="#/practice/all">Practise all</a>
                : ws.cards.length > 0 && <a className="btn" href="#/practice/all/extra">Practise anyway</a>}
            </span>
          </div>
          {ws.courses.map((course) => {
            const cards = ws.cards.filter((c) => c.courseId === course.id);
            const { session: due, waiting } = dueCounts(cards, now);
            const hard = cards.filter(isStruggling).length;
            return (
              <div className="deck" data-color={course.color} key={course.id}>
                <Critter kind={course.critter} size={36} />
                <div className="stack" style={{ gap: 4 }}>
                  <div><strong>{course.name}</strong><div className="small muted">{cards.length} card{cards.length === 1 ? "" : "s"}, {due} due{waiting > 0 && ` (${waiting} more new waiting)`}</div></div>
                  <MasteryBar cards={cards} />
                </div>
                <div className="deck-done">
                  {cards.length === 0 && <span className="small muted">No cards yet</span>}
                  {due > 0 && <a className="btn" href={`#/practice/${course.id}`}>Practise</a>}
                  {hard > 0 && <a className="btn" href={`#/practice/${course.id}/hard`}>Hard ones ({hard})</a>}
                  {cards.length > 0 && due === 0 && <a className="btn" href={`#/practice/${course.id}/extra`}>Practise anyway</a>}
                </div>
              </div>
            );
          })}
        </div>
      </Win>
      <Win title="Add a card" icon="plus" collapseId="addcard"><AddCardForm /></Win>
      <Win title="All cards" icon="book" collapseId="allcards"><CardList cards={ws.cards} showCourse scope="all" /></Win>
      {fromFile && <CardsFromFile onClose={() => setFromFile(false)} />}
    </>
  );
}

/** Each button has its grade's colour, the same as in the card list and the round summary. */
const GRADES: { grade: Grade; label: string }[] = [
  { grade: "again", label: "Again" }, { grade: "hard", label: "Hard" },
  { grade: "good", label: "Okay" }, { grade: "easy", label: "Easy" },
];

/** Extra practice shuffles, so a repeat run isn't the same order. */
function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export type PracticeMode = "due" | "extra" | "hard" | "topic";

/** Link to practise one topic's cards, in one course or across all of them. */
export const topicPracticeHref = (scope: string, topic: string) => `#/practice/${scope}/topic/${encodeURIComponent(topic)}`;

/**
 * "due" reviews due cards and schedules each one's next review.
 * "extra" (every card), "hard" (cards last rated Again or Hard) and "topic" (one topic's cards) leave the schedule alone,
 * so studying ahead of an exam doesn't push cards weeks into the future.
 * Every mode remembers how you rated each card, which is what the progress bars show.
 */
export function PracticeView({ scope, mode, topic }: { scope: string; mode: PracticeMode; topic?: string }) {
  const cards = useStore((s) => s.ws.cards);
  const courses = useStore((s) => s.ws.courses);
  const update = useStore((s) => s.update);
  const [day] = useState(today);
  const inScope = cards.filter((c) => scope === "all" || c.courseId === scope);
  const pickQueue = () => (
    mode === "due" ? dueQueue(inScope, day)
      : shuffled(mode === "hard" ? inScope.filter(isStruggling) : mode === "topic" ? inScope.filter((c) => sameTopic(c.topic, topic)) : inScope)
  ).map((c) => c.id);
  // Due practice reviews the most overdue cards first, then takes on a limited number of new ones.
  // The queue is fixed when the session starts, so reviewing doesn't reshuffle it.
  const [queue, setQueue] = useState<string[]>(pickQueue);
  const [total, setTotal] = useState(queue.length);
  const [extra, setExtra] = useState(mode !== "due");
  const [finished, setFinished] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [tally, setTally] = useState<Record<Grade, number>>({ again: 0, hard: 0, good: 0, easy: 0 });
  const [trouble, setTrouble] = useState<string[]>([]);
  /**
   * What you jotted down for each card, like your guess before flipping it. Only for you: it's never graded,
   * and it's kept only while this practice page is open, so a card that comes back still has it.
   */
  const [scratch, setScratch] = useState<Record<string, string>>({});
  /** How things stood before each grade this round, so a wrong grade can be taken back. */
  const [history, setHistory] = useState<{ card: Card; queue: string[]; finished: number; tally: Record<Grade, number>; trouble: string[] }[]>([]);

  const card = cards.find((c) => c.id === queue[0]);
  const course = courses.find((c) => c.id === card?.courseId);

  const grade = useCallback((g: Grade) => {
    if (!card) return;
    setHistory((h) => [...h, { card, queue, finished, tally, trouble }]);
    update((d) => {
      const i = d.cards.findIndex((c) => c.id === card.id);
      if (i >= 0) d.cards[i] = recordGrade(extra ? d.cards[i] : schedule(d.cards[i], g, day), g, day);
    });
    setTally((t) => ({ ...t, [g]: t[g] + 1 }));
    if (g === "again" || g === "hard") setTrouble((list) => (list.includes(card.id) ? list : [...list, card.id]));
    setFlipped(false);
    setQueue((q) => (g === "again" ? [...q.slice(1), q[0]] : q.slice(1)));
    if (g !== "again") setFinished((n) => n + 1);
  }, [card, update, day, extra, queue, finished, tally, trouble]);

  const undo = useCallback(() => {
    const last = history.at(-1);
    if (!last) return;
    update((d) => {
      const i = d.cards.findIndex((c) => c.id === last.card.id);
      if (i >= 0) d.cards[i] = last.card;
    });
    setQueue(last.queue);
    setFinished(last.finished);
    setTally(last.tally);
    setTrouble(last.trouble);
    setHistory((h) => h.slice(0, -1));
    setFlipped(true);
  }, [history, update]);

  /**
   * Starts a fresh round. Rounds after the first never reschedule, since the cards were just reviewed,
   * except a round of new cards left over from due practice, which is scheduled and keeps their order.
   */
  function startRound(ids: string[], newCards = false) {
    setQueue(newCards ? ids : shuffled(ids));
    setTotal(ids.length);
    setExtra(!newCards);
    setFinished(0);
    setFlipped(false);
    setTally({ again: 0, hard: 0, good: 0, easy: 0 });
    setTrouble([]);
    setHistory([]);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Typing in your notes, or in the formula window, isn't a shortcut. Ctrl or Cmd + Enter flips the card from there.
      if (e.target instanceof HTMLElement && (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.closest("dialog"))) {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.target.closest("dialog")) { e.preventDefault(); setFlipped((f) => !f); }
        return;
      }
      if (e.target instanceof HTMLElement && /BUTTON|A/.test(e.target.tagName) && e.key === " ") return;
      if (e.key === " " && !flipped) { e.preventDefault(); setFlipped(true); }
      else if (flipped && ["1", "2", "3", "4"].includes(e.key)) grade(GRADES[Number(e.key) - 1].grade);
      else if (e.key === "u" || ((e.metaKey || e.ctrlKey) && e.key === "z")) { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flipped, grade, undo]);

  const undoButton = history.length > 0 && (
    <button type="button" className="linkish small" onClick={undo} title="Or press U">Undo last grade</button>
  );

  if (!card) {
    const troubleCards = trouble.map((id) => cards.find((c) => c.id === id)).filter((c): c is Card => !!c);
    const moreNew = mode === "due" ? inScope.filter((c) => isDue(c, day) && neverPractised(c)).slice(0, NEW_PER_SESSION) : [];
    return (
      <Win title="Practice" icon="cards" color="lilac">
        <div className="boot" style={{ padding: 28 }}>
          <Critter kind="bunny" size={96} full mood="happy" className="hop" />
          <div>{total === 0
            ? (inScope.length === 0 ? "There are no cards here yet." : mode === "hard" ? "No hard cards here right now. Nice work!" : mode === "topic" ? `No cards on ${topic} yet.` : "Nothing is due for review right now.")
            : `All done! You went through ${total} card${total === 1 ? "" : "s"}.`}</div>
          {total > 0 && (
            <div className="session-summary">
              <div className="row" style={{ justifyContent: "center" }} aria-label="Your ratings this round">
                {GRADES.map((g) => <span key={g.grade} className={`chip m-${g.grade}`}>{g.label} {tally[g.grade]}</span>)}
              </div>
              {troubleCards.length > 0 ? (
                <div className="trouble">
                  <strong>These gave you trouble:</strong>
                  <ul>{troubleCards.slice(0, 8).map((c) => <li key={c.id}><MathText text={c.front} /></li>)}</ul>
                  {troubleCards.length > 8 && <div className="small muted">and {troubleCards.length - 8} more</div>}
                </div>
              ) : <p className="small muted">No trouble cards this round.</p>}
              {extra && <p className="small muted">This round didn't change when cards come back for review.</p>}
            </div>
          )}
          <div className="row" style={{ justifyContent: "center" }}>
            <a className="btn" href="#/cards">Back to decks</a>
            {undoButton && <Btn onClick={undo}>Undo last grade</Btn>}
            {troubleCards.length > 0 && <Btn variant="primary" onClick={() => startRound(troubleCards.map((c) => c.id))}>Practise these {troubleCards.length} again</Btn>}
            {moreNew.length > 0 && <Btn variant={troubleCards.length ? undefined : "primary"} onClick={() => startRound(moreNew.map((c) => c.id), true)}>Learn {moreNew.length} more new card{moreNew.length === 1 ? "" : "s"}</Btn>}
            {total > 0 && mode !== "due" && <Btn variant={troubleCards.length ? undefined : "primary"} onClick={() => startRound(pickQueue())}>Go again</Btn>}
            {total === 0 && mode !== "extra" && inScope.length > 0 && <a className="btn btn-primary" href={`#/practice/${scope}/extra`}>Practise anyway</a>}
          </div>
        </div>
      </Win>
    );
  }

  return (
    <Win title={mode === "hard" ? "Hard cards" : mode === "topic" ? `Topic: ${topic}` : extra ? "Extra practice" : "Practice"} icon="cards" color={course?.color} onClose={() => { location.hash = "/cards"; }}>
      <Meter value={finished} max={total} label="Cards finished" />
      <div className="row between small muted" style={{ marginTop: 4 }}>
        <span className="row" style={{ gap: 8 }}>{finished} of {total} done{extra ? " · your review schedule won't change" : ""}{undoButton}</span>
        <span>{course?.name}</span>
      </div>
      <div className="flip-stage" data-color={course?.color}>
        <div className="flash-wrap">
          {course && <Critter kind={course.critter} size={48} mood={flipped ? "happy" : "normal"} className="flash-buddy" />}
          <button className={`flash ${flipped ? "back" : ""}`} onClick={() => setFlipped(!flipped)} aria-label={flipped ? "Show question" : "Show answer"}>
            <span className="flash-side">{flipped ? "Answer" : "Question"}</span>
            <span aria-live="polite"><MathText text={flipped ? card.back : card.front} /></span>
          </button>
        </div>
      </div>
      <div className="scratch">
        <CardField
          key={card.id} label={flipped ? "Your notes: compare them with the answer" : "Your notes (only for you, never graded)"} rows={3}
          value={scratch[card.id] ?? ""} onChange={(v) => setScratch((s) => ({ ...s, [card.id]: v }))}
        />
      </div>
      {flipped ? (
        <div className="grades">
          {GRADES.map((g) => (
            <Btn key={g.grade} className={`m-${g.grade}`} onClick={() => grade(g.grade)}>
              {g.label}<small>{extra ? (g.grade === "again" ? "repeat it" : "next card") : intervalLabel(card, g.grade, day)}</small>
            </Btn>
          ))}
        </div>
      ) : (
        <p className="small muted" style={{ textAlign: "center", marginTop: 14 }}>Write your guess in the notes if you like. Press space or click the card to flip it (Ctrl or Cmd + Enter while writing). Then use keys 1 to 4 to grade, and U to undo.</p>
      )}
    </Win>
  );
}
