"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { closeGoal, updateGoalText } from "@/app/actions/goal-actions";
import { Button } from "@/components/ui/button";
import { useToday } from "@/hooks/use-today";
import {
  goalProgress,
  goalStatus,
  toPercent,
  type GoalStatusResult,
} from "@/lib/goal-progress";
import { formatDate, toLocalDateString } from "@/lib/local-date";
import type { Goal } from "@/types/goals";
import { CheckpointCard } from "./checkpoint-card";
import { ConfirmDialog } from "./confirm-dialog";
import { EditTextDialog } from "./edit-text-dialog";
import { GoalActionsMenu } from "./goal-actions-menu";
import { daysLeftText, GOAL_AREAS } from "./goal-card";
import { GoalStatusBadge } from "./goal-status-badge";
import { ProgressBar } from "./progress-bar";

function statusReason(status: GoalStatusResult): string | null {
  switch (status.kind) {
    case "slightly_behind":
    case "behind":
      return `because of “${status.checkpoint.title}”`;
    case "past_deadline":
      return "You can still complete the rest, or end this goal.";
    default:
      return null;
  }
}

export function GoalDetail({ goal }: { goal: Goal }) {
  const today = useToday();
  const [isFinishing, setIsFinishing] = useState(false);

  const { label, icon: Icon, color } = GOAL_AREAS[goal.area];
  const isActive = goal.status === "active";
  const progress = goalProgress(goal);
  const status = today ? goalStatus(goal, today) : null;
  const reason = status && statusReason(status);

  return (
    <div className="mx-auto max-w-3xl py-8">
      <Link
        href="/goals"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden />
        Goals
      </Link>

      <header className="mb-8 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="mb-1 flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Icon className="w-4 h-4" aria-hidden />
              {label}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground break-words">
              {goal.title}
            </h1>
          </div>
          <div className="flex shrink-0 gap-2">
            {isActive && (
              <EditTextDialog
                heading="Edit goal"
                title={goal.title}
                reason={goal.reason ?? ""}
                onSave={(values) => updateGoalText(goal.id, values)}
              />
            )}
            <GoalActionsMenu goal={goal} />
          </div>
        </div>

        {goal.reason && (
          <p className="whitespace-pre-line break-words text-muted-foreground">
            {goal.reason}
          </p>
        )}

        <div className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-foreground">
              {toPercent(progress)}% done
            </span>
            <span className="text-sm text-muted-foreground">
              {goal.closedOn
                ? `Closed ${formatDate(goal.closedOn)}`
                : `${today ? `${daysLeftText(goal, today)}, ` : ""}ends ${formatDate(goal.endDate)}`}
            </span>
          </div>
          <ProgressBar value={progress} label="Goal progress" className={color} />
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <GoalStatusBadge status={status && status.kind} />
            {reason && <span className="min-w-0 break-words">{reason}</span>}
          </div>
          {status?.kind === "ready_to_finish" && (
            <Button onClick={() => setIsFinishing(true)}>Finish goal</Button>
          )}
        </div>
      </header>

      <section aria-labelledby="checkpoints-heading">
        <h2 id="checkpoints-heading" className="mb-4 text-lg font-semibold text-foreground">
          Checkpoints
        </h2>
        <ol className="space-y-4">
          {goal.checkpoints.map((checkpoint) => (
            <li key={checkpoint.id}>
              <CheckpointCard goal={goal} checkpoint={checkpoint} today={today} />
            </li>
          ))}
        </ol>
      </section>

      <ConfirmDialog
        open={isFinishing}
        onOpenChange={setIsFinishing}
        title="Finish this goal?"
        description="Every checkpoint is complete. A finished goal can't be changed or reopened, and you can set a new one."
        confirmLabel="Finish goal"
        onConfirm={() => closeGoal(goal.id, "completed", toLocalDateString(new Date()))}
      />
    </div>
  );
}
