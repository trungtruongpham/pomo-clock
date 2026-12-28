"use client";

import { useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MAX_HOURS, MAX_ITEMS, MAX_TITLE, type CreateGoalInput } from "@/lib/goal-schema";
import { ChoiceGroup } from "./choice-group";
import type { TargetOption } from "./goal-form";

interface CheckpointFieldsProps {
  index: number;
  endDate: string;
  targets: TargetOption[];
  onRemove?: () => void;
}

export function CheckpointFields({
  index,
  endDate,
  targets,
  onRemove,
}: CheckpointFieldsProps) {
  const { control } = useFormContext<CreateGoalInput>();
  const [startDate, checkpoints] = useWatch({
    control,
    name: ["startDate", "checkpoints"],
  });
  const kind = checkpoints[index]?.kind;

  function unavailableReason(target: TargetOption): string | null {
    if (target.usedBy) return `used by “${target.usedBy}”`;
    const usedHere = checkpoints.some(
      (c, i) => i !== index && c.kind === "focus_hours" && c.targetId === target.id
    );
    return usedHere ? "used by another checkpoint" : null;
  }

  return (
    <fieldset className="rounded-2xl border border-border bg-card p-5">
      <legend className="sr-only">Checkpoint {index + 1}</legend>
      <div className="mb-4 flex h-9 items-center justify-between">
        <span aria-hidden className="font-semibold text-foreground">
          Checkpoint {index + 1}
        </span>
        {onRemove && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onRemove}
            aria-label={`Remove checkpoint ${index + 1}`}
          >
            <X />
          </Button>
        )}
      </div>

      <div className="space-y-5">
        <FormField
          control={control}
          name={`checkpoints.${index}.title`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>What will be done?</FormLabel>
              <FormControl>
                <Input
                  placeholder="Something another person could check"
                  maxLength={MAX_TITLE}
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={control}
          name={`checkpoints.${index}.kind`}
          render={({ field }) => (
            <ChoiceGroup
              legend="How will you prove it?"
              options={[
                { value: "evidence", label: "Evidence I add" },
                { value: "focus_hours", label: "Focus hours" },
              ]}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />

        <div className="grid items-start gap-5 sm:grid-cols-3">
          {kind === "evidence" && (
            <FormField
              control={control}
              name={`checkpoints.${index}.requiredCount`}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Items needed</FormLabel>
                  <FormControl>
                    <NumberInput min={1} max={MAX_ITEMS} step={1} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          {kind === "focus_hours" && (
            <>
              <FormField
                control={control}
                name={`checkpoints.${index}.requiredHours`}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Hours</FormLabel>
                    <FormControl>
                      <NumberInput min={0} max={MAX_HOURS} step="any" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={control}
                name={`checkpoints.${index}.targetId`}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Target</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger ref={field.ref} className="w-full min-w-0">
                          <SelectValue placeholder="Choose a target" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="max-w-[calc(100vw-2rem)]">
                        {targets.map((target) => {
                          const reason = unavailableReason(target);
                          return (
                            <SelectItem
                              key={target.id}
                              value={target.id}
                              disabled={reason !== null}
                            >
                              {target.label}
                              {reason && ` (${reason})`}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </>
          )}

          <FormField
            control={control}
            name={`checkpoints.${index}.dueDate`}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Due date</FormLabel>
                <FormControl>
                  <Input type="date" min={startDate} max={endDate} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
      </div>
    </fieldset>
  );
}

type NumberInputProps = Omit<React.ComponentProps<"input">, "value" | "onChange"> & {
  value: number;
  onChange: (value: number) => void;
};

/** Reports NaN while empty, and keeps what was typed so "1." doesn't lose its dot. */
function NumberInput({ value, onChange, ...props }: NumberInputProps) {
  const [text, setText] = useState(Number.isNaN(value) ? "" : String(value));

  return (
    <Input
      type="number"
      inputMode="decimal"
      {...props}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.valueAsNumber);
      }}
    />
  );
}
