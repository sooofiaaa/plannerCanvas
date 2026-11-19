import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { examFileIds } from "../shared/exams";
import type { ConnectionStatus } from "../shared/types";
import { CARDS_MODEL, draftCards } from "./cards";
import { courseFiles, downloadCourseFile, forgetCourseFiles } from "./canvasFiles";
import { CanvasError, normalizeDomain, syncCanvas, verifyToken } from "./canvas";
import { deleteExamFile, isExamFileId, loadSecrets, loadWorkspace, pruneExamFiles, readExamFile, saveExamFile, saveSecrets, saveWorkspace } from "./storage";
import { readAnswers, readExam, type Upload } from "./exams";
import { fileKind, MAX_UPLOAD_BYTES, MODEL, parseSyllabus, SyllabusError } from "./syllabus";
import { fetchTimetable } from "./timeedit";
import { fetchSyllabusPage } from "./webpage";

const PORT = Number(process.env.BURROW_API_PORT ?? 8787);
const app = new Hono();

// This server holds the student's tokens. Reject anything that isn't Burrow's own
// page on this machine: wrong Host blocks DNS rebinding, the custom header blocks
// cross-site form posts (browsers won't add it without a CORS preflight we never grant).
app.use("/api/*", async (c, next) => {
  const host = (c.req.header("host") ?? "").split(":")[0];
  if (host !== "localhost" && host !== "127.0.0.1") return c.json({ error: "Forbidden" }, 403);
  if (c.req.header("x-burrow") !== "1") return c.json({ error: "Forbidden" }, 403);
  await next();
});

app.onError((err, c) => {
  if (err instanceof CanvasError || err instanceof SyllabusError) {
    return c.json({ error: err.message }, err.status as 400);
  }
  // c.req.json() throws this for an empty or broken body.
  if (err instanceof SyntaxError) return c.json({ error: "Burrow couldn't read that request. Please try again." }, 400);
  console.error(err);
  return c.json({ error: "Something went wrong on the Burrow server." }, 500);
});

async function status(): Promise<ConnectionStatus> {
  const s = await loadSecrets();
  return {
    canvas: { connected: Boolean(s.canvas), domain: s.canvas?.domain, userName: s.canvas?.userName },
    ai: { configured: Boolean(s.anthropicKey ?? process.env.ANTHROPIC_API_KEY), model: MODEL, cardsModel: CARDS_MODEL },
    timeedit: { connected: Boolean(s.timeedit), host: s.timeedit?.host },
  };
}

app.get("/api/status", async (c) => c.json(await status()));

app.get("/api/workspace", async (c) => c.json((await loadWorkspace()) ?? { rev: 0, data: null }));
app.put("/api/workspace", async (c) => {
  const body = await c.req.json<{ rev: number; data: unknown }>();
  if (typeof body.rev !== "number" || typeof body.data !== "object" || body.data === null) {
    return c.json({ error: "Invalid workspace" }, 400);
  }
  const result = await saveWorkspace(body.rev, body.data);
  return c.json(result, result.ok ? 200 : 409);
});

app.post("/api/canvas/connect", async (c) => {
  const body = await c.req.json<{ domain?: string; token?: string }>();
  const token = body.token?.trim();
  if (!body.domain || !token) return c.json({ error: "Enter both your Canvas address and token." }, 400);
  const domain = normalizeDomain(body.domain);
  const userName = await verifyToken(domain, token);
  await saveSecrets({ ...(await loadSecrets()), canvas: { domain, token, userName } });
  forgetCourseFiles();
  return c.json(await status());
});

app.delete("/api/canvas", async (c) => {
  const { canvas: _removed, ...rest } = await loadSecrets();
  await saveSecrets(rest);
  forgetCourseFiles();
  return c.json(await status());
});

app.post("/api/canvas/sync", async (c) => {
  const { canvas } = await loadSecrets();
  if (!canvas) return c.json({ error: "Connect Canvas in Settings first." }, 400);
  const body = await c.req.json<{ skip?: unknown }>().catch(() => ({ skip: undefined }));
  const skip = Array.isArray(body.skip) ? body.skip.filter(Number.isInteger) as number[] : [];
  return c.json(await syncCanvas(canvas.domain, canvas.token, skip));
});

const canvasId = (v: unknown) => (typeof v === "number" || typeof v === "string") && /^\d{1,15}$/.test(String(v)) ? Number(v) : null;

app.get("/api/canvas/courses/:id/files", async (c) => {
  const { canvas } = await loadSecrets();
  if (!canvas) return c.json({ error: "Connect Canvas in Settings first." }, 400);
  const id = canvasId(c.req.param("id"));
  if (id === null) return c.json({ error: "Unknown course." }, 400);
  return c.json(await courseFiles(canvas.domain, canvas.token, id, c.req.query("fresh") === "1"));
});

