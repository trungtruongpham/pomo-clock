import { redirect } from "next/navigation";
import { getGoals } from "@/app/actions/goal-actions";
import { getSession } from "@/app/actions/auth-actions";
import { getCustomTargets } from "@/app/actions/target-actions";
import { GoalForm, type TargetOption } from "@/components/goals/goal-form";
import { goalAreaSchema } from "@/lib/goal-schema";
import { PRESET_TARGETS } from "@/store/target-store";

export const metadata = { title: "New goal" };

export default async function NewGoalPage({
  searchParams,
}: {
  searchParams: Promise<{ area?: string | string[] }>;
}) {
  if (!(await getSession())) redirect("/login");

  const [{ area }, goalsResult, customResult] = await Promise.all([
    searchParams,
    getGoals(),
    getCustomTargets(),
  ]);
  if (!goalsResult.success) throw new Error(goalsResult.error);
  if (!customResult.success) throw new Error(customResult.error);

  const activeGoals = goalsResult.data!.filter((goal) => goal.status === "active");
  const takenAreas = activeGoals.map((goal) => goal.area);
  if (takenAreas.length === 2) redirect("/goals");

  // Which active goal uses each target
  const usedBy = new Map<string, string>();
  for (const goal of activeGoals) {
    for (const checkpoint of goal.checkpoints) {
      if (checkpoint.kind === "focus_hours") {
        usedBy.set(checkpoint.target.id, goal.title);
      }
    }
  }

  const targets: TargetOption[] = [
    ...PRESET_TARGETS.map(({ id, label }) => ({ id, label })),
    ...customResult.data!.map((t) => ({ id: t.target_id, label: t.label })),
  ].map((target) => ({ ...target, usedBy: usedBy.get(target.id) }));

  const requested = goalAreaSchema.safeParse(area);
  const defaultArea =
    requested.success && !takenAreas.includes(requested.data)
      ? requested.data
      : takenAreas.includes("work")
        ? "life"
        : "work";

  return <GoalForm defaultArea={defaultArea} takenAreas={takenAreas} targets={targets} />;
}
