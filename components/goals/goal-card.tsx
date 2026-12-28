"use client";

import Link from "next/link";
import { Briefcase, Heart } from "lucide-react";
import { useToday } from "@/hooks/use-today";
import { goalDaysLeft, goalProgress, goalStatus, toPercent } from "@/lib/goal-progress";
import { formatDate } from "@/lib/local-date";
import { cn } from "@/lib/utils";
import type { Goal, GoalArea } from "@/types/goals";
import { GoalStatusBadge } from "./goal-status-badge";
import { ProgressBar } from "./progress-bar";

export const GOAL_AREAS: Record<
  GoalArea,
  { label: string; icon: typeof Briefcase; color: string }
> = {
  work: { label: "Work", icon: Briefcase, color: "from-rose-500 to-red-500" },
  life: { label: "Life", icon: Heart, color: "from-emerald-500 to-teal-500" },
};

export function daysLeftText(goal: Goal, today: string): string {
  const days = goalDaysLeft(goal, today);
  const late = 1 - days;
  if (days <= 0) return `${late} ${late === 1 ? "day" : "days"} late`;
  return days === 1 ? "Last day" : `${days} days left`;
}

export function GoalCard({ goal }: { goal: Goal }) {
  const today = useToday();
  const { label, icon: Icon, color } = GOAL_AREAS[goal.area];
  const progress = goalProgress(goal);

  return (
    <Link
      href={`/goals/${goal.id}`}
      className={cn(
        "relative flex flex-col gap-4 overflow-hidden rounded-2xl border border-border bg-card p-5",
        "transition-shadow duration-200 hover:shadow-lg",
        "outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Icon className="w-4 h-4" aria-hidden />
          {label}
        </span>
        <GoalStatusBadge
          status={
            goal.status === "active"
              ? today
                ? goalStatus(goal, today).kind
                : null
              : goal.status
          }
        />
      </div>

      <h3 className="text-lg font-semibold text-foreground line-clamp-3 break-words">
        {goal.title}
      </h3>

      <div className="mt-auto space-y-2">
        <ProgressBar value={progress} label={`Progress on ${goal.title}`} className={color} />
        <div className="flex justify-between gap-2 text-sm text-muted-foreground">
          <span>{toPercent(progress)}% done</span>
          <span>
            {goal.closedOn
              ? `Closed ${formatDate(goal.closedOn)}`
              : today && daysLeftText(goal, today)}
          </span>
        </div>
      </div>
    </Link>
  );
}