app.post("/api/timeedit/connect", async (c) => {
  const { url } = await c.req.json<{ url?: string }>();
  if (!url?.trim()) return c.json({ error: "Paste your TimeEdit subscription link." }, 400);
  const { host, events } = await fetchTimetable(url);
  if (events.length === 0) return c.json({ error: "That calendar is empty. Check that your TimeEdit schedule has your courses in it." }, 422);
  await saveSecrets({ ...(await loadSecrets()), timeedit: { url: url.trim(), host } });
  return c.json(await status());
});

app.delete("/api/timeedit", async (c) => {
  const { timeedit: _removed, ...rest } = await loadSecrets();
  await saveSecrets(rest);
  return c.json(await status());
});

app.post("/api/timeedit/sync", async (c) => {
  const { timeedit } = await loadSecrets();
  if (!timeedit) return c.json({ error: "Connect TimeEdit in Settings first." }, 400);
  return c.json({ events: (await fetchTimetable(timeedit.url)).events });
});

app.put("/api/ai-key", async (c) => {
  const { key } = await c.req.json<{ key?: string }>();
  const { anthropicKey: _old, ...rest } = await loadSecrets();
  await saveSecrets(key?.trim() ? { ...rest, anthropicKey: key.trim() } : rest);
  return c.json(await status());
});

app.post("/api/syllabus/parse", async (c) => {
  const form = await c.req.parseBody();
  const file = form.file;
  if (!(file instanceof File)) return c.json({ error: "Please choose a file." }, 400);
  if (file.size > MAX_UPLOAD_BYTES) return c.json({ error: "That file is over 20 MB." }, 413);
  const { anthropicKey } = await loadSecrets();
  const key = anthropicKey ?? process.env.ANTHROPIC_API_KEY;
  return c.json(await parseSyllabus(file.name, new Uint8Array(await file.arrayBuffer()), key));
});

app.post("/api/cards/from-file", async (c) => {
  const form = await c.req.parseBody();
  const file = form.file;
  if (!(file instanceof File)) return c.json({ error: "Please choose a file." }, 400);
  if (file.size > MAX_UPLOAD_BYTES) return c.json({ error: "That file is over 20 MB." }, 413);
  const amount = form.amount === "few" || form.amount === "many" ? form.amount : "some";
  const focus = typeof form.focus === "string" ? form.focus : undefined;
  const topics = jsonList(form.topics).filter((t): t is string => typeof t === "string");
  const images = form.images === "1";
  const { anthropicKey } = await loadSecrets();
  return c.json(await draftCards(file.name, new Uint8Array(await file.arrayBuffer()), anthropicKey ?? process.env.ANTHROPIC_API_KEY, { amount, focus, topics, images }));
});

app.post("/api/cards/from-canvas", async (c) => {
  const body = await c.req.json<{ courseId?: unknown; fileId?: unknown; amount?: unknown; focus?: unknown; topics?: unknown; images?: unknown }>();
  const { canvas, anthropicKey } = await loadSecrets();
  if (!canvas) return c.json({ error: "Connect Canvas in Settings first." }, 400);
  const courseId = canvasId(body.courseId);
  const fileId = canvasId(body.fileId);
  if (courseId === null || fileId === null) return c.json({ error: "Pick a file first." }, 400);
  const key = anthropicKey ?? process.env.ANTHROPIC_API_KEY;
  if (!key) return c.json({ error: "Making cards from a file needs a Claude API key. Add one in Settings." }, 400);
  const amount = body.amount === "few" || body.amount === "many" ? body.amount : "some";
  const focus = typeof body.focus === "string" ? body.focus : undefined;
  const file = await downloadCourseFile(canvas.domain, canvas.token, courseId, fileId);
  const topics = Array.isArray(body.topics) ? body.topics.filter((t): t is string => typeof t === "string") : [];
  return c.json(await draftCards(file.name, file.bytes, key, { amount, focus, topics, images: body.images === true }));
});

/** Checks an uploaded exam or answer sheet. Throws a friendly error for files Burrow can't read. */
async function examUpload(file: unknown): Promise<Upload & { ext: string }> {
  if (!(file instanceof File)) throw new SyllabusError("Please choose a file.", 400);
  if (file.size > MAX_UPLOAD_BYTES) throw new SyllabusError("That file is over 20 MB.", 413);
  fileKind(file.name);
  return { name: file.name, ext: file.name.toLowerCase().split(".").pop()!, bytes: new Uint8Array(await file.arrayBuffer()) };
}

/**
 * An uploaded file, or a file from the course's Canvas given as "canvas:<course id>:<file id>",
 * which is downloaded here. Undefined when neither was sent.
 */
