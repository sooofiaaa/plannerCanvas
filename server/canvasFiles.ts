import type { CanvasFile, CourseFiles } from "../shared/types";
import { assertPublicHost, baseUrl, CanvasError, getAll, htmlToText, request } from "./canvas";
import { fileKind, MAX_UPLOAD_BYTES, SyllabusError } from "./syllabus";
import { readCapped } from "./webpage";

interface RawFile {
  id: number; display_name: string; size: number; "content-type"?: string; updated_at?: string;
  url?: string; locked_for_user?: boolean; hidden_for_user?: boolean;
}

interface RawModule { id: number; name: string; items?: RawItem[] }
interface RawItem { type: string; title: string; content_id?: number; page_url?: string }
interface RawPage { url: string; title: string; body?: string | null; front_page?: boolean }

/** Pages read one by one when Canvas won't list them with their text. Keeps a big course quick. */
const MAX_PAGE_READS = 40;

const NO_FILES = "Canvas won't list the files in this course, and none are linked in its modules, pages, overview or syllabus. Download the file from Canvas and use Make cards from a file instead.";
const MAX_REDIRECTS = 5;

/** Canvas answers this way when the teacher has turned a tab off, or it's hidden for students. */
const denied = (err: unknown) => err instanceof CanvasError && (err.status === 403 || /\(404\)/.test(err.message));

const toFile = (f: RawFile, place?: Pick<Placed, "module" | "page">): CanvasFile => ({
  id: f.id, name: f.display_name, size: f.size, contentType: f["content-type"] ?? "",
  updatedAt: f.updated_at, available: !f.locked_for_user && Boolean(f.url), module: place?.module, page: place?.page,
});

interface Placed { id: number; title: string; module: string; page?: string }

/** Canvas links a file as /courses/1/files/2, /files/2 or /api/v1/courses/1/files/2, with or without the host. */
const FILE_LINK = /\/(?:api\/v1\/)?(?:courses\/(\d+)\/)?files\/(\d+)(?![\d])/;

