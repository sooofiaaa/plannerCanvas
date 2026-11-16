import { afterEach, describe, expect, it, vi } from "vitest";
import { syncCanvas } from "./canvas";
import { downloadCourseFile, listCourseFiles } from "./canvasFiles";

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
    vi.stubGlobal("fetch", vi.fn(async () => json([
      { id: 1, display_name: "F1.pdf", size: 10, "content-type": "application/pdf", url: "https://canvas.test/files/1/download" },
      { id: 2, display_name: "Locked.pdf", size: 10, url: "", locked_for_user: true },
      { id: 3, display_name: "Hidden.pdf", size: 10, url: "x", hidden_for_user: true },
    ])));
    expect((await listCourseFiles("canvas.test", "tok", 5)).map((f) => [f.name, f.available])).toEqual([["F1.pdf", true], ["Locked.pdf", false]]);
  });
  it("explains when Files is turned off", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    vi.stubGlobal("fetch", vi.fn(async () => json({ status: "unauthorized" }, { status: 401 })));
    await expect(listCourseFiles("canvas.test", "tok", 5)).rejects.toThrow(/turned off Files/);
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
