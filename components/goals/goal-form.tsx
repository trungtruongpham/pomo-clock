"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Plus } from "lucide-react";
import { createGoal } from "@/app/actions/goal-actions";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToday } from "@/hooks/use-today";
import { GOAL_LENGTH_DAYS } from "@/lib/goal-progress";
import {
  createGoalSchema,
  MAX_CHECKPOINTS,
  MAX_REASON,
  MAX_TITLE,
  MIN_CHECKPOINTS,
  type CreateGoalInput,
} from "@/lib/goal-schema";
import { addDays, formatDate } from "@/lib/local-date";
import type { GoalArea } from "@/types/goals";
import { CheckpointFields } from "./checkpoint-fields";
import { ChoiceGroup } from "./choice-group";

export interface TargetOption {
  id: string;
  label: string;
  /** The title of the active goal that already uses this target */
  usedBy?: string;
}

interface GoalFormProps {
  defaultArea: GoalArea;
  takenAreas: GoalArea[];
  targets: TargetOption[];
}

export function GoalForm(props: GoalFormProps) {
  const today = useToday();

  return (
    <div className="mx-auto max-w-3xl py-8">
      <Link
        href="/goals"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden />
        Goals
      </Link>
      <h1 className="mb-8 text-2xl sm:text-3xl font-bold text-foreground">New goal</h1>
      {today ? (
        <Fields {...props} today={today} />
      ) : (
        <div className="h-96 animate-pulse rounded-2xl bg-muted" />
      )}
    </div>
  );
}

function endOf(startDate: string): string {
  return addDays(startDate, GOAL_LENGTH_DAYS - 1);
}

function newCheckpoint(dueDate: string): CreateGoalInput["checkpoints"][number] {
  return {
    title: "",
    kind: "evidence",
    dueDate,
    requiredCount: 1,
    requiredHours: NaN,
    targetId: "",
  };
}

function Fields({
  defaultArea,
  takenAreas,
  targets,
  today,
}: GoalFormProps & { today: string }) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<CreateGoalInput>({
    resolver: zodResolver(createGoalSchema),
    defaultValues: {
      area: defaultArea,
      title: "",
      reason: "",
      startDate: today,
      checkpoints: Array.from({ length: MIN_CHECKPOINTS }, () =>
        newCheckpoint(endOf(today))
      ),
    },
  });
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "checkpoints",
  });
  const endDate = endOf(today);

  // If the form stays open past midnight, move the goal along with it
  useEffect(() => {
    const previousStart = form.getValues("startDate");
    if (previousStart === today) return;

    form.setValue("startDate", today);
    form.getValues("checkpoints").forEach((checkpoint, index) => {
      if (checkpoint.dueDate === endOf(previousStart)) {
        form.setValue(`checkpoints.${index}.dueDate`, endOf(today));
      }
    });
  }, [form, today]);

  async function onSubmit(values: CreateGoalInput) {
    setError(null);
    setIsSaving(true);
    try {
      const result = await createGoal(values);
      if (result.success) {
        // Stay disabled until the goal page opens
        router.push(`/goals/${result.data}`);
        return;
      }
      setError(result.error ?? "Something went wrong. Please try again.");
    } catch (err) {
      console.error("Error creating goal:", err);
      setError(
        "Couldn't confirm that your goal was saved. Check your goals page before trying again."
      );
    }
    setIsSaving(false);
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-8">
        <div className="space-y-5">
          <FormField
            control={form.control}
            name="area"
            render={({ field }) => (
              <div>
                <ChoiceGroup
                  legend="Area"
                  options={[
                    { value: "work", label: "Work", disabled: takenAreas.includes("work") },
                    { value: "life", label: "Life", disabled: takenAreas.includes("life") },
                  ]}
                  value={field.value}
                  onChange={field.onChange}
                />
                {takenAreas.map((area) => (
                  <p key={area} className="mt-2 text-sm text-muted-foreground">
                    You already have an active {area} goal.
                  </p>
                ))}
              </div>
            )}
          />

          <FormField
            control={form.control}
            name="title"
            render={({ field }) => (
              <FormItem>
                <FormLabel>In the next 12 weeks, I will...</FormLabel>
                <FormControl>
                  <Input
                    placeholder="Pass AWS Solutions Architect"
                    maxLength={MAX_TITLE}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="reason"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Why does this matter? (optional)</FormLabel>
                <FormControl>
                  <Textarea maxLength={MAX_REASON} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <p className="text-sm text-muted-foreground">
            Starts today and ends on{" "}
            <span className="font-medium text-foreground">{formatDate(endDate)}</span>.
          </p>
        </div>

        <section className="space-y-4" aria-labelledby="checkpoints-heading">
          <div>
            <h2 id="checkpoints-heading" className="text-lg font-semibold text-foreground">
              Checkpoints
            </h2>
            <p className="text-sm text-muted-foreground">
              Choose {MIN_CHECKPOINTS} to {MAX_CHECKPOINTS}. Together they should mean the
              goal is done.
            </p>
          </div>

          {fields.map((field, index) => (
            <CheckpointFields
              key={field.id}
              index={index}
              endDate={endDate}
              targets={targets}
              onRemove={fields.length > MIN_CHECKPOINTS ? () => remove(index) : undefined}
            />
          ))}

          {fields.length < MAX_CHECKPOINTS && (
            <Button
              type="button"
              variant="outline"
              onClick={() => append(newCheckpoint(endDate))}
            >
              <Plus />
              Add a checkpoint
            </Button>
          )}
        </section>

        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            You can reword your goal later, but amounts, targets and due dates can&apos;t be
            changed after saving.
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" disabled={isSaving}>
            {isSaving ? "Saving..." : "Set this goal"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
