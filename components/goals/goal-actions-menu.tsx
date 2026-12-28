"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Flag, MoreHorizontal, Trash2 } from "lucide-react";
import { closeGoal, deleteGoal } from "@/app/actions/goal-actions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toLocalDateString } from "@/lib/local-date";
import type { Goal } from "@/types/goals";
import { ConfirmDialog } from "./confirm-dialog";

export function GoalActionsMenu({ goal }: { goal: Goal }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"end" | "delete" | null>(null);

  const fileCount = goal.checkpoints
    .flatMap((c) => (c.kind === "evidence" ? c.evidence : []))
    .filter((e) => e.kind === "file").length;
  const files =
    fileCount === 0
      ? ""
      : ` and ${fileCount} uploaded ${fileCount === 1 ? "file" : "files"}`;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="More actions">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {goal.status === "active" && (
            <DropdownMenuItem className="gap-2" onSelect={() => setDialog("end")}>
              <Flag className="h-4 w-4" />
              End goal
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            className="gap-2 text-destructive focus:text-destructive"
            onSelect={() => setDialog("delete")}
          >
            <Trash2 className="h-4 w-4" />
            Delete goal
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={dialog === "end"}
        onOpenChange={() => setDialog(null)}
        title="End this goal?"
        description="It will be kept as it is now, under closed goals. A closed goal can't be changed or reopened."
        confirmLabel="End goal"
        onConfirm={() => closeGoal(goal.id, "ended", toLocalDateString(new Date()))}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={() => setDialog(null)}
        title="Delete this goal?"
        description={`This permanently deletes the goal, its checkpoints, its evidence${files}. Your focus sessions are kept.`}
        confirmLabel="Delete goal"
        destructive
        onConfirm={() => deleteGoal(goal.id)}
        onDone={() => router.push("/goals")}
      />
    </>
  );
}
