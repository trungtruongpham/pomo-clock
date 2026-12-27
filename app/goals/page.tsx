import { redirect } from "next/navigation";
import { getGoals } from "@/app/actions/goal-actions";
import { getSession } from "@/app/actions/auth-actions";
import { GoalList } from "@/components/goals/goal-list";

export const metadata = {
  title: "Goals",
  description: "12-week goals, completed with evidence",
};

export default async function GoalsPage() {
  if (!(await getSession())) redirect("/login");

  const result = await getGoals();
  if (!result.success) throw new Error(result.error);

  return <GoalList goals={result.data!} />;
}