/** The files a page links to, in page order. Links to other courses' files are left out. */
export function linkedFiles(html: string, courseId: number): { id: number; title: string }[] {
  const out: { id: number; title: string }[] = [];
  for (const [, attrs, inner] of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const hit = attrs.match(FILE_LINK);
    if (!hit || (hit[1] && Number(hit[1]) !== courseId)) continue;
    const id = Number(hit[2]);
    if (out.some((f) => f.id === id)) continue;
    const title = htmlToText(inner).replace(/\s+/g, " ").trim() || attrs.match(/\btitle\s*=\s*["']([^"']+)/i)?.[1] || `File ${id}`;
    out.push({ id, title: title.slice(0, 200) });
  }
  return out;
}

/** Files linked on the course's front page and syllabus page, which some teachers use instead of Files. */
async function overviewFiles(origin: string, token: string, courseId: number): Promise<Placed[]> {
  const read = async <T>(path: string, pick: (x: T) => string | null | undefined) => {
    try {
      return pick((await (await request(`${origin}${path}`, token)).json()) as T) ?? "";
    } catch (err) {
      if (denied(err)) return "";
      throw err;
    }
  };
  const [front, syllabus] = await Promise.all([
    read<{ body?: string | null }>(`/api/v1/courses/${courseId}/front_page`, (p) => p.body),
    read<{ syllabus_body?: string | null }>(`/api/v1/courses/${courseId}?include[]=syllabus_body`, (c) => c.syllabus_body),
  ]);
  return [
    ...linkedFiles(front, courseId).map((f) => ({ ...f, module: "Course overview" })),
    ...linkedFiles(syllabus, courseId).map((f) => ({ ...f, module: "Syllabus" })),
  ];
}

/** The course's modules with their items, in course order, or null when Modules is closed. */
async function courseModules(origin: string, token: string, courseId: number) {
  let modules: RawModule[];
  try {
    modules = await getAll<RawModule>(origin, `/api/v1/courses/${courseId}/modules?include[]=items&per_page=100`, token);
  } catch (err) {
    if (denied(err)) return null;
    throw err;
  }
  return Promise.all(modules.map(async (m) => ({
    name: m.name,
    // Canvas leaves out the items of a module with very many; those are fetched on their own.
    items: m.items ?? await getAll<RawItem>(origin, `/api/v1/courses/${courseId}/modules/${m.id}/items?per_page=100`, token).catch(() => []),
  })));
}

/**
 * The course's pages with their text. When the Pages list is closed, or comes without text,
 * the pages that modules link to are read one at a time instead, up to a limit.
 */
async function listPages(origin: string, token: string, courseId: number): Promise<RawPage[]> {
  try {
    return await getAll<RawPage>(origin, `/api/v1/courses/${courseId}/pages?include[]=body&per_page=100`, token);
  } catch (err) {
    if (denied(err)) return [];
    throw err;
  }
}

async function completePages(origin: string, token: string, courseId: number, pages: RawPage[], inModules: string[]): Promise<RawPage[]> {
  const known = new Set(pages.map((p) => p.url));
  const missing = [...new Set([...inModules.filter((u) => !known.has(u)), ...pages.filter((p) => p.body === undefined).map((p) => p.url)])];
  const read = await inBatches(missing.slice(0, MAX_PAGE_READS), 8, async (url) => {
    try {
      return (await (await request(`${origin}/api/v1/courses/${courseId}/pages/${encodeURIComponent(url)}`, token)).json()) as RawPage;
    } catch (err) {
      if (denied(err)) return null;
      throw err;
    }
  });
  const byUrl = new Map(pages.map((p) => [p.url, p]));
  for (const p of read) if (p) byUrl.set(p.url, p);
  return [...byUrl.values()];
}

/**
 * Files placed in modules or linked from pages, in course order. A page in a module counts as part
 * of that module; other pages are listed under their own title. The front page is the overview, so it's skipped here.
 */
async function placedFiles(origin: string, token: string, courseId: number): Promise<Placed[]> {
  // Modules and the page list don't depend on each other, so they're read at the same time.
  const [modules, listed] = await Promise.all([
    courseModules(origin, token, courseId).then((m) => m ?? []),
    listPages(origin, token, courseId),
  ]);
  const pages = await completePages(origin, token, courseId, listed, modules.flatMap((m) => m.items.flatMap((it) => it.type === "Page" && it.page_url ? [it.page_url] : [])));
  const byUrl = new Map(pages.map((p) => [p.url, p]));
  const out: Placed[] = [];
  const used = new Set<string>();
  for (const m of modules) {
    for (const it of m.items) {
      if (it.type === "File" && it.content_id) out.push({ id: it.content_id, title: it.title, module: m.name });
      const page = it.type === "Page" && it.page_url ? byUrl.get(it.page_url) : undefined;
      if (page) {
        used.add(page.url);
        out.push(...linkedFiles(page.body ?? "", courseId).map((f) => ({ ...f, module: m.name, page: page.title })));
      }
    }
  }
  for (const page of pages) {
    if (page.front_page || used.has(page.url)) continue;
    out.push(...linkedFiles(page.body ?? "", courseId).map((f) => ({ ...f, module: page.title })));
  }
  return out;
}

/** Runs a few at a time, so a course with many module files doesn't flood Canvas. */
async function inBatches<T, R>(list: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < list.length; i += size) out.push(...await Promise.all(list.slice(i, i + size).map(fn)));
  return out;
}

/**
 * The course's files from the Files tab, newest first, followed by files that are only linked from
 * the overview, the syllabus, Modules or Pages. Many teachers turn Files off and put slides there instead.
 */
export async function listCourseFiles(
  domain: string, token: string, courseId: number,
): Promise<{ files: CanvasFile[]; modules: string[] }> {
  const { origin, dev } = baseUrl(domain);
  if (!dev) await assertPublicHost(domain);
  const [raw, overview, elsewhere] = await Promise.all([
    getAll<RawFile>(origin, `/api/v1/courses/${courseId}/files?per_page=100&sort=updated_at&order=desc`, token)
      .catch((err) => { if (denied(err)) return null; throw err; }),
    overviewFiles(origin, token, courseId),
    placedFiles(origin, token, courseId),
  ]);
  // A file linked in several places is shown where it comes first: overview, syllabus, modules, then other pages.
  const placed = [...overview, ...elsewhere].filter((f, i, all) => all.findIndex((x) => x.id === f.id) === i);
  if (!raw && !placed.length) throw new CanvasError(NO_FILES, 403);

  const placeOf = new Map(placed.map((m) => [m.id, m]));
  const files = (raw ?? []).filter((f) => !f.hidden_for_user).map((f) => toFile(f, placeOf.get(f.id)));
  const listed = new Set((raw ?? []).map((f) => f.id));
  const extra = await inBatches(placed.filter((m) => !listed.has(m.id)), 8, async (m) => {
    try {
      const meta = (await (await request(`${origin}/api/v1/courses/${courseId}/files/${m.id}`, token)).json()) as RawFile;
      return toFile(meta, m);
    } catch (err) {
      if (err instanceof CanvasError && err.status === 401) throw err;
      return { id: m.id, name: m.title, size: 0, contentType: "", available: false, module: m.module, page: m.page };
    }
  });
  return { files: [...files, ...extra], modules: [...new Set(placed.map((m) => m.module))] };
}

/** Older lists are dropped, so a course nobody opens doesn't sit in memory. */
const FILES_KEEP_MS = 24 * 60 * 60 * 1000;
const filesCache = new Map<string, { at: number; value: CourseFiles }>();
const filesLoading = new Map<string, Promise<CourseFiles>>();

/** Forgets every remembered file list, such as when Canvas is connected to another account. */
export const forgetCourseFiles = () => { filesCache.clear(); filesLoading.clear(); };

/**
 * The course's file list, remembered in memory for a day so opening a course again is instant.
 * With fresh, Canvas is asked again. Two requests for the same course share one fetch.
 */
export async function courseFiles(domain: string, token: string, courseId: number, fresh = false, now = Date.now()): Promise<CourseFiles> {
  const key = `${domain}|${courseId}`;
  const hit = filesCache.get(key);
  if (!fresh && hit && now - hit.at < FILES_KEEP_MS) return hit.value;
  const running = filesLoading.get(key);
  if (running) return running;
  const load = listCourseFiles(domain, token, courseId)
    .then((list) => {
      const value = { ...list, fetchedAt: new Date().toISOString() };
      if (filesLoading.get(key) === load) filesCache.set(key, { at: Date.now(), value });
      return value;
    })
    .finally(() => { if (filesLoading.get(key) === load) filesLoading.delete(key); });
  filesLoading.set(key, load);
  return load;
}

/**
 * Downloads one file from a course. Canvas usually redirects the download to its file storage
 * on another host; the token is only ever sent to the Canvas address itself.
 */
export async function downloadCourseFile(
  domain: string, token: string, courseId: number, fileId: number,
): Promise<{ name: string; bytes: Uint8Array }> {
  const { origin, dev } = baseUrl(domain);
  if (!dev) await assertPublicHost(domain);
  const meta = (await (await request(`${origin}/api/v1/courses/${courseId}/files/${fileId}`, token)).json()) as RawFile;
  fileKind(meta.display_name);
  if (meta.size > MAX_UPLOAD_BYTES) throw new SyllabusError("That file is over 20 MB.", 413);
  if (!meta.url || meta.locked_for_user) throw new SyllabusError("That file is locked in Canvas right now.", 403);

  let url = new URL(meta.url, origin);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const own = url.origin === origin;
    if (!own) {
      if (!dev && url.protocol !== "https:") throw new CanvasError("Canvas sent an unexpected download link.");
      if (!dev) await assertPublicHost(url.hostname);
    }
    let res: Response;
    try {
      res = await fetch(url, {
        headers: own ? { Authorization: `Bearer ${token}` } : {},
        redirect: "manual",
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new CanvasError("Couldn't download the file from Canvas. Check your connection.");
    }
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      url = new URL(location, url);
      continue;
    }
    if (!res.ok) throw new CanvasError(`Canvas answered with an error (${res.status}) when downloading the file.`);
    return { name: meta.display_name, bytes: await readCapped(res, MAX_UPLOAD_BYTES) };
  }
  throw new CanvasError("The download redirected too many times.");
}
