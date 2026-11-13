import { describe, expect, it } from "vitest";
import { byDateTime, notOver, sessionsOnDay, upcomingTasks } from "./dates";

describe("class order", () => {
  it("sorts by day, then start time, with undated classes last", () => {
    const list = [
      { id: "late", date: "2026-12-01", time: "13:00–15:00" },
      { id: "none" },
      { id: "early", date: "2026-12-01", time: "8.15-10.00" },
      { id: "prev", date: "2026-11-30" },
    ];
    expect([...list].sort(byDateTime).map((l) => l.id)).toEqual(["prev", "early", "late", "none"]);
  });
  it("lists a day's classes by time", () => {
    const lectures = [
      { title: "B", courseId: "c", date: "2026-12-01", time: "13:00" },
      { title: "A", courseId: "c", date: "2026-12-01", time: "08:00" },
    ];
    expect(sessionsOnDay(lectures, [], "2026-12-01").map((l) => l.title)).toEqual(["A", "B"]);
  });
});

describe("what's next", () => {
  const now = new Date(2026, 10, 13, 12, 0);
  it("skips a class that already ended today", () => {
    expect(notOver({ date: "2026-11-13", time: "08:00–10:00" }, now)).toBe(false);
    expect(notOver({ date: "2026-11-13", time: "11:00–13:00" }, now)).toBe(true);
    expect(notOver({ date: "2026-11-13" }, now)).toBe(true);
    expect(notOver({ date: "2026-11-12" }, now)).toBe(false);
    expect(notOver({}, now)).toBe(false);
  });
  it("skips a deadline that passed earlier today", () => {
    const tasks = [
      { id: "gone", done: false, due: new Date(2026, 10, 13, 9, 0).toISOString() },
      { id: "tonight", done: false, due: "2026-11-13" },
      { id: "soon", done: false, due: new Date(2026, 10, 13, 15, 0).toISOString() },
      { id: "done", done: true, due: "2026-11-14" },
    ];
    expect(upcomingTasks(tasks, now).map((t) => t.id)).toEqual(["soon", "tonight"]);
  });
});