async function examSource(value: unknown): Promise<(Upload & { ext: string }) | undefined> {
  if (value instanceof File) return examUpload(value);
  const ids = typeof value === "string" ? value.match(/^canvas:(\d{1,15}):(\d{1,15})$/) : null;
  if (!ids) return undefined;
  const { canvas } = await loadSecrets();
  if (!canvas) throw new SyllabusError("Connect Canvas in Settings first.", 400);
  const file = await downloadCourseFile(canvas.domain, canvas.token, Number(ids[1]), Number(ids[2]));
  return { ...file, ext: file.name.toLowerCase().split(".").pop()! };
}

function jsonList(value: unknown): unknown[] {
  try { const v = JSON.parse(String(value ?? "[]")); return Array.isArray(v) ? v : []; } catch { return []; }
}

/** Stores an old exam, and its answer sheet if given, each uploaded or taken from Canvas. With a Claude key, also lists the questions and answers. */
app.post("/api/exams/read", async (c) => {
  const form = await c.req.parseBody();
  const [exam, solutions] = await Promise.all([examSource(form.file), examSource(form.solutions)]);
  if (!exam) throw new SyllabusError("Please choose a file.", 400);
  const topics = jsonList(form.topics).filter((t): t is string => typeof t === "string");
  const courseName = typeof form.courseName === "string" ? form.courseName : undefined;
  const { anthropicKey } = await loadSecrets();
  const key = anthropicKey ?? process.env.ANTHROPIC_API_KEY;
  const read = key ? await readExam(exam, solutions, key, { courseName, topics }) : null;
  const fileId = await saveExamFile(exam.ext, exam.bytes);
  const solutionsFile = solutions && { fileId: await saveExamFile(solutions.ext, solutions.bytes), fileName: solutions.name };
  return c.json({ fileId, fileName: exam.name, solutions: solutionsFile, draft: read?.draft ?? null, warnings: read?.warnings ?? [] });
});

/** Stores an answer sheet for a saved exam. With a Claude key, also matches an answer to each question. */
app.post("/api/exams/solutions", async (c) => {
  const form = await c.req.parseBody();
  const solutions = await examSource(form.solutions);
  if (!solutions) throw new SyllabusError("Please choose a file.", 400);
  const questions = jsonList(form.questions)
    .filter((q): q is { label: string; summary?: unknown } => typeof q === "object" && q !== null && typeof (q as { label?: unknown }).label === "string")
    .map((q) => ({ label: q.label, summary: typeof q.summary === "string" ? q.summary : undefined }));
  const { anthropicKey } = await loadSecrets();
  const key = anthropicKey ?? process.env.ANTHROPIC_API_KEY;
  const read = key && questions.length ? await readAnswers(solutions, key, questions) : null;
  const fileId = await saveExamFile(solutions.ext, solutions.bytes);
  return c.json({ fileId, fileName: solutions.name, answers: read?.answers ?? [], warnings: read?.warnings ?? [] });
});

const EXAM_TYPES: Record<string, string> = {
  pdf: "application/pdf", txt: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

app.get("/api/exams/files/:id", async (c) => {
  const id = c.req.param("id");
  const bytes = isExamFileId(id) ? await readExamFile(id) : null;
  if (!bytes) return c.json({ error: "That exam file is gone. Upload it again." }, 404);
  return c.body(bytes as Uint8Array<ArrayBuffer>, 200, {
    "content-type": EXAM_TYPES[id.split(".").pop()!],
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
  });
});

app.delete("/api/exams/files/:id", async (c) => {
  const id = c.req.param("id");
  if (!isExamFileId(id)) return c.json({ error: "Unknown file." }, 400);
  await deleteExamFile(id);
  return c.json({ ok: true });
});

app.post("/api/syllabus/parse-url", async (c) => {
  const { url } = await c.req.json<{ url?: string }>();
  if (!url?.trim()) return c.json({ error: "Enter the address of the syllabus page." }, 400);
  const page = await fetchSyllabusPage(url);
  const { anthropicKey } = await loadSecrets();
  return c.json(await parseSyllabus(page.name, page.bytes, anthropicKey ?? process.env.ANTHROPIC_API_KEY, page.kind));
});

if (existsSync("dist")) {
  app.use("/*", serveStatic({ root: "./dist" }));
  app.get("*", serveStatic({ path: "./dist/index.html" }));
}

serve({ fetch: app.fetch, port: PORT, hostname: "127.0.0.1" }, () => {
  console.log(`Burrow server on http://127.0.0.1:${PORT}`);
});

// Only with a saved workspace, so a missing or unreadable one never deletes anything.
loadWorkspace()
  .then(async (stored) => {
    if (!stored?.data || typeof stored.data !== "object") return;
    const pruned = await pruneExamFiles(examFileIds(stored.data as Parameters<typeof examFileIds>[0]));
    if (pruned) console.log(`Deleted ${pruned} exam file${pruned === 1 ? "" : "s"} no exam uses anymore.`);
  })
  .catch((err) => console.error("Couldn't tidy the exam files:", (err as Error).message));
