import { afterEach, describe, expect, it, vi } from "vitest";
import { syncCanvas } from "./canvas";
import { courseFiles, downloadCourseFile, forgetCourseFiles, linkedFiles, listCourseFiles } from "./canvasFiles";

afterEach(() => { vi.unstubAllGlobals(); delete process.env.CANVAS_DEV_ORIGIN; });

const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), init);

describe("Canvas grades", () => {
  it("adds published scores and teacher comments to assignments", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("/api/v1/courses?")) return json([{ id: 1, name: "Algebra" }]);
      if (url.includes("/assignments?")) return json([{ id: 10, name: "Lab 1", due_at: null, description: null, points_possible: 10 }, { id: 11, name: "Lab 2", due_at: null, description: null }]);
      if (url.includes("/students/submissions?")) {
        return json([
          { assignment_id: 10, score: 8, grade: "8", graded_at: "2026-11-10T10:00:00Z", submission_comments: [{ author_name: "Ada", comment: " Nice work ", created_at: "2026-11-10T10:00:00Z" }, { comment: "  ", created_at: "x" }] },
          { assignment_id: 11, score: null, grade: null, graded_at: null },
        ]);
      }
      return json([]);
    }));
    const out = await syncCanvas("canvas.test", "tok");
    expect(out.assignments.find((a) => a.canvasId === 10)).toMatchObject({ score: 8, grade: "8", points: 10, gradedAt: "2026-11-10T10:00:00Z", comments: [{ author: "Ada", comment: "Nice work" }] });
    const ungraded = out.assignments.find((a) => a.canvasId === 11)!;
    expect([ungraded.score, ungraded.gradedAt, ungraded.comments]).toEqual([undefined, undefined, undefined]);
    expect(out.warnings).toEqual([]);
  });
  it("keeps the assignments when grades can't be read", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("/api/v1/courses?")) return json([{ id: 1, name: "Algebra" }]);
      if (url.includes("/assignments?")) return json([{ id: 10, name: "Lab 1", due_at: null, description: null }]);
      if (url.includes("/students/submissions?")) return json({ errors: [] }, { status: 401 });
      return json([]);
    }));
    const out = await syncCanvas("canvas.test", "tok");
    expect(out.assignments).toHaveLength(1);
    expect(out.warnings[0]).toMatch(/grades unavailable \(Canvas denied access/);
  });
});

