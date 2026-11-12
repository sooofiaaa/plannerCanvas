import { isIP } from "node:net";
import { assertPublicHost, CanvasError, htmlToText } from "./canvas";
import { MAX_UPLOAD_BYTES, SyllabusError, type FileKind } from "./syllabus";

const MAX_PAGE_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const PUBLIC_ONLY = "Burrow can only read public web pages.";

/**
 * Only public http(s) addresses, checked again on every redirect, because the server
 * would otherwise fetch whatever is typed in, including things on this computer or network.
 */
async function assertSafeUrl(url: URL) {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new SyllabusError(PUBLIC_ONLY, 400);
  if (url.username || url.password) throw new SyllabusError(PUBLIC_ONLY, 400);
  const host = url.hostname.toLowerCase();
  if (isIP(host.replace(/^\[|\]$/g, "")) || !host.includes(".") || /\.(local|internal|localhost|lan|home)$/.test(host)) {
    throw new SyllabusError(PUBLIC_ONLY, 400);
  }
  try {
    await assertPublicHost(host);
  } catch (err) {
    if (err instanceof CanvasError && err.status === 400 && /private network/.test(err.message)) throw new SyllabusError(PUBLIC_ONLY, 400);
    throw new SyllabusError(`Couldn't find ${host}. Check the address.`, 400);
  }
}

export async function readCapped(res: Response, max: number): Promise<Uint8Array> {
  if (Number(res.headers.get("content-length") ?? 0) > max) throw new SyllabusError("That page is too large to read.", 413);
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); throw new SyllabusError("That page is too large to read.", 413); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

const NAMED: Record<string, string> = {
  auml: "ä", ouml: "ö", aring: "å", Auml: "Ä", Ouml: "Ö", Aring: "Å", eacute: "é", uuml: "ü", Uuml: "Ü",
  ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", euro: "€",
};

/** Turns a whole web page into readable text, keeping table cells apart so schedules stay legible. */
export function pageToText(html: string): string {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim();
  const body = html
    .replace(/<head\b[\s\S]*?<\/head>/gi, "")
    .replace(/<(nav|footer|noscript|svg|template|form)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/(td|th)>/gi, " \t")
    .replace(/<\/tr>/gi, "\n")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (e, name: string) => NAMED[name] ?? e);
  const text = htmlToText(body);
  return title && !text.startsWith(title) ? `${htmlToText(title)}\n\n${text}` : text;
}

function charsetOf(contentType: string): string {
  const cs = contentType.match(/charset=["']?([\w-]+)/i)?.[1]?.toLowerCase() ?? "utf-8";
  try { new TextDecoder(cs); return cs; } catch { return "utf-8"; }
}

/**
 * Fetches a public address, following redirects only after checking each one.
 * webcal:// (what calendar apps use for subscriptions) is read over https.
 */
export async function fetchPublic(raw: string, accept: string): Promise<{ res: Response; url: URL }> {
  let url: URL;
  try {
    const trimmed = raw.trim().replace(/^webcals?:\/\//i, "https://");
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    throw new SyllabusError("That doesn't look like a web address.", 400);
  }
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertSafeUrl(url);
    let res: Response;
    try {
      res = await fetch(url, {
        redirect: "manual",
        headers: { "User-Agent": "Burrow study planner", Accept: accept },
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new SyllabusError("Couldn't reach that address. Check it and your connection.", 502);
    }
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      url = new URL(location, url);
      continue;
    }
    return { res, url };
  }
  throw new SyllabusError("That address redirected too many times.", 502);
}

export async function fetchSyllabusPage(raw: string): Promise<{ name: string; kind: FileKind; bytes: Uint8Array }> {
  const { res, url } = await fetchPublic(raw, "text/html,application/pdf,text/plain;q=0.9,*/*;q=0.5");
  {
    if (res.status === 401 || res.status === 403) {
      throw new SyllabusError("That page needs a login, so Burrow can't open it. Copy the text from your browser and use Paste text instead.", 400);
    }
    if (!res.ok) throw new SyllabusError(`That page answered with an error (${res.status}).`, 502);

    const type = (res.headers.get("content-type") ?? "").toLowerCase();
    const path = url.pathname.toLowerCase();
    if (type.includes("application/pdf") || (!type.includes("html") && path.endsWith(".pdf"))) {
      return { name: url.href, kind: "pdf", bytes: await readCapped(res, MAX_UPLOAD_BYTES) };
    }
    if (type.includes("wordprocessingml") || (!type.includes("html") && path.endsWith(".docx"))) {
      return { name: url.href, kind: "docx", bytes: await readCapped(res, MAX_UPLOAD_BYTES) };
    }
    if (type.includes("html") || type.startsWith("text/") || type === "") {
      const raw = new TextDecoder(charsetOf(type)).decode(await readCapped(res, MAX_PAGE_BYTES));
      const text = type.includes("html") || /^\s*</.test(raw) ? pageToText(raw) : raw.trim();
      if (text.length < 200) {
        throw new SyllabusError("Burrow couldn't find readable text on that page. It may need a login or JavaScript. Copy the text from your browser and use Paste text instead.", 422);
      }
      return { name: url.href, kind: "text", bytes: new TextEncoder().encode(text) };
    }
    throw new SyllabusError("That link isn't a web page, PDF or Word file.", 415);
  }
}
