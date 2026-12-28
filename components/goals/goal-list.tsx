"use client";

import Link from "next/link";
import { Flag, Plus } from "lucide-react";
import type { Goal, GoalArea } from "@/types/goals";
import { GOAL_AREAS, GoalCard } from "./goal-card";

const AREAS: GoalArea[] = ["work", "life"];

export function GoalList({ goals }: { goals: Goal[] }) {
  const closed = goals
    .filter((goal) => goal.closedOn !== null)
    .sort((a, b) => b.closedOn!.localeCompare(a.closedOn!));

  return (
    <div className="py-8">
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-rose-500 to-red-500">
            <Flag className="w-5 h-5 text-white" aria-hidden />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Goals</h1>
        </div>
        <p className="text-muted-foreground">
          One goal for work and one for life, 12 weeks each
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {AREAS.map((area) => {
          const goal = goals.find((g) => g.area === area && g.status === "active");
          return goal ? (
            <GoalCard key={area} goal={goal} />
          ) : (
            <EmptySlot key={area} area={area} />
          );
        })}
      </div>

      {closed.length > 0 && (
        <section className="mt-10" aria-labelledby="closed-goals">
          <h2 id="closed-goals" className="text-lg font-semibold text-foreground mb-4">
            Closed goals
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {closed.map((goal) => (
              <GoalCard key={goal.id} goal={goal} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function EmptySlot({ area }: { area: GoalArea }) {
  const { icon: Icon } = GOAL_AREAS[area];

  return (
    <Link
      href={`/goals/new?area=${area}`}
      className="flex min-h-44 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border p-5 text-muted-foreground transition-colors duration-200 hover:bg-accent/50 hover:text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      <Icon className="w-6 h-6" aria-hidden />
      <span className="flex items-center gap-1.5 font-medium">
        <Plus className="w-4 h-4" aria-hidden />
        Set a {area} goal
      </span>
    </Link>
  );
}
