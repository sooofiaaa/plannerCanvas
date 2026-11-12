import { describe, expect, it } from "vitest";
import { parseCredits, weightedGpa } from "./gpa";

describe("parseCredits", () => {
  it("reads Swedish and English credit notations", () => {
    expect(parseCredits("7.5 hp")).toBe(7.5);
    expect(parseCredits("7,5 hp")).toBe(7.5);
    expect(parseCredits("6 credits (ECTS)")).toBe(6);
    expect(parseCredits("15")).toBe(15);
    expect(parseCredits("")).toBeUndefined();
    expect(parseCredits("TBA")).toBeUndefined();
    expect(parseCredits("0 hp")).toBeUndefined();
  });
});

describe("weightedGpa", () => {
  it("weights each grade by its credits", () => {
    // (5×7.5 + 4×7.5 + 3×15) / 30 = 3.75
    const r = weightedGpa([
      { credits: "7.5 hp", finalGrade: "A" },
      { credits: "7,5 hp", finalGrade: "C" },
      { credits: "15 hp", finalGrade: "E" },
    ]);
    expect(r.gpa).toBeCloseTo(3.75);
    expect(r).toMatchObject({ credits: 30, counted: 3, missingCredits: 0 });
  });

  it("counts F and uncompleted courses as 0, which pulls the average down", () => {
    const r = weightedGpa([{ credits: "7.5", finalGrade: "A" }, { credits: "7.5", finalGrade: "F" }]);
    expect(r.gpa).toBeCloseTo(2.5);
  });

  it("leaves out pass/fail, ungraded and credit-less courses", () => {
    const r = weightedGpa([
      { credits: "7.5", finalGrade: "B" },
      { credits: "3", finalGrade: "P" },
      { credits: "6" },
      { finalGrade: "A" },
    ]);
    expect(r.gpa).toBeCloseTo(4.5);
    expect(r).toMatchObject({ credits: 7.5, counted: 1, missingCredits: 1 });
  });

  it("has no average before any course is graded", () => {
    expect(weightedGpa([]).gpa).toBeNull();
  });
});
