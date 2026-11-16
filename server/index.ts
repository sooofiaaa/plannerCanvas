import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import type { ConnectionStatus } from "../shared/types";
import { draftCards } from "./cards";
import { downloadCourseFile, listCourseFiles } from "./canvasFiles";
import { CanvasError, normalizeDomain, syncCanvas, verifyToken } from "./canvas";
import { loadSecrets, loadWorkspace, saveSecrets, saveWorkspace } from "./storage";
import { MAX_UPLOAD_BYTES, MODEL, parseSyllabus, SyllabusError } from "./syllabus";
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
    ai: { configured: Boolean(s.anthropicKey ?? process.env.ANTHROPIC_API_KEY), model: MODEL },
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
  return c.json(await status());
});

app.delete("/api/canvas", async (c) => {
  const { canvas: _removed, ...rest } = await loadSecrets();
  await saveSecrets(rest);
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
  return c.json({ files: await listCourseFiles(canvas.domain, canvas.token, id) });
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
  const { anthropicKey } = await loadSecrets();
  return c.json(await draftCards(file.name, new Uint8Array(await file.arrayBuffer()), anthropicKey ?? process.env.ANTHROPIC_API_KEY, { amount, focus }));
});

app.post("/api/cards/from-canvas", async (c) => {
  const body = await c.req.json<{ courseId?: unknown; fileId?: unknown; amount?: unknown; focus?: unknown }>();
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
  return c.json(await draftCards(file.name, file.bytes, key, { amount, focus }));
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
