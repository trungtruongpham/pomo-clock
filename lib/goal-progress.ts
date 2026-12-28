import { daysBetween } from "@/lib/local-date";
import type { Checkpoint, Goal } from "@/types/goals";

// The one definition of goal progress and status. `today` is always the user's local
// date, because the server does not know their time zone.

/** Days in a goal, including the first and last. */
export const GOAL_LENGTH_DAYS = 84;

export type CheckpointStatus = "on_track" | "slightly_behind" | "behind";

export type GoalStatusResult =
  | { kind: "completed" | "ended" | "ready_to_finish" | "past_deadline" }
  | { kind: "on_track" }
  | { kind: "slightly_behind" | "behind"; checkpoint: Checkpoint };

const SLIGHTLY_BEHIND_ABOVE = 0.1;
const BEHIND_ABOVE = 0.25;
// Shares such as 0.6 - 0.5 land just above 0.1 in floating point.
const ROUNDING = 1e-9;

/** How much of a checkpoint is done, from 0 to 1. */
export function checkpointDone(checkpoint: Checkpoint): number {
  return checkpoint.kind === "focus_hours"
    ? Math.min(1, checkpoint.minutes / checkpoint.requiredMinutes)
    : Math.min(1, checkpoint.evidence.length / checkpoint.requiredCount);
}

export function isCheckpointComplete(checkpoint: Checkpoint): boolean {
  return checkpoint.kind === "focus_hours"
    ? checkpoint.minutes >= checkpoint.requiredMinutes
    : checkpoint.completedAt !== null;
}

/** Enough evidence is attached, but the user has not marked it complete yet. */
export function isReadyToComplete(checkpoint: Checkpoint): boolean {
  return (
    checkpoint.kind === "evidence" &&
    checkpoint.completedAt === null &&
    checkpoint.evidence.length >= checkpoint.requiredCount
  );
}

/** How much of a checkpoint should be done by `today`, from 0 to 1. */
export function checkpointExpected(
  checkpoint: Checkpoint,
  startDate: string,
  today: string
): number {
  if (today > checkpoint.dueDate) return 1;

  // Counts the due date itself, so the full amount is only expected once it is over.
  const totalDays = daysBetween(startDate, checkpoint.dueDate) + 1;
  const share = Math.max(0, daysBetween(startDate, today)) / totalDays;
  if (checkpoint.kind === "focus_hours") return share;

  // Whole items only, so a single certificate is not expected before its due date.
  const count = checkpoint.requiredCount;
  return Math.floor(count * share + ROUNDING) / count;
}

export function checkpointStatus(
  checkpoint: Checkpoint,
  startDate: string,
  today: string
): CheckpointStatus {
  if (isCheckpointComplete(checkpoint)) return "on_track";
  if (today > checkpoint.dueDate) return "behind";

  const shortfall =
    checkpointExpected(checkpoint, startDate, today) - checkpointDone(checkpoint);
  if (shortfall > BEHIND_ABOVE + ROUNDING) return "behind";
  if (shortfall > SLIGHTLY_BEHIND_ABOVE + ROUNDING) return "slightly_behind";
  return "on_track";
}

/** The average of the checkpoints' done values, from 0 to 1. */
export function goalProgress(goal: Goal): number {
  const total = goal.checkpoints.reduce((sum, c) => sum + checkpointDone(c), 0);
  return total / goal.checkpoints.length;
}

/** A value from 0 to 1 as a whole percentage. Only a finished value shows 100. */
export function toPercent(value: number): number {
  return value >= 1 ? 100 : Math.min(99, Math.round(value * 100));
}

export function goalStatus(goal: Goal, today: string): GoalStatusResult {
  if (goal.status !== "active") return { kind: goal.status };
  if (goal.checkpoints.every(isCheckpointComplete)) return { kind: "ready_to_finish" };
  if (today > goal.endDate) return { kind: "past_deadline" };

  for (const status of ["behind", "slightly_behind"] as const) {
    const checkpoint = goal.checkpoints.find(
      (c) => checkpointStatus(c, goal.startDate, today) === status
    );
    if (checkpoint) return { kind: status, checkpoint };
  }
  return { kind: "on_track" };
}

/** Days left including today, so the last day shows 1. Zero or less means late. */
export function goalDaysLeft(goal: Goal, today: string): number {
  return daysBetween(today, goal.endDate) + 1;
}
