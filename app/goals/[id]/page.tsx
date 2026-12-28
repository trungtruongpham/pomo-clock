import { notFound, redirect } from "next/navigation";
import { getGoal } from "@/app/actions/goal-actions";
import { getSession } from "@/app/actions/auth-actions";
import { GoalDetail } from "@/components/goals/goal-detail";

export const metadata = { title: "Goal" };

export default async function GoalPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) redirect("/login");

  const { id } = await params;
  const result = await getGoal(id);
  if (!result.success) throw new Error(result.error);
  if (!result.data) notFound();

  return <GoalDetail goal={result.data} />;
}
