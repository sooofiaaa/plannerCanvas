import { afterEach, describe, expect, it, vi } from "vitest";
import { CanvasError, htmlToText, nextLink, normalizeDomain, syncCanvas } from "./canvas";
import { findDate, quickScan } from "./quickscan";

afterEach(() => { vi.unstubAllGlobals(); delete process.env.CANVAS_DEV_ORIGIN; });

describe("normalizeDomain", () => {
  it("accepts a bare host or pasted URL", () => {
    expect(normalizeDomain("canvas.kth.se")).toBe("canvas.kth.se");
    expect(normalizeDomain("https://Canvas.Uni.edu/courses/1")).toBe("canvas.uni.edu");
  });
  it.each(["localhost", "127.0.0.1", "[::1]", "printer.local", "169.254.169.254", "not a url"])("rejects %s", (bad) => {
    expect(() => normalizeDomain(bad)).toThrow(CanvasError);
  });
});

describe("canvas helpers", () => {
  it("finds the next page link", () => {
    expect(nextLink('<https://a/x?page=1>; rel="current",<https://a/x?page=2>; rel="next"')).toBe("https://a/x?page=2");
    expect(nextLink('<https://a/x?page=1>; rel="last"')).toBeNull();
  });
  it("turns announcement HTML into text", () => {
    expect(htmlToText("<p>Hi &amp; welcome</p><script>x()</script><p>Bye<br>now</p>")).toBe("Hi & welcome\nBye\nnow");
  });
  it("refuses to follow a page link to another host", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { headers: { link: '<https://evil.example/x>; rel="next"' } })));
    await expect(syncCanvas("canvas.test", "tok")).rejects.toThrow(/unexpected page link/);
  });
});

describe("syncCanvas", () => {
  it("doesn't fetch work for removed courses", async () => {
    process.env.CANVAS_DEV_ORIGIN = "https://canvas.test";
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(url);
      return new Response(url.includes("/api/v1/courses?") ? JSON.stringify([{ id: 1, name: "Old" }, { id: 2, name: "Current" }]) : "[]");
    }));
    const out = await syncCanvas("canvas.test", "tok", [1]);
    expect(out.courses.map((c) => c.name)).toEqual(["Current"]);
    expect(asked.some((u) => u.includes("/courses/1/") || u.includes("course_1"))).toBe(false);
  });
});

describe("quickScan", () => {
  it("reads ISO, English and Swedish dates", () => {
    expect(findDate("Tenta 2026-1-5", 2026)).toBe("2026-01-05");
    expect(findDate("Due March 3rd", 2026)).toBe("2026-03-03");
    expect(findDate("Inlämning 14 oktober 2026", 2025)).toBe("2026-10-14");
    expect(findDate("no date here", 2026)).toBeNull();
  });
  it("sorts a simple Swedish kurs-PM", () => {
    const out = quickScan(`Kurs-PM\nLinjär algebra SF1624\n7,5 hp\n\nSchema\n12 januari Föreläsning 1: Vektorer\n\nKurslitteratur\nLay, Linear Algebra, kapitel 1-3\n\nBetyg\nTentamen 70 %\nLaboration 30 %\n\nTentamen 14 mars 2026`, new Date("2026-01-01"));
    expect(out.course.code).toBe("SF1624");
    expect(out.course.credits).toBe("7,5 hp");
    expect(out.schedule[0]).toMatchObject({ title: "Föreläsning 1: Vektorer", date: "2026-01-12", kind: "lecture" });
    expect(out.readings[0].title).toContain("Lay");
    expect(out.grading.components.map((g) => g.weight)).toEqual(["70 %", "30 %"]);
    expect(out.deliverables[0]).toMatchObject({ title: "Tentamen", kind: "exam", due: "2026-03-14" });
  });
});

describe("exam files", () => {
  it("only accepts file names the server made", async () => {
    const { isExamFileId } = await import("./storage");
    expect(isExamFileId("0f8fad5b-d9cb-469f-a165-70867728950e.pdf")).toBe(true);
    for (const bad of ["../secrets.json", "0f8fad5b-d9cb-469f-a165-70867728950e.pdf/../x", "workspace.json", "0f8fad5b-d9cb-469f-a165-70867728950e.exe"]) {
      expect(isExamFileId(bad)).toBe(false);
    }
  });
  it("deletes old files no exam uses, and keeps used and recent ones", async () => {
    const { mkdtemp, mkdir, readdir, utimes, writeFile } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const dir = await mkdtemp(path.join(tmpdir(), "burrow-"));
    vi.stubEnv("BURROW_DATA_DIR", dir);
    vi.resetModules();
    const { pruneExamFiles } = await import("./storage");
    const name = (n: number) => `0f8fad5b-d9cb-469f-a165-70867728950${n}.pdf`;
    await mkdir(path.join(dir, "exams"));
    const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    for (const n of [1, 2, 3]) await writeFile(path.join(dir, "exams", name(n)), "x");
    await writeFile(path.join(dir, "exams", "notes.txt"), "x");
    for (const n of [1, 2]) await utimes(path.join(dir, "exams", name(n)), old, old);
    await utimes(path.join(dir, "exams", "notes.txt"), old, old);
    expect(await pruneExamFiles(new Set([name(1)]))).toBe(1);
    expect((await readdir(path.join(dir, "exams"))).sort()).toEqual([name(1), name(3), "notes.txt"]);
    vi.unstubAllEnvs();
  });
});
