import { describe, expect, it } from "vitest";
import { addDays } from "./local-date";
import {
  checkpointDone,
  checkpointExpected,
  checkpointStatus,
  goalDaysLeft,
  goalProgress,
  goalStatus,
  isCheckpointComplete,
  isReadyToComplete,
  toPercent,
} from "./goal-progress";
import type { EvidenceCheckpoint, FocusHoursCheckpoint, Goal } from "@/types/goals";

const START = "2027-01-01";
const END = addDays(START, 83);

function hours(
  done: number,
  required: number,
  overrides: Partial<FocusHoursCheckpoint> = {}
): FocusHoursCheckpoint {
  return {
    id: "hours",
    kind: "focus_hours",
    title: "Focus hours",
    dueDate: END,
    requiredMinutes: required * 60,
    minutes: done * 60,
    target: { id: "study", label: "Study", icon: "BookOpen", color: "" },
    ...overrides,
  };
}

function evidence(
  done: number,
  required: number,
  overrides: Partial<EvidenceCheckpoint> = {}
): EvidenceCheckpoint {
  return {
    id: "evidence",
    kind: "evidence",
    title: "Practice exams",
    dueDate: END,
    requiredCount: required,
    completedAt: null,
    evidence: Array.from({ length: done }, (_, i) => ({
      id: String(i),
      checkpointId: "evidence",
      createdAt: START,
      kind: "note",
      note: "Done",
    })),
    ...overrides,
  };
}

function goal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: "goal",
    userId: "user",
    area: "work",
    title: "Pass AWS Solutions Architect",
    reason: null,
    startDate: START,
    endDate: END,
    status: "active",
    closedOn: null,
    checkpoints: [hours(26, 60), evidence(2, 6), evidence(0, 1, { title: "Certificate" })],
    ...overrides,
  };
}

const completed = { completedAt: "2027-02-01T00:00:00Z" };

describe("the worked example, 42 days after the start", () => {
  const today = addDays(START, 42);
  const [focus, exams, certificate] = goal().checkpoints;

  it.each([
    ["60 focus hours", focus, 0.43, 0.5, "on_track"],
    ["6 practice exams", exams, 0.33, 0.5, "slightly_behind"],
    ["1 certificate", certificate, 0, 0, "on_track"],
  ] as const)("%s", (_, checkpoint, done, expected, status) => {
    expect(checkpointDone(checkpoint)).toBeCloseTo(done, 2);
    expect(checkpointExpected(checkpoint, START, today)).toBeCloseTo(expected, 10);
    expect(checkpointStatus(checkpoint, START, today)).toBe(status);
  });

  it("is 26% done and slightly behind because of the practice exams", () => {
    expect(toPercent(goalProgress(goal()))).toBe(26);
    expect(goalStatus(goal(), today)).toEqual({
      kind: "slightly_behind",
      checkpoint: exams,
    });
  });
});

describe("checkpoint status thresholds", () => {
  // Half of the time has passed, so half of the hours are expected.
  const today = addDays(START, 42);

  it.each([
    [40, "on_track"], // short by exactly 0.10
    [39.9, "slightly_behind"],
    [25, "slightly_behind"], // short by exactly 0.25
    [24.9, "behind"],
  ])("%d of 100 hours is %s", (done, status) => {
    expect(checkpointStatus(hours(done, 100), START, today)).toBe(status);
  });
});

