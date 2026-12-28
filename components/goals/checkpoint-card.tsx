"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, FileCheck2, Play } from "lucide-react";
import { toast } from "sonner";
import { setCheckpointCompleted, updateCheckpointTitle } from "@/app/actions/goal-actions";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import {
  checkpointDone,
  checkpointStatus,
  isCheckpointComplete,
  isReadyToComplete,
} from "@/lib/goal-progress";
import { formatDate } from "@/lib/local-date";
import { PRESET_TARGETS, useTargetStore } from "@/store/target-store";
import { useTimerStore } from "@/store/timer-store";
import type {
  Checkpoint,
  EvidenceCheckpoint,
  FocusHoursCheckpoint,
  Goal,
} from "@/types/goals";
import { EditTextDialog } from "./edit-text-dialog";
import { EvidenceForm } from "./evidence-form";
import { EvidenceList } from "./evidence-list";
import { GoalStatusBadge } from "./goal-status-badge";
import { ProgressBar } from "./progress-bar";

/** "26 of 60 hours", or minutes when less than an hour is needed. */
function focusAmount(checkpoint: FocusHoursCheckpoint): string {
  const { minutes, requiredMinutes } = checkpoint;
  if (requiredMinutes < 60) return `${Math.floor(minutes)} of ${requiredMinutes} minutes`;

  // One decimal, rounded down so it never looks finished too early
  const hours = (value: number) => Math.floor(value / 6) / 10;
  return `${hours(minutes)} of ${hours(requiredMinutes)} ${requiredMinutes === 60 ? "hour" : "hours"}`;
}

function evidenceAmount(checkpoint: EvidenceCheckpoint): string {
  const { evidence, requiredCount } = checkpoint;
  return `${evidence.length} of ${requiredCount} ${requiredCount === 1 ? "item" : "items"}`;
}

interface CheckpointCardProps {
  goal: Goal;
  checkpoint: Checkpoint;
  today: string | null;
}

export function CheckpointCard({ goal, checkpoint, today }: CheckpointCardProps) {
  const isActive = goal.status === "active";
  const Icon = checkpoint.kind === "focus_hours" ? Clock : FileCheck2;

  function badge() {
    if (isCheckpointComplete(checkpoint)) return "complete";
    if (!isActive) return "not_completed";
    if (isReadyToComplete(checkpoint)) return "ready_to_complete";
    return today ? checkpointStatus(checkpoint, goal.startDate, today) : null;
  }

  return (
    <article className="space-y-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <Icon className="mt-1 w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-foreground break-words">
            {checkpoint.title}
          </h3>
          <p className="text-sm text-muted-foreground">
            Due {formatDate(checkpoint.dueDate)}
          </p>
        </div>
        {isActive && (
          <EditTextDialog
            heading="Edit checkpoint"
            title={checkpoint.title}
            onSave={({ title }) => updateCheckpointTitle(checkpoint.id, title)}
          />
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-foreground">
            {checkpoint.kind === "focus_hours"
              ? focusAmount(checkpoint)
              : evidenceAmount(checkpoint)}
          </span>
          <GoalStatusBadge status={badge()} />
        </div>
        <ProgressBar
          value={checkpointDone(checkpoint)}
          label={`Progress on ${checkpoint.title}`}
          className="from-emerald-500 to-teal-500"
        />
      </div>

      {checkpoint.kind === "focus_hours" ? (
        <FocusHours checkpoint={checkpoint} isActive={isActive} />
      ) : (
        <EvidenceSection goal={goal} checkpoint={checkpoint} today={today} />
      )}
    </article>
  );
}

function FocusHours({
  checkpoint,
  isActive,
}: {
  checkpoint: FocusHoursCheckpoint;
  isActive: boolean;
}) {
  const router = useRouter();
  const { target } = checkpoint;

  function startFocusing() {
    const { isRunning, mode, timeLeft, pomodoroTime } = useTimerStore.getState();
    const { activeTarget, setTarget } = useTargetStore.getState();

    if (activeTarget?.id !== target.id) {
      // A paused session counts too: its minutes belong to the target it started with
      const isPaused = mode === "pomodoro" && timeLeft > 0 && timeLeft < pomodoroTime;
      if (isRunning || isPaused) {
        toast.info(
          `A timer is already in progress, so the target wasn't changed to ${target.label}. Finish or reset it first.`
        );
      } else {
        setTarget(
          PRESET_TARGETS.find((preset) => preset.id === target.id) ?? {
            ...target,
            description: "Custom target",
            isCustom: true,
          }
        );
      }
    }
    router.push("/");
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="min-w-0 break-words text-sm text-muted-foreground">
        Counted automatically from focus sessions on {target.label}
      </p>
      {isActive && (
        <Button onClick={startFocusing} variant="outline">
          <Play />
          Start focusing
        </Button>
      )}
    </div>
  );
}

function EvidenceSection({
  goal,
  checkpoint,
  today,
}: {
  goal: Goal;
  checkpoint: EvidenceCheckpoint;
  today: string | null;
}) {
  const { isPending, run } = useAction();
  const [isAdding, setIsAdding] = useState(false);

  const isActive = goal.status === "active";
  const isComplete = checkpoint.completedAt !== null;
  const missing = Math.max(0, checkpoint.requiredCount - checkpoint.evidence.length);

  async function setCompleted(completed: boolean) {
    const error = await run(() => setCheckpointCompleted(checkpoint.id, completed));
    if (error) toast.error(error);
  }

  return (
    <div className="space-y-4">
      <EvidenceList checkpoint={checkpoint} isActive={isActive} today={today} />

      {isActive && isAdding && (
        <EvidenceForm
          goal={goal}
          checkpointId={checkpoint.id}
          onClose={() => setIsAdding(false)}
        />
      )}

      {isActive && (
        <div className="flex flex-wrap items-center gap-3">
          {!isAdding && (
            <Button variant="outline" onClick={() => setIsAdding(true)}>
              Add evidence
            </Button>
          )}
          {isComplete ? (
            <Button variant="ghost" disabled={isPending} onClick={() => setCompleted(false)}>
              Undo complete
            </Button>
          ) : (
            <Button disabled={isPending || missing > 0} onClick={() => setCompleted(true)}>
              Mark complete
            </Button>
          )}
          {!isComplete && missing > 0 && (
            <span className="text-sm text-muted-foreground">
              {missing} more {missing === 1 ? "item" : "items"} needed
            </span>
          )}
        </div>
      )}
    </div>
  );
}
