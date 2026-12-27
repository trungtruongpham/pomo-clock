import { z } from "zod";
import { GOAL_LENGTH_DAYS } from "@/lib/goal-progress";
import { addDays, isDateString } from "@/lib/local-date";

// Forms and server actions share these. The limits match the checks in
// supabase/migrations/20261227000000_create_goals.sql, which has the final say.

export const MIN_CHECKPOINTS = 3;
export const MAX_CHECKPOINTS = 5;
export const MAX_ITEMS = 50;
export const MAX_HOURS = GOAL_LENGTH_DAYS * 24;
export const MAX_TITLE = 120;
export const MAX_REASON = 500;
export const MAX_NOTE = 1000;

export const titleSchema = z
  .string()
  .trim()
  .min(1, "Enter a title")
  .max(MAX_TITLE, `Use at most ${MAX_TITLE} characters`);

const reasonSchema = z
  .string()
  .trim()
  .max(MAX_REASON, `Use at most ${MAX_REASON} characters`);

const dateSchema = z.string().refine(isDateString, "Choose a date");

export const goalAreaSchema = z.enum(["work", "life"]);

export const goalTextSchema = z.object({
  title: titleSchema,
  reason: reasonSchema,
});

const numberField = z.number({ invalid_type_error: "Enter a number" });

// Both kinds share one flat shape, so switching the kind in the form keeps what was
// typed. Only the fields for the chosen kind are checked and saved.
const checkpointSchema = z
  .object({
    title: titleSchema,
    kind: z.enum(["evidence", "focus_hours"]),
    dueDate: dateSchema,
    requiredCount: z.number().or(z.nan()),
    requiredHours: z.number().or(z.nan()),
    targetId: z.string(),
  })
  .superRefine((checkpoint, ctx) => {
    const check = (
      field: "requiredCount" | "requiredHours" | "targetId",
      schema: z.ZodTypeAny
    ) => {
      const result = schema.safeParse(checkpoint[field]);
      if (!result.success) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: result.error.issues[0].message,
        });
      }
    };

    if (checkpoint.kind === "evidence") {
      check(
        "requiredCount",
        numberField
          .int("Use a whole number")
          .min(1, "At least 1 item is needed")
          .max(MAX_ITEMS, `Use at most ${MAX_ITEMS} items`)
      );
    } else {
      check(
        "requiredHours",
        numberField
          // The shortest amount that is still a whole minute
          .min(1 / 60, "Enter more than 0 hours")
          .max(MAX_HOURS, `12 weeks only has ${MAX_HOURS} hours`)
      );
      check("targetId", z.string().min(1, "Choose a target"));
    }
  });

export const createGoalSchema = z
  .object({
    area: goalAreaSchema,
    title: titleSchema,
    reason: reasonSchema,
    startDate: dateSchema,
    checkpoints: z.array(checkpointSchema).min(MIN_CHECKPOINTS).max(MAX_CHECKPOINTS),
  })
  .superRefine((goal, ctx) => {
    // Malformed dates already have their own error
    if (!isDateString(goal.startDate)) return;
    const endDate = addDays(goal.startDate, GOAL_LENGTH_DAYS - 1);
    const usedTargets = new Set<string>();

    goal.checkpoints.forEach((checkpoint, index) => {
      if (
        isDateString(checkpoint.dueDate) &&
        (checkpoint.dueDate < goal.startDate || checkpoint.dueDate > endDate)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["checkpoints", index, "dueDate"],
          message: "Choose a date within the 12 weeks",
        });
      }

      if (checkpoint.kind !== "focus_hours") return;
      if (usedTargets.has(checkpoint.targetId)) {
        ctx.addIssue({
          code: "custom",
          path: ["checkpoints", index, "targetId"],
          message: "Another checkpoint already uses this target",
        });
      }
      usedTargets.add(checkpoint.targetId);
    });
  });

export type CreateGoalInput = z.infer<typeof createGoalSchema>;

const captionSchema = z
  .string()
  .trim()
  .max(MAX_NOTE, `Use at most ${MAX_NOTE} characters`);

export const evidenceSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("note"),
    note: captionSchema.min(1, "Write a short note"),
  }),
  z.object({
    kind: z.literal("link"),
    note: captionSchema,
    url: z
      .string()
      .trim()
      .max(2048, "This link is too long")
      .regex(/^https?:\/\/\S+$/i, "Enter a full link that starts with https://"),
  }),
  z.object({
    kind: z.literal("file"),
    note: captionSchema,
    filePath: z.string().min(1),
    fileName: z.string().min(1).max(255),
  }),
]);

export type EvidenceInput = z.infer<typeof evidenceSchema>;