describe("checkpoint dates", () => {
  const dueDate = addDays(START, 9);

  it("expects nothing on the first day", () => {
    expect(checkpointExpected(hours(0, 60), START, START)).toBe(0);
    expect(checkpointStatus(hours(0, 60), START, START)).toBe("on_track");
  });

  it("expects nothing before the start, which a traveller can see", () => {
    expect(checkpointExpected(hours(0, 60), START, addDays(START, -1))).toBe(0);
  });

  it("does not expect everything until the due date is over", () => {
    expect(checkpointExpected(hours(0, 60, { dueDate }), START, dueDate)).toBeCloseTo(0.9);
    expect(checkpointExpected(evidence(0, 1, { dueDate }), START, dueDate)).toBe(0);
    expect(checkpointStatus(evidence(0, 1, { dueDate }), START, dueDate)).toBe("on_track");
  });

  it("is behind the day after, however close it is", () => {
    const late = addDays(dueDate, 1);
    expect(checkpointExpected(evidence(0, 1, { dueDate }), START, late)).toBe(1);
    expect(checkpointStatus(hours(59, 60, { dueDate }), START, late)).toBe("behind");
  });

  it("stays on track after the due date once complete", () => {
    const late = addDays(dueDate, 1);
    expect(checkpointStatus(hours(60, 60, { dueDate }), START, late)).toBe("on_track");
    expect(checkpointStatus(evidence(1, 1, { dueDate, ...completed }), START, late)).toBe(
      "on_track"
    );
  });

  it("handles a checkpoint due on the first day", () => {
    expect(checkpointExpected(hours(0, 1, { dueDate: START }), START, START)).toBe(0);
  });
});

describe("completion", () => {
  it("caps more hours or items than required at 1", () => {
    expect(checkpointDone(hours(90, 60))).toBe(1);
    expect(checkpointDone(evidence(9, 6))).toBe(1);
  });

  it("completes focus hours automatically", () => {
    expect(isCheckpointComplete(hours(59.9, 60))).toBe(false);
    expect(isCheckpointComplete(hours(60, 60))).toBe(true);
  });

  it("waits for the user to complete an evidence checkpoint", () => {
    expect(isCheckpointComplete(evidence(1, 1))).toBe(false);
    expect(isReadyToComplete(evidence(1, 1))).toBe(true);
    expect(isReadyToComplete(evidence(0, 1))).toBe(false);
    expect(isReadyToComplete(evidence(1, 1, completed))).toBe(false);
    expect(isCheckpointComplete(evidence(1, 1, completed))).toBe(true);
  });
});

describe("goal status", () => {
  const allDone = [hours(60, 60), evidence(6, 6, completed), evidence(1, 1, completed)];

  it.each(["completed", "ended"] as const)("is %s once closed, whatever the date", (status) => {
    const closed = goal({ status, closedOn: START });
    expect(goalStatus(closed, addDays(END, 30))).toEqual({ kind: status });
  });

  it("is ready to finish when every checkpoint is complete, even when late", () => {
    const finished = goal({ checkpoints: allDone });
    expect(goalStatus(finished, START)).toEqual({ kind: "ready_to_finish" });
    expect(goalStatus(finished, addDays(END, 1))).toEqual({ kind: "ready_to_finish" });
  });

  it("is past its deadline only after the end date", () => {
    expect(goalStatus(goal(), END).kind).toBe("behind");
    expect(goalStatus(goal(), addDays(END, 1))).toEqual({ kind: "past_deadline" });
  });

  it("is on track when every checkpoint is", () => {
    expect(goalStatus(goal(), START)).toEqual({ kind: "on_track" });
  });

  it("names the worst checkpoint, not the first late one", () => {
    const worst = hours(0, 60, { id: "worst" });
    const result = goalStatus(
      goal({ checkpoints: [evidence(2, 6), worst, evidence(0, 1)] }),
      addDays(START, 42)
    );
    expect(result).toEqual({ kind: "behind", checkpoint: worst });
  });
});

describe("toPercent", () => {
  it("shows 100 only when finished", () => {
    expect([0, 0.254, 0.256, 0.999, 1].map(toPercent)).toEqual([0, 25, 26, 99, 100]);
  });
});

describe("days left", () => {
  it("counts today", () => {
    expect(goalDaysLeft(goal(), START)).toBe(84);
    expect(goalDaysLeft(goal(), END)).toBe(1);
    expect(goalDaysLeft(goal(), addDays(END, 2))).toBe(-1);
  });
});
