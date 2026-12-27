import { describe, expect, it } from "vitest";
import { addDays } from "./local-date";
import { createGoalSchema, evidenceSchema, type CreateGoalInput } from "./goal-schema";

const START = "2027-01-01";
type CheckpointInput = CreateGoalInput["checkpoints"][number];

function checkpoint(overrides: Partial<CheckpointInput> = {}): CheckpointInput {
  return {
    title: "Practice exam",
    kind: "evidence",
    dueDate: addDays(START, 83),
    requiredCount: 1,
    requiredHours: 10,
    targetId: "",
    ...overrides,
  };
}

function goal(checkpoints: CheckpointInput[], overrides: Partial<CreateGoalInput> = {}) {
  return {
    area: "work",
    title: "Pass the exam",
    reason: "",
    startDate: START,
    checkpoints,
    ...overrides,
  };
}

/** The paths that have an error, such as "checkpoints.0.title". */
function errorPaths(input: unknown): string[] {
  const result = createGoalSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((i) => i.path.join("."));
}

const two = [checkpoint(), checkpoint()];

describe("createGoalSchema", () => {
  it("accepts 3 to 5 checkpoints", () => {
    expect(errorPaths(goal(two))).toEqual(["checkpoints"]);
    expect(errorPaths(goal([...two, checkpoint()]))).toEqual([]);
    expect(errorPaths(goal([...two, ...two, checkpoint()]))).toEqual([]);
    expect(errorPaths(goal([...two, ...two, ...two]))).toEqual(["checkpoints"]);
  });

  it("trims titles and limits their length", () => {
    const parsed = createGoalSchema.parse(goal([...two, checkpoint({ title: "  Exam  " })]));
    expect(parsed.checkpoints[2].title).toBe("Exam");
    expect(errorPaths(goal([...two, checkpoint()], { title: "   " }))).toEqual(["title"]);
    expect(errorPaths(goal([...two, checkpoint()], { title: "x".repeat(121) }))).toEqual([
      "title",
    ]);
  });

  it.each([0, 51, 1.5, NaN])("refuses %d evidence items", (requiredCount) => {
    expect(errorPaths(goal([...two, checkpoint({ requiredCount })]))).toEqual([
      "checkpoints.2.requiredCount",
    ]);
  });

  it.each([0, -1, 2017, NaN])("refuses %d focus hours", (requiredHours) => {
    const focus = checkpoint({ kind: "focus_hours", targetId: "study", requiredHours });
    expect(errorPaths(goal([...two, focus]))).toEqual(["checkpoints.2.requiredHours"]);
  });

  it("ignores the fields of the other kind", () => {
    const focus = checkpoint({ kind: "focus_hours", targetId: "study", requiredCount: NaN });
    const items = checkpoint({ requiredHours: NaN });
    expect(errorPaths(goal([focus, items, checkpoint()]))).toEqual([]);
  });

  it("needs a different target for each focus-hour checkpoint", () => {
    const focus = checkpoint({ kind: "focus_hours", targetId: "study" });
    expect(errorPaths(goal([focus, focus, checkpoint()]))).toEqual([
      "checkpoints.1.targetId",
    ]);
    expect(errorPaths(goal([{ ...focus, targetId: "" }, ...two]))).toEqual([
      "checkpoints.0.targetId",
    ]);
  });

  it("keeps due dates within the 84 days", () => {
    const due = (dueDate: string) => errorPaths(goal([...two, checkpoint({ dueDate })]));
    expect(due(START)).toEqual([]);
    expect(due(addDays(START, -1))).toEqual(["checkpoints.2.dueDate"]);
    expect(due(addDays(START, 84))).toEqual(["checkpoints.2.dueDate"]);
    expect(due("")).toEqual(["checkpoints.2.dueDate"]);
    expect(errorPaths(goal([...two, checkpoint()], { startDate: "" }))).toEqual([
      "startDate",
    ]);
  });
});

describe("evidenceSchema", () => {
  const link = (url: string) =>
    evidenceSchema.safeParse({ kind: "link", note: "", url }).success;

  it("accepts http and https links only", () => {
    expect(link("https://example.com/a?b=c")).toBe(true);
    expect(link("HTTP://example.com")).toBe(true);
    expect(link("javascript:alert(1)")).toBe(false);
    expect(link("javascript:alert(1)\nhttps://example.com")).toBe(false);
    expect(link("example.com")).toBe(false);
    expect(link(`https://example.com/${"x".repeat(2048)}`)).toBe(false);
  });

  it("needs text in a note, but not in a caption", () => {
    expect(evidenceSchema.safeParse({ kind: "note", note: "  " }).success).toBe(false);
    expect(evidenceSchema.safeParse({ kind: "note", note: "Done" }).success).toBe(true);
  });
});
