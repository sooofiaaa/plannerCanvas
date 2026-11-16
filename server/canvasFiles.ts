import type { CanvasFile } from "../shared/types";
import { assertPublicHost, baseUrl, CanvasError, getAll, request } from "./canvas";
import { fileKind, MAX_UPLOAD_BYTES, SyllabusError } from "./syllabus";
import { readCapped } from "./webpage";

interface RawFile {
  id: number; display_name: string; size: number; "content-type"?: string; updated_at?: string;
  url?: string; locked_for_user?: boolean; hidden_for_user?: boolean;
}

const NO_FILES = "Canvas won't list the files in this course. The teacher may have turned off Files, or put them in Modules. Download the file from Canvas and use Make cards from a file instead.";
const MAX_REDIRECTS = 5;

/** Newest first, so this week's slides are at the top. */
export async function listCourseFiles(domain: string, token: string, courseId: number): Promise<CanvasFile[]> {
  const { origin, dev } = baseUrl(domain);
  if (!dev) await assertPublicHost(domain);
  let raw: RawFile[];
  try {
    raw = await getAll<RawFile>(origin, `/api/v1/courses/${courseId}/files?per_page=100&sort=updated_at&order=desc`, token);
  } catch (err) {
    if (err instanceof CanvasError && (err.status === 403 || /\(404\)/.test(err.message))) throw new CanvasError(NO_FILES, 403);
    throw err;
  }
  return raw
    .filter((f) => !f.hidden_for_user)
    .map((f) => ({
      id: f.id, name: f.display_name, size: f.size, contentType: f["content-type"] ?? "",
      updatedAt: f.updated_at, available: !f.locked_for_user && Boolean(f.url),
    }));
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
