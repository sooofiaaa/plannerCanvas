import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import type {
  CanvasAnnouncement, CanvasAssignment, CanvasCourse, CanvasSyncPayload,
} from "../shared/types";

export class CanvasError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

const privateRanges = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16],
] as const) privateRanges.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::1", 128], ["fc00::", 7], ["fe80::", 10]] as const) {
  privateRanges.addSubnet(net, bits, "ipv6");
}

/** Accepts "canvas.uni.se" or a pasted URL. Returns the bare hostname. */
export function normalizeDomain(raw: string): string {
  let host: string;
  try {
    const trimmed = raw.trim();
    host = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`).hostname.toLowerCase();
  } catch {
    throw new CanvasError("That doesn't look like a Canvas address.", 400);
  }
  if (isIP(host.replace(/^\[|\]$/g, "")) || !host.includes(".") || /\.(local|internal|localhost)$/.test(host)) {
    throw new CanvasError("Please use your school's public Canvas address, like canvas.university.edu.", 400);
  }
  return host;
}

/** The user's token gets sent to this host, so make sure it isn't on a private network. */
export async function assertPublicHost(host: string) {
  let addresses;
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    throw new CanvasError(`Couldn't find ${host}. Check the address.`, 400);
  }
  for (const { address, family } of addresses) {
    if (privateRanges.check(address, family === 6 ? "ipv6" : "ipv4")) {
      throw new CanvasError(`${host} points to a private network address.`, 400);
    }
  }
}

export function baseUrl(domain: string): { origin: string; dev: boolean } {
  const dev = process.env.CANVAS_DEV_ORIGIN;
  return dev ? { origin: dev, dev: true } : { origin: `https://${domain}`, dev: false };
}

export function nextLink(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(",")) {
    const m = part.match(/<([^>]+)>\s*;.*rel="?next"?/);
    if (m) return m[1];
  }
  return null;
}

export async function request(url: string, token: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new CanvasError("Couldn't reach Canvas. Check the address and your connection.");
  }
  // Canvas answers 401 both for a bad token and for "not allowed to see this". Only a bad token sends WWW-Authenticate.
  if (res.status === 401 && res.headers.has("www-authenticate")) throw new CanvasError("Canvas rejected that access token. It may be expired.", 401);
  if (res.status === 401) throw new CanvasError("Canvas denied access to this data.", 403);
  if (res.status === 403) throw new CanvasError("Canvas denied access to this data.", 403);
  if (!res.ok) throw new CanvasError(`Canvas answered with an error (${res.status}).`);
  return res;
}

/** Fetches every page. Only follows links on the same origin, so the token can't leak elsewhere. */
export async function getAll<T>(origin: string, path: string, token: string): Promise<T[]> {
  const out: T[] = [];
  let url: string | null = `${origin}${path}`;
  for (let page = 0; url && page < 50; page++) {
    const res: Response = await request(url, token);
    out.push(...((await res.json()) as T[]));
    const next = nextLink(res.headers.get("link"));
    if (next && new URL(next).origin !== origin) throw new CanvasError("Canvas sent an unexpected page link.");
    url = next;
  }
  return out;
}

export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  const entities: Record<string, string> = {
    "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'",
  };
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (e) => entities[e])
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

export async function verifyToken(domain: string, token: string): Promise<string> {
  const { origin, dev } = baseUrl(domain);
  if (!dev) await assertPublicHost(domain);
  const res = await request(`${origin}/api/v1/users/self/profile`, token);
  const me = (await res.json()) as { short_name?: string; name?: string };
  return me.short_name ?? me.name ?? "student";
}

interface RawCourse {
  id: number; name?: string; course_code?: string; access_restricted_by_date?: boolean;
  term?: { name?: string }; teachers?: { display_name: string }[];
}
interface RawAssignment {
  id: number; name: string; due_at: string | null; description: string | null; html_url?: string;
  points_possible?: number; published?: boolean;
  submission?: { submitted_at: string | null; workflow_state?: string };
}
interface RawSubmission {
  assignment_id: number; score: number | null; grade: string | null; graded_at: string | null;
  submission_comments?: { author_name?: string; comment: string; created_at: string }[];
}
interface RawAnnouncement {
  id: number; title: string; message: string; posted_at: string; html_url?: string;
  context_code: string; author?: { display_name?: string };
}

