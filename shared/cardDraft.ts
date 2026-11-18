import { z } from "zod";
import { normalize } from "./merge";

/** What Claude fills in. No nullable fields, so it stays well inside the API's schema limits. */
export const CardDraftSchema = z.object({
  cards: z.array(z.object({
    front: z.string().describe("The question or prompt. Short, one idea."),
    back: z.string().describe("The answer. As short as it can be while still complete."),
    topic: z.string().describe("The part of the course the card tests, in 1 to 4 words. Reuse one of the course's existing topics, spelled exactly the same, when one fits."),
  })),
  warnings: z.array(z.string()).describe("Anything the student should know, e.g. parts of the file that couldn't be read. Empty if none."),
});

export type CardDraftWire = z.infer<typeof CardDraftSchema>;

export const CARD_AMOUNTS = { few: 10, some: 20, many: 40 } as const;
export type CardAmount = keyof typeof CARD_AMOUNTS;

export interface DraftCard { front: string; back: string; topic?: string; duplicate: boolean }
export interface CardDraftResult {
  fileName: string; cards: DraftCard[]; warnings: string[];
  /** How a PDF was read: as its text (cheaper) or as pages Claude could see. */
  readAs?: "text" | "pages";
}

const MAX_CARDS = 80;

/** Trims, drops empty and repeated cards, and flags ones already in the deck so they start unticked. */
export function cleanDrafts(raw: (Omit<CardDraftWire["cards"][number], "topic"> & { topic?: string })[], existingFronts: readonly string[] = []): DraftCard[] {
  const existing = new Set(existingFronts.map(normalize));
  const seen = new Set<string>();
  const out: DraftCard[] = [];
  for (const c of raw) {
    const front = c.front.trim();
    const back = c.back.trim();
    const key = normalize(front);
    if (!front || !back || !key || seen.has(key)) continue;
    seen.add(key);
    out.push({ front, back, topic: c.topic?.trim().slice(0, 60) || undefined, duplicate: existing.has(key) });
    if (out.length === MAX_CARDS) break;
  }
  return out;
}
