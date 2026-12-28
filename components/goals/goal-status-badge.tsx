import type { CheckpointStatus, GoalStatusResult } from "@/lib/goal-progress";
import { cn } from "@/lib/utils";

type BadgeStatus =
  | CheckpointStatus
  | GoalStatusResult["kind"]
  | "complete"
  | "ready_to_complete"
  | "not_completed";

const GREEN = "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
const AMBER = "bg-amber-500/10 text-amber-700 dark:text-amber-400";
const RED = "bg-rose-500/10 text-rose-700 dark:text-rose-400";
const BLUE = "bg-blue-500/10 text-blue-700 dark:text-blue-400";
const GREY = "bg-muted text-muted-foreground";

const BADGES: Record<BadgeStatus, { label: string; className: string }> = {
  on_track: { label: "On track", className: GREEN },
  slightly_behind: { label: "Slightly behind", className: AMBER },
  behind: { label: "Behind", className: RED },
  past_deadline: { label: "Past deadline", className: RED },
  ready_to_finish: { label: "Ready to finish", className: BLUE },
  ready_to_complete: { label: "Ready to complete", className: BLUE },
  complete: { label: "Complete", className: GREEN },
  completed: { label: "Completed", className: GREEN },
  ended: { label: "Ended", className: GREY },
  not_completed: { label: "Not completed", className: GREY },
};

export function GoalStatusBadge({ status }: { status: BadgeStatus | null }) {
  // The status depends on today's date, which is only known in the browser
  if (!status) {
    return <span aria-hidden className="h-6 w-20 rounded-full bg-muted animate-pulse" />;
  }

  const { label, className } = BADGES[status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap",
        className
      )}
    >
      {label}
    </span>
  );
}
