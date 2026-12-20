import type { Card, Grade } from "./types";

export type { Grade };

const MIN_EASE = 1.3;

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return localDay(new Date(y, m - 1, d + n));
}

export function localDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Short steps while a card is being learned, and growing gaps once it's easy:
 * Again brings it back today, Hard tomorrow, Okay ("good") in 2 days, and only Easy pushes it further out,
 * 3 days, then 8, then by the card's ease each time. A card you find harder loses ease, so its gaps grow more slowly.
 */
export const HARD_DAYS = 1;
export const OKAY_DAYS = 2;

export function schedule(card: Card, grade: Grade, today: string): Card {
  if (grade === "again") {
    return {
      ...card,
      reps: 0,
      lapses: card.lapses + 1,
      intervalDays: 0,
      ease: Math.max(MIN_EASE, card.ease - 0.2),
      due: today,
    };
  }
  if (grade === "hard" || grade === "good") {
    const intervalDays = grade === "hard" ? HARD_DAYS : OKAY_DAYS;
    const ease = grade === "hard" ? Math.max(MIN_EASE, card.ease - 0.15) : card.ease;
    return { ...card, ease, intervalDays, due: addDays(today, intervalDays) };
  }
  const ease = card.ease + 0.15;
  const intervalDays = card.reps === 0 ? 3
    : card.reps === 1 ? 8
    : Math.max(card.intervalDays + 1, Math.round(card.intervalDays * ease));
  return { ...card, reps: card.reps + 1, ease, intervalDays, due: addDays(today, intervalDays) };
}

/** Remembers how you rated the card. Unlike schedule(), this also runs during extra practice. */
export function recordGrade(card: Card, grade: Grade, today: string): Card {
  const counts = card.gradeCounts ?? {};
  return { ...card, lastGrade: grade, lastPracticed: today, gradeCounts: { ...counts, [grade]: (counts[grade] ?? 0) + 1 } };
}

/**
 * True for a card you've never rated, in any kind of practice. Any trace of a review counts, including the
 * schedule fields, because cards graded before lastGrade and lastPracticed existed only have those.
 */
export function neverPractised(card: Card): boolean {
  return !card.lastGrade && !card.lastPracticed
    && !Object.values(card.gradeCounts ?? {}).some((n) => n > 0)
    && card.reps === 0 && card.lapses === 0 && card.intervalDays === 0;
}

export type Mastery = Grade | "new";
export const MASTERY_ORDER: Mastery[] = ["easy", "good", "hard", "again", "new"];

/**
 * "new" means never practised (see neverPractised). A card practised before grades were recorded has no
 * lastGrade, so it counts as Okay: it was reviewed, and nothing says it was hard or easy.
 */
export const masteryOf = (card: Card): Mastery =>
  card.lastGrade ?? (neverPractised(card) ? "new" : "good");

/** Cards you last rated Again or Hard. */
export const isStruggling = (card: Card) => card.lastGrade === "again" || card.lastGrade === "hard";

export function masteryCounts(cards: Card[]): Record<Mastery, number> {
  const out: Record<Mastery, number> = { easy: 0, good: 0, hard: 0, again: 0, new: 0 };
  for (const c of cards) out[masteryOf(c)]++;
  return out;
}

export function isDue(card: Card, today: string): boolean {
  return card.due <= today;
}


/** How many never-practised cards one due practice session takes on, so a big new deck can't crowd out reviews. */
export const NEW_PER_SESSION = 20;

/**
 * The queue for due practice: reviews of cards you've practised, most overdue first, then at most
 * `newLimit` never-practised cards in their current order. New cards left over stay due for the next session.
 */
export function dueQueue(cards: Card[], today: string, newLimit = NEW_PER_SESSION): Card[] {
  const due = cards.filter((c) => isDue(c, today));
  const reviews = due.filter((c) => !neverPractised(c)).sort((a, b) => a.due.localeCompare(b.due));
  return [...reviews, ...due.filter(neverPractised).slice(0, newLimit)];
}

/**
 * What due practice would take on now (`session`, the length of dueQueue), and how many due new cards
 * are left over for later (`waiting`), so the counts on screen match what Practise does.
 */
export function dueCounts(cards: Card[], today: string, newLimit = NEW_PER_SESSION): { session: number; waiting: number } {
  const session = dueQueue(cards, today, newLimit).length;
  return { session, waiting: cards.filter((c) => isDue(c, today)).length - session };
}

export function intervalLabel(card: Card, grade: Grade, today: string): string {
  const days = schedule(card, grade, today).intervalDays;
  if (days === 0) return "today";
  if (days === 1) return "1 day";
  if (days < 30) return `${days} days`;
  return `${Math.round(days / 30)} mo`;
}