describe("Canvas files", () => {
  it("lists visible files and marks locked ones", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("/modules?") ? json([]) : json([
      { id: 1, display_name: "F1.pdf", size: 10, "content-type": "application/pdf", url: "https://canvas.test/files/1/download" },
      { id: 2, display_name: "Locked.pdf", size: 10, url: "", locked_for_user: true },
      { id: 3, display_name: "Hidden.pdf", size: 10, url: "x", hidden_for_user: true },
    ])));
    const { files } = await listCourseFiles("canvas.test", "tok", 5);
    expect(files.map((f) => [f.name, f.available])).toEqual([["F1.pdf", true], ["Locked.pdf", false]]);
  });
  it("finds files in Modules when Files is turned off", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("/files?")) return json({}, { status: 401 });
      if (url.includes("/modules?")) {
        return json([
          { id: 1, name: "Week 1", items: [{ type: "Page", title: "Intro" }, { type: "File", title: "Slides 1", content_id: 7 }] },
          { id: 2, name: "Week 2" },
        ]);
      }
      if (url.includes("/modules/2/items?")) return json([{ type: "File", title: "Slides 2", content_id: 8 }, { type: "File", title: "Slides 1 again", content_id: 7 }]);
      if (url.endsWith("/files/7")) return json({ id: 7, display_name: "F1.pdf", size: 10, url: "https://canvas.test/files/7/download" });
      if (url.endsWith("/files/8")) return json({}, { status: 403 });
      return json([]);
    }));
    const out = await listCourseFiles("canvas.test", "tok", 5);
    expect(out.modules).toEqual(["Week 1", "Week 2"]);
    expect(out.files.map((f) => [f.id, f.name, f.module, f.available])).toEqual([[7, "F1.pdf", "Week 1", true], [8, "Slides 2", "Week 2", false]]);
  });
  it("adds the module to files listed in both", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("/files?")) return json([{ id: 7, display_name: "F1.pdf", size: 10, url: "u" }]);
      if (url.includes("/modules?")) return json([{ id: 1, name: "Week 1", items: [{ type: "File", title: "Slides", content_id: 7 }] }]);
      return json({}, { status: 404 });
    }));
    const { files } = await listCourseFiles("canvas.test", "tok", 5);
    expect(files.map((f) => [f.name, f.module])).toEqual([["F1.pdf", "Week 1"]]);
  });
  it("finds file links on a page, however Canvas writes them", () => {
    const html = `<p>Slides:</p><ul>
      <li><a class="instructure_file_link" href="https://canvas.test/courses/5/files/31?wrap=1" data-api-endpoint="https://canvas.test/api/v1/courses/5/files/31">F1 <b>Intro</b>.pdf</a></li>
      <li><a href="/files/32/download"><img alt=""></a></li>
      <li><a href="/courses/9/files/33">Other course</a></li>
      <li><a href="/courses/5/files/31">Same again</a> <a href="/courses/5/pages/info">A page</a> <a href="/courses/5/files">All files</a></li>
    </ul>`;
    expect(linkedFiles(html, 5)).toEqual([{ id: 31, title: "F1 Intro.pdf" }, { id: 32, title: "File 32" }]);
  });
  it("finds files linked on the overview and syllabus when Files is turned off", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("/files?") || url.includes("/modules?")) return json({}, { status: 401 });
      if (url.endsWith("/front_page")) return json({ body: '<a href="/courses/5/files/7">Slides</a>' });
      if (url.includes("syllabus_body")) return json({ syllabus_body: '<a href="/courses/5/files/7">Again</a><a href="/courses/5/files/8">Kurs-PM</a>' });
      if (url.endsWith("/files/7")) return json({ id: 7, display_name: "F1.pdf", size: 10, url: "u" });
      if (url.endsWith("/files/8")) return json({ id: 8, display_name: "PM.pdf", size: 10, url: "u" });
      return json({}, { status: 404 });
    }));
    const out = await listCourseFiles("canvas.test", "tok", 5);
    expect(out.modules).toEqual(["Course overview", "Syllabus"]);
    expect(out.files.map((f) => [f.name, f.module])).toEqual([["F1.pdf", "Course overview"], ["PM.pdf", "Syllabus"]]);
  });
  it("finds files linked from pages, in a page's module or under its own title", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    const meta = (id: number) => json({ id, display_name: `F${id}.pdf`, size: 10, url: "u" });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("/files?")) return json({}, { status: 401 });
      if (url.includes("/modules?")) return json([{ id: 1, name: "Vecka 1", items: [{ type: "Page", title: "Föreläsningar", page_url: "forelasningar" }] }]);
      if (url.includes("/pages?")) {
        return json([
          { url: "start", title: "Start", front_page: true, body: '<a href="/courses/5/files/9">Overview copy</a>' },
          { url: "ovningar", title: "Övningar", body: '<a href="/courses/5/files/8">Ö1</a>' },
          { url: "forelasningar", title: "Föreläsningar", body: '<a href="/courses/5/files/7">F1</a>' },
        ]);
      }
      const id = url.match(/\/files\/(\d+)$/)?.[1];
      return id ? meta(Number(id)) : json({}, { status: 404 });
    }));
    const out = await listCourseFiles("canvas.test", "tok", 5);
    expect(out.files.map((f) => [f.name, f.module, f.page])).toEqual([["F7.pdf", "Vecka 1", "Föreläsningar"], ["F8.pdf", "Övningar", undefined]]);
  });
  it("reads the pages modules link to when the Pages list is closed", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      seen.push(url);
      if (url.includes("/files?") || url.includes("/pages?")) return json({}, { status: 401 });
      if (url.includes("/modules?")) return json([{ id: 1, name: "Vecka 1", items: [{ type: "Page", title: "Bilder", page_url: "bilder-och-ovningar" }] }]);
      if (url.endsWith("/pages/bilder-och-ovningar")) return json({ url: "bilder-och-ovningar", title: "Bilder", body: '<a href="/courses/5/files/7">F1</a>' });
      if (url.endsWith("/files/7")) return json({ id: 7, display_name: "F1.pdf", size: 10, url: "u" });
      return json({}, { status: 404 });
    }));
    const out = await listCourseFiles("canvas.test", "tok", 5);
    expect(out.files.map((f) => [f.name, f.module])).toEqual([["F1.pdf", "Vecka 1"]]);
  });
  it("explains when Files and Modules are both closed", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    vi.stubGlobal("fetch", vi.fn(async () => json({ status: "unauthorized" }, { status: 401 })));
    await expect(listCourseFiles("canvas.test", "tok", 5)).rejects.toThrow(/none are linked/);
  });
  it("still reports an expired token as one", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    vi.stubGlobal("fetch", vi.fn(async () => json({}, { status: 401, headers: { "www-authenticate": "Bearer" } })));
    await expect(listCourseFiles("canvas.test", "tok", 5)).rejects.toThrow(/rejected that access token/);
  });
  it("follows the download to file storage without sending the token there", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    const calls: { url: string; auth: string | null }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
      if (url.endsWith("/api/v1/courses/5/files/1")) return json({ id: 1, display_name: "F1.pdf", size: 3, url: "https://canvas.test/files/1/download?verifier=v" });
      if (url.startsWith("https://canvas.test/files/1/download")) return new Response(null, { status: 302, headers: { location: "https://storage.test/blob?sig=s" } });
      if (url.startsWith("https://storage.test/")) return new Response(new Uint8Array([1, 2, 3]));
      return new Response(null, { status: 404 });
    }));
    const file = await downloadCourseFile("canvas.test", "tok", 5, 1);
    expect(file.name).toBe("F1.pdf");
    expect([...file.bytes]).toEqual([1, 2, 3]);
    expect(calls.map((c) => [new URL(c.url).host, c.auth])).toEqual([["canvas.test", "Bearer tok"], ["canvas.test", "Bearer tok"], ["storage.test", null]]);
  });
  it("refuses file types it can't read before downloading", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    const fetch = vi.fn(async () => json({ id: 1, display_name: "Slides.pptx", size: 3, url: "https://canvas.test/files/1/download" }));
    vi.stubGlobal("fetch", fetch);
    await expect(downloadCourseFile("canvas.test", "tok", 5, 1)).rejects.toThrow(/PDF, DOCX, TXT and MD/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("remembered file lists", () => {
  const canvas = () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    let lists = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("/files?")) { lists++; return json([{ id: lists, display_name: `F${lists}.pdf`, size: 1, url: "u" }]); }
      return json([]);
    }));
    return () => lists;
  };
  afterEach(() => forgetCourseFiles());

  it("asks Canvas once, shares a fetch already running, and asks again when told to", async () => {
    const lists = canvas();
    const [a, b] = await Promise.all([courseFiles("canvas.test", "tok", 5), courseFiles("canvas.test", "tok", 5)]);
    expect(lists()).toBe(1);
    expect(b).toBe(a);
    expect((await courseFiles("canvas.test", "tok", 5)).files[0].name).toBe("F1.pdf");
    expect(lists()).toBe(1);
    const fresh = await courseFiles("canvas.test", "tok", 5, true);
    expect([lists(), fresh.files[0].name, typeof fresh.fetchedAt]).toEqual([2, "F2.pdf", "string"]);
  });
  it("forgets lists after a day, and when Canvas is reconnected", async () => {
    const lists = canvas();
    await courseFiles("canvas.test", "tok", 5);
    await courseFiles("canvas.test", "tok", 5, false, Date.now() + 25 * 60 * 60 * 1000);
    expect(lists()).toBe(2);
    forgetCourseFiles();
    await courseFiles("canvas.test", "tok", 5);
    expect(lists()).toBe(3);
  });
});