/** `skip` lists Canvas course ids the student removed, so old courses don't slow every sync. */
export async function syncCanvas(domain: string, token: string, skip: readonly number[] = []): Promise<CanvasSyncPayload> {
  const { origin, dev } = baseUrl(domain);
  if (!dev) await assertPublicHost(domain);

  const raw = await getAll<RawCourse>(
    origin,
    "/api/v1/courses?enrollment_state=active&state[]=available&per_page=100&include[]=term&include[]=teachers",
    token,
  );
  const courses: CanvasCourse[] = raw
    .filter((c) => !c.access_restricted_by_date && c.name && !skip.includes(c.id))
    .map((c) => ({
      canvasId: c.id,
      name: c.name!,
      code: c.course_code ?? "",
      term: c.term?.name && c.term.name !== "Default Term" ? c.term.name : undefined,
      teachers: (c.teachers ?? []).map((t) => t.display_name),
    }));

  const warnings: string[] = [];
  const assignments: CanvasAssignment[] = [];
  await Promise.all(courses.map(async (c) => {
    try {
      const list = await getAll<RawAssignment>(
        origin, `/api/v1/courses/${c.canvasId}/assignments?per_page=100&include[]=submission`, token,
      );
      for (const a of list) {
        if (a.published === false) continue;
        const st = a.submission?.workflow_state;
        assignments.push({
          canvasId: a.id,
          courseCanvasId: c.canvasId,
          title: a.name,
          due: a.due_at ?? undefined,
          description: htmlToText(a.description).slice(0, 4000) || undefined,
          url: a.html_url,
          points: a.points_possible,
          submitted: Boolean(a.submission?.submitted_at) || st === "submitted" || st === "graded",
        });
      }
    } catch (err) {
      warnings.push(`${c.name}: assignments unavailable (${(err as Error).message})`);
      return;
    }
    // Results and teacher comments. Canvas only returns scores the teacher has published.
    try {
      const subs = await getAll<RawSubmission>(
        origin, `/api/v1/courses/${c.canvasId}/students/submissions?include[]=submission_comments&per_page=100`, token,
      );
      const byAssignment = new Map(subs.map((x) => [x.assignment_id, x]));
      for (const a of assignments) {
        const sub = a.courseCanvasId === c.canvasId ? byAssignment.get(a.canvasId) : undefined;
        if (!sub) continue;
        a.score = sub.score ?? undefined;
        a.grade = sub.grade ?? undefined;
        a.gradedAt = sub.score !== null || sub.grade !== null ? sub.graded_at ?? undefined : undefined;
        const comments = (sub.submission_comments ?? [])
          .filter((m) => m.comment?.trim())
          .map((m) => ({ author: m.author_name, comment: m.comment.trim().slice(0, 4000), at: m.created_at }));
        if (comments.length) a.comments = comments;
      }
    } catch (err) {
      warnings.push(`${c.name}: grades unavailable (${(err as Error).message})`);
    }
  }));

  // Canvas limits this endpoint per request, so ask for courses in small batches.
  const announcements: CanvasAnnouncement[] = [];
  const start = new Date(Date.now() - 60 * 864e5).toISOString();
  const end = new Date(Date.now() + 864e5).toISOString();
  for (let i = 0; i < courses.length; i += 10) {
    const batch = courses.slice(i, i + 10);
    const contexts = batch.map((c) => `context_codes[]=course_${c.canvasId}`).join("&");
    try {
      const list = await getAll<RawAnnouncement>(
        origin,
        `/api/v1/announcements?${contexts}&start_date=${start}&end_date=${end}&per_page=100`,
        token,
      );
      for (const a of list) {
        announcements.push({
          canvasId: a.id,
          courseCanvasId: Number(a.context_code.replace("course_", "")),
          title: a.title,
          body: htmlToText(a.message).slice(0, 8000),
          postedAt: a.posted_at,
          url: a.html_url,
          author: a.author?.display_name,
        });
      }
    } catch (err) {
      warnings.push(`Announcements unavailable (${(err as Error).message})`);
    }
  }

  return { courses, assignments, announcements, warnings };
}
