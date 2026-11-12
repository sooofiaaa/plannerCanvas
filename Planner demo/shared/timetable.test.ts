import { describe, expect, it } from "vitest";
import { newCourse } from "./merge";
import { courseKey, kindOf, mergeTimetable, parseIcs } from "./timetable";
import { emptyWorkspace, type Workspace } from "./types";

let n = 0;
const id = () => `t${n++}`;
const TODAY = "2026-11-10";

const ics = (events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events, "END:VCALENDAR"].join("\r\n");
const ev = (uid: string, start: string, end: string, summary: string, extra: string[] = []) =>
  ["BEGIN:VEVENT", `UID:${uid}`, `DTSTART:${start}`, `DTEND:${end}`, `SUMMARY:${summary}`, ...extra, "END:VEVENT"].join("\r\n");

function workspace(): Workspace {
  const ws = emptyWorkspace();
  ws.courses.push(newCourse(ws, "c1", { name: "Linjär algebra", code: "SF1624 HT26 (TCOMK)" }));
  ws.courses.push(newCourse(ws, "c2", { name: "Programmering", code: "DD1331" }));
  return ws;
}

describe("parseIcs", () => {
  it("unfolds lines, unescapes text and reads times", () => {
    const events = parseIcs(ics([
      ev("a", "20261112T081500", "20261112T100000", "SF1624\\, Linjär algebra\\, Föreläsning", ["LOCATION:Sal F1\\, KTH", "DESCRIPTION:Lärare: Ada\\nGrupp 1"]),
      ["BEGIN:VEVENT", "UID:b", "DTSTART;VALUE=DATE:20261120", "SUMMARY:Studiedag with a very long", " folded title", "END:VEVENT"].join("\r\n"),
      ev("c", "20261113T081500", "20261113T100000", "Cancelled", ["STATUS:CANCELLED"]),
    ]));
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ uid: "a", date: "2026-11-12", start: "08:15", end: "10:00", summary: "SF1624, Linjär algebra, Föreläsning", location: "Sal F1, KTH", description: "Lärare: Ada\nGrupp 1" });
    expect(events[1]).toMatchObject({ date: "2026-11-20", start: undefined, summary: "Studiedag with a very longfolded title" });
  });
  it("converts UTC times to local time", () => {
    const [e] = parseIcs(ics([ev("u", "20261112T071500Z", "20261112T090000Z", "SF1624")]));
    const local = new Date(Date.UTC(2026, 10, 12, 7, 15));
    expect(e.start).toBe(`${String(local.getHours()).padStart(2, "0")}:15`);
  });
});

describe("courseKey and kindOf", () => {
  it("finds the bare code in Canvas-style codes", () => {
    expect(courseKey({ code: "SF1624 HT26 (TCOMK)" })).toBe("SF1624");
    expect(courseKey({ code: "" })).toBeNull();
  });
  it("recognises Swedish and English activity names", () => {
    expect(kindOf("Föreläsning")).toBe("lecture");
    expect(kindOf("Övning grupp 2")).toBe("exercise");
    expect(kindOf("Tentamen")).toBe("exam");
    expect(kindOf("Laboration 3")).toBe("lab");
    expect(kindOf("Seminarium")).toBe("seminar");
  });
});

describe("mergeTimetable", () => {
  const feed = [
    { uid: "a", summary: "SF1624, Linjär algebra, Föreläsning", description: "", date: "2026-11-12", start: "08:15", end: "10:00", location: "F1" },
    { uid: "b", summary: "Övning, Grupp 3", description: "Kurs: DD1331 Programmering", date: "2026-11-13", start: "13:15", end: "15:00" },
    { uid: "x", summary: "EH2720, Energy markets", description: "", date: "2026-11-13", start: "10:15", end: "12:00" },
  ];
  it("puts classes in the course with the same code and reports the rest", () => {
    const { workspace: ws, summary } = mergeTimetable(workspace(), feed, id, TODAY);
    expect(summary).toMatchObject({ added: 2, updated: 0, unmatched: ["EH2720"] });
    expect(ws.lectures.find((l) => l.timeEditUid === "a")).toMatchObject({ courseId: "c1", title: "Föreläsning", kind: "lecture", time: "08:15–10:00", location: "F1", source: "timeedit" });
    expect(ws.lectures.find((l) => l.timeEditUid === "b")).toMatchObject({ courseId: "c2", title: "Övning, Grupp 3", kind: "exercise" });
  });
  it("updates moved classes and drops future ones that were cancelled", () => {
    let { workspace: ws } = mergeTimetable(workspace(), feed, id, TODAY);
    ({ workspace: ws } = mergeTimetable(ws, [{ ...feed[0], start: "10:15", end: "12:00", location: "F2" }], id, TODAY));
    expect(ws.lectures).toHaveLength(1);
    expect(ws.lectures[0]).toMatchObject({ time: "10:15–12:00", location: "F2" });
  });
  it("keeps past classes even if they leave the feed", () => {
    let { workspace: ws } = mergeTimetable(workspace(), [{ ...feed[0], date: "2026-11-02" }], id, TODAY);
    ({ workspace: ws } = mergeTimetable(ws, [], id, TODAY));
    expect(ws.lectures).toHaveLength(1);
  });
  it("adds time and room to a syllabus class on the same day instead of duplicating it", () => {
    const ws = workspace();
    ws.lectures.push({ id: "s", courseId: "c1", title: "F8: Diagonalization", kind: "lecture", date: "2026-11-12", readings: ["Lay 5.3"], source: "syllabus" });
    const { workspace: out, summary } = mergeTimetable(ws, [feed[0]], id, TODAY);
    expect(summary.updated).toBe(1);
    expect(out.lectures).toHaveLength(1);
    expect(out.lectures[0]).toMatchObject({ title: "F8: Diagonalization", time: "08:15–10:00", location: "F1", readings: ["Lay 5.3"], timeEditUid: "a" });
  });
  it("skips removed courses quietly", () => {
    const ws = workspace();
    ws.removed = [{ course: newCourse(ws, "old", { name: "Energy", code: "EH2720" }), removedAt: TODAY, lectures: [], tasks: [], announcements: [], notes: [], cards: [] }];
    expect(mergeTimetable(ws, feed, id, TODAY).summary.unmatched).toEqual([]);
  });
});
