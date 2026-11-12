import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(async (host: string) => [{ address: host.startsWith("intranet") ? "10.0.0.5" : "93.184.216.34", family: 4 }]),
}));

const { fetchSyllabusPage, pageToText } = await import("./webpage");
const { fetchTimetable } = await import("./timeedit");

afterEach(() => vi.unstubAllGlobals());

const longText = "Föreläsning ".repeat(30);
const html = (body: string, headers: Record<string, string> = {}) =>
  new Response(`<html><head><title>Kurs-PM SF1624</title><style>p{}</style></head><body>${body}</body></html>`, { headers: { "content-type": "text/html; charset=utf-8", ...headers } });

describe("pageToText", () => {
  it("keeps table cells apart and drops page furniture", () => {
    const text = pageToText(`<html><head><title>Kurs-PM</title></head><body><nav>Menu Login</nav>
      <table><tr><td>12 jan</td><td>F&ouml;rel&#228;sning 1</td></tr><tr><td>14 jan</td><td>Seminarium</td></tr></table>
      <script>track()</script><footer>Cookies</footer></body></html>`);
    expect(text.split("\n")[0]).toBe("Kurs-PM");
    expect(text).toContain("12 jan Föreläsning 1");
    expect(text).toContain("14 jan Seminarium");
    expect(text).not.toMatch(/Menu|track|Cookies/);
  });
});

describe("fetchSyllabusPage", () => {
  it.each(["file:///etc/passwd", "http://localhost:8787/api/status", "http://127.0.0.1/", "http://192.168.1.1/", "https://user:pw@uni.example.edu/", "http://printer.local/"])(
    "refuses %s without fetching it",
    async (url) => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      await expect(fetchSyllabusPage(url)).rejects.toThrow(/public web pages/);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
  it("refuses a name that resolves to a private address", async () => {
    vi.stubGlobal("fetch", vi.fn());
    await expect(fetchSyllabusPage("intranet.example.edu/pm")).rejects.toThrow(/public web pages/);
  });
  it("checks every redirect, not just the first address", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 302, headers: { location: "http://intranet.example.edu/secret" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchSyllabusPage("https://uni.example.edu/pm")).rejects.toThrow(/public web pages/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("reads a public page as text", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => html(`<p>${longText}</p>`)));
    const page = await fetchSyllabusPage("uni.example.edu/pm");
    expect(page.kind).toBe("text");
    expect(page.name).toBe("https://uni.example.edu/pm");
    expect(new TextDecoder().decode(page.bytes)).toMatch(/^Kurs-PM SF1624\n\nFöreläsning/);
  });
  it("hands a linked PDF to the PDF reader", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("%PDF-1.7", { headers: { "content-type": "application/pdf" } })));
    expect((await fetchSyllabusPage("https://uni.example.edu/pm.pdf")).kind).toBe("pdf");
  });
  it("explains login pages and script-only pages", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 403 })));
    await expect(fetchSyllabusPage("https://uni.example.edu/pm")).rejects.toThrow(/needs a login/);
    vi.stubGlobal("fetch", vi.fn(async () => html(`<div id="root"></div><script>app()</script>`)));
    await expect(fetchSyllabusPage("https://uni.example.edu/pm")).rejects.toThrow(/Paste text/);
  });
});

describe("fetchTimetable", () => {
  it("reads a webcal subscription link over https", async () => {
    const fetchMock = vi.fn(async () => new Response("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART:20261112T081500\r\nSUMMARY:SF1624\r\nEND:VEVENT\r\nEND:VCALENDAR", { headers: { "content-type": "text/calendar" } }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await fetchTimetable("webcal://cloud.timeedit.example/kth/ri.ics");
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe("https://cloud.timeedit.example/kth/ri.ics");
    expect(out).toMatchObject({ host: "cloud.timeedit.example", events: [{ uid: "a", date: "2026-11-12" }] });
  });
  it("explains a link that isn't a calendar, and refuses private addresses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => html(`<p>${longText}</p>`)));
    await expect(fetchTimetable("https://cloud.timeedit.example/kth/")).rejects.toThrow(/isn't a calendar/);
    await expect(fetchTimetable("http://intranet.example.edu/cal.ics")).rejects.toThrow(/public web pages/);
  });
});
