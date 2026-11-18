import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CardDraftSchema, cleanDrafts } from "../shared/cardDraft";
import { draftCards } from "./cards";

afterEach(() => vi.unstubAllGlobals());

/** Stands in for the Claude API: records each request and answers with the given cards. */
function fakeClaude(answer: unknown, stop_reason = "end_turn") {
  const requests: { url: string; body: any }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ url: String(input instanceof Request ? input.url : input), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({
      id: "msg_test", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason, stop_sequence: null,
      content: [{ type: "text", text: JSON.stringify(answer) }],
      usage: { input_tokens: 10, output_tokens: 10 },
    }), { headers: { "content-type": "application/json" } });
  }));
  return requests;
}

const notes = new TextEncoder().encode("Eigenvalues: Av = λv. The characteristic polynomial is det(A − λI).");

describe("cleanDrafts", () => {
  it("trims, drops empty and repeated cards, and flags cards already in the deck", () => {
    const out = cleanDrafts([
      { front: "  What is an eigenvalue? ", back: " λ with Av = λv " },
      { front: "what is an eigenvalue", back: "duplicate" },
      { front: "Empty answer", back: " " },
      { front: "Define $$\\det A$$", back: "The determinant" },
    ], ["Define $$\\det(A)$$", "DEFINE $$\\det A$$"]);
    expect(out).toEqual([
      { front: "What is an eigenvalue?", back: "λ with Av = λv", duplicate: false },
      { front: "Define $$\\det A$$", back: "The determinant", duplicate: true },
    ]);
  });

  it("has no nullable or union fields for the API to reject", () => {
    expect(JSON.stringify(betaZodOutputFormat(CardDraftSchema).schema)).not.toMatch(/anyOf|oneOf|"null"/);
  });
});

describe("draftCards", () => {
  it("sends the file and the student's wishes to Claude and returns cleaned cards", async () => {
    const requests = fakeClaude({
      cards: [{ front: "What is $$\\lambda$$ in $$Av = \\lambda v$$?", back: "An eigenvalue of A", topic: " Egenvärden " }, { front: "", back: "x", topic: "" }],
      warnings: ["", "Slide 4 is an image without text."],
    });
    const out = await draftCards("F8 eigenvalues.md", notes, "sk-test", { amount: "few", focus: "only definitions", topics: ["Egenvärden", "Baser"] });

    expect(out.cards).toEqual([{ front: "What is $$\\lambda$$ in $$Av = \\lambda v$$?", back: "An eigenvalue of A", topic: "Egenvärden", duplicate: false }]);
    expect(out.warnings).toEqual(["Slide 4 is an image without text."]);
    const { body } = requests[0];
    expect(body.model).toBe("claude-sonnet-5-5");
    expect(body.output_config.effort).toBe("low");
    expect(body.messages[0].content[0]).toMatchObject({ type: "document", source: { type: "text", data: expect.stringContaining("Av = λv") } });
    expect(body.messages[0].content[1].text).toMatch(/about 10 flashcards.*F8 eigenvalues\.md[\s\S]*only definitions[\s\S]*Existing topics for this course: Egenvärden; Baser/);
    expect(body.system).toContain("double dollar signs");
  });

  it("explains what to do without a key, with an unknown file type, or when Claude runs out of room", async () => {
    await expect(draftCards("a.md", notes, undefined, { amount: "some" })).rejects.toThrow(/needs a Claude API key/);
    await expect(draftCards("slides.pptx", notes, "sk-test", { amount: "some" })).rejects.toThrow(/PDF, DOCX, TXT and MD/);
    fakeClaude({ cards: [], warnings: [] }, "max_tokens");
    await expect(draftCards("a.md", notes, "sk-test", { amount: "many" })).rejects.toThrow(/fewer cards/);
    fakeClaude({ cards: [], warnings: [] });
    await expect(draftCards("a.md", notes, "sk-test", { amount: "some" })).rejects.toThrow(/didn't find anything/);
  });
});

/** A small PDF whose pages hold the given text. An empty string makes a page with no text, like a picture. */
function pdf(pages: string[]): Uint8Array {
  const objs: string[] = [];
  const add = (o: string) => { objs.push(o); return objs.length; };
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const pagesId = objs.length + 1 + pages.length * 2 + 1;
  const kids: number[] = [];
  for (const text of pages) {
    const stream = text ? `BT /F1 12 Tf 72 720 Td (${text}) Tj ET` : "";
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Contents ${content} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`));
  }
  const catalog = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  add(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`);
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

describe("reading PDFs for cards", () => {
  const slide = (n: number) => `Slide ${n}: the characteristic polynomial det(A - tI) gives the eigenvalues of A as its roots.`;
  const answer = { cards: [{ front: "Q", back: "A", topic: "T" }], warnings: [] };

  it("sends a PDF that's mostly text as its text, page by page", async () => {
    const requests = fakeClaude(answer);
    const out = await draftCards("F1.pdf", pdf([slide(1), slide(2), slide(3), slide(4)]), "sk-test", { amount: "few" });
    const doc = requests[0].body.messages[0].content[0];
    expect(out.readAs).toBe("text");
    expect(doc.source.type).toBe("text");
    expect(doc.source.data).toMatch(/--- Page 1 ---\nSlide 1[\s\S]*--- Page 4 ---\nSlide 4/);
  });
  it("sends the pages when many are pictures, or when asked to", async () => {
    let requests = fakeClaude(answer);
    let out = await draftCards("F2.pdf", pdf([slide(1), "", "", slide(4)]), "sk-test", { amount: "few" });
    expect([out.readAs, requests[0].body.messages[0].content[0].source.media_type]).toEqual(["pages", "application/pdf"]);
    requests = fakeClaude(answer);
    out = await draftCards("F1.pdf", pdf([slide(1), slide(2)]), "sk-test", { amount: "few", images: true });
    expect([out.readAs, requests[0].body.messages[0].content[0].source.media_type]).toEqual(["pages", "application/pdf"]);
  });
});
