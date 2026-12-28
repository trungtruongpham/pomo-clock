"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createGoalSchema,
  evidenceSchema,
  goalTextSchema,
  titleSchema,
  type CreateGoalInput,
  type EvidenceInput,
} from "@/lib/goal-schema";
import { EVIDENCE_BUCKET } from "@/lib/evidence-file";
import { createServerSupabase } from "@/lib/supabase-server";
import { PRESET_TARGETS } from "@/store/target-store";
import type { ActionResponse } from "@/types/actions";
import type { Checkpoint, Evidence, EvidenceUrls, Goal } from "@/types/goals";

type Supabase = Awaited<ReturnType<typeof createServerSupabase>>;

const GENERAL_ERROR = "Something went wrong. Please try again.";
const SIGNED_URL_SECONDS = 5 * 60;
const FILES_PER_BATCH = 100;

// Codes raised by the functions in the create_goals migration
const ERROR_MESSAGES: Record<string, string> = {
  not_signed_in: "Sign in to use goals.",
  invalid_date: "Your device's date looks wrong. Check it and try again.",
  invalid_checkpoint_count: "A goal needs 3 to 5 checkpoints.",
  invalid_due_date: "Each due date must be within the 12 weeks.",
  target_taken: "Another active goal already uses one of these targets.",
  goal_not_found: "This goal no longer exists.",
  goal_closed: "This goal is closed, so it can't be changed.",
  checkpoint_not_found: "This checkpoint no longer exists.",
  checkpoint_tracks_hours: "This checkpoint is completed by focus hours.",
  checkpoints_incomplete: "Complete every checkpoint before finishing this goal.",
  not_enough_evidence: "Add more evidence before completing this checkpoint.",
  evidence_not_found: "This evidence was already deleted.",
  invalid_file: "The uploaded file couldn't be found. Please add it again.",
  file_already_added: "This file was already added.",
  file_still_stored: "Some files couldn't be deleted. Please try again.",
};

interface DatabaseError {
  message: string;
  code?: string;
}

function databaseFailure(action: string, error: DatabaseError): ActionResponse<never> {
  const message = ERROR_MESSAGES[error.message];
  if (!message) console.error(`Error in ${action}:`, error);
  return { success: false, error: message ?? GENERAL_ERROR };
}

function inputFailure(error: z.ZodError): ActionResponse<never> {
  return { success: false, error: error.issues[0].message };
}

/** Runs an action for the signed-in user, turning anything unexpected into a message. */
async function asUser<T>(
  action: string,
  run: (supabase: Supabase, userId: string) => Promise<ActionResponse<T>>
): Promise<ActionResponse<T>> {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return { success: false, error: ERROR_MESSAGES.not_signed_in };
    return await run(supabase, user.id);
  } catch (err) {
    console.error(`Error in ${action}:`, err);
    return { success: false, error: GENERAL_ERROR };
  }
}

function revalidateGoals() {
  revalidatePath("/goals");
  revalidatePath("/goals/[id]", "page");
}

// ==========================================
// Reading
// ==========================================

const GOAL_COLUMNS = "*, goal_checkpoints(*, goal_evidence(*))";

interface EvidenceRow {
  id: string;
  checkpoint_id: string;
  kind: Evidence["kind"];
  note: string | null;
  url: string | null;
  file_path: string | null;
  file_name: string | null;
  file_type: string | null;
  file_size: number | null;
  created_at: string;
}

interface CheckpointRow {
  id: string;
  position: number;
  title: string;
  kind: Checkpoint["kind"];
  due_date: string;
  required_count: number | null;
  completed_at: string | null;
  required_minutes: number | null;
  target_id: string | null;
  target_label: string | null;
  target_icon: string | null;
  target_color: string | null;
  goal_evidence: EvidenceRow[];
}

interface GoalRow {
  id: string;
  user_id: string;
  area: Goal["area"];
  title: string;
  reason: string | null;
  start_date: string;
  end_date: string;
  status: Goal["status"];
  closed_on: string | null;
  goal_checkpoints: CheckpointRow[];
}

// The non-null assertions below are guaranteed by the tables' check constraints.

function toEvidence(row: EvidenceRow): Evidence {
  const base = {
    id: row.id,
    checkpointId: row.checkpoint_id,
    createdAt: row.created_at,
  };

  switch (row.kind) {
    case "note":
      return { ...base, kind: "note", note: row.note! };
    case "link":
      return { ...base, kind: "link", url: row.url!, note: row.note };
    case "file":
      return {
        ...base,
        kind: "file",
        filePath: row.file_path!,
        fileName: row.file_name!,
        fileType: row.file_type!,
        fileSize: row.file_size!,
        note: row.note,
      };
  }
}

function toCheckpoint(row: CheckpointRow, minutes: Map<string, number>): Checkpoint {
  const base = { id: row.id, title: row.title, dueDate: row.due_date };

  if (row.kind === "focus_hours") {
    return {
      ...base,
      kind: "focus_hours",
      requiredMinutes: row.required_minutes!,
      minutes: minutes.get(row.id) ?? 0,
      target: {
        id: row.target_id!,
        label: row.target_label!,
        icon: row.target_icon!,
        color: row.target_color!,
      },
    };
  }

  return {
    ...base,
    kind: "evidence",
    requiredCount: row.required_count!,
    completedAt: row.completed_at,
    evidence: row.goal_evidence
      .map(toEvidence)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

async function fetchFocusMinutes(supabase: Supabase): Promise<Map<string, number>> {
  const { data, error } = await supabase.rpc("goal_focus_minutes");
  if (error) throw error;

  const rows = data as { checkpoint_id: string; minutes: number }[];
  return new Map(rows.map((row) => [row.checkpoint_id, Number(row.minutes)]));
}

function toGoal(row: GoalRow, minutes: Map<string, number>): Goal {
  return {
    id: row.id,
    userId: row.user_id,
    area: row.area,
    title: row.title,
    reason: row.reason,
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status,
    closedOn: row.closed_on,
    checkpoints: [...row.goal_checkpoints]
      .sort((a, b) => a.position - b.position)
      .map((checkpoint) => toCheckpoint(checkpoint, minutes)),
  };
}

// Get all of the user's goals, newest first
export async function getGoals(): Promise<ActionResponse<Goal[]>> {
  return asUser("getGoals", async (supabase) => {
    const [{ data, error }, minutes] = await Promise.all([
      supabase
        .from("goals")
        .select(GOAL_COLUMNS)
        .order("created_at", { ascending: false }),
      fetchFocusMinutes(supabase),
    ]);
    if (error) return databaseFailure("getGoals", error);

    return {
      success: true,
      data: (data as GoalRow[]).map((row) => toGoal(row, minutes)),
    };
  });
}

// Get one goal, or null when it doesn't exist or belongs to someone else
export async function getGoal(id: string): Promise<ActionResponse<Goal | null>> {
  return asUser("getGoal", async (supabase) => {
    if (!z.string().uuid().safeParse(id).success) return { success: true, data: null };

    const [{ data, error }, minutes] = await Promise.all([
      supabase.from("goals").select(GOAL_COLUMNS).eq("id", id).maybeSingle(),
      fetchFocusMinutes(supabase),
    ]);
    if (error) return databaseFailure("getGoal", error);

    return { success: true, data: data ? toGoal(data as GoalRow, minutes) : null };
  });
}

// ==========================================
// Changing goals
// ==========================================

// Create a goal and return its id
export async function createGoal(input: CreateGoalInput): Promise<ActionResponse<string>> {
  return asUser("createGoal", async (supabase) => {
    const parsed = createGoalSchema.safeParse(input);
    if (!parsed.success) return inputFailure(parsed.error);
    const { area, title, reason, startDate, checkpoints } = parsed.data;

    const { data: customTargets, error: targetsError } = await supabase
      .from("custom_targets")
      .select("id:target_id, label, icon, color")
      .eq("is_active", true);
    if (targetsError) return databaseFailure("createGoal", targetsError);
    const targets = new Map(
      [...PRESET_TARGETS, ...customTargets].map((target) => [target.id, target])
    );

    const rows = [];
    for (const checkpoint of checkpoints) {
      const base = {
        kind: checkpoint.kind,
        title: checkpoint.title,
        due_date: checkpoint.dueDate,
      };

      if (checkpoint.kind === "evidence") {
        rows.push({ ...base, required_count: checkpoint.requiredCount });
        continue;
      }

      const target = targets.get(checkpoint.targetId);
      if (!target) {
        return { success: false, error: "One of these targets no longer exists." };
      }
      rows.push({
        ...base,
        required_minutes: Math.round(checkpoint.requiredHours * 60),
        target_id: target.id,
        target_label: target.label,
        target_icon: target.icon,
        target_color: target.color,
      });
    }

    const { data, error } = await supabase.rpc("create_goal", {
      p_area: area,
      p_title: title,
      p_reason: reason,
      p_start_date: startDate,
      p_checkpoints: rows,
    });

    if (error?.message === "goal_area_taken") {
      return {
        success: false,
        error: `You already have an active ${area} goal. Finish or end it first.`,
      };
    }
    if (error) return databaseFailure("createGoal", error);

    revalidateGoals();
    return { success: true, data: data as string };
  });
}

export async function updateGoalText(
  id: string,
  input: { title: string; reason: string }
): Promise<ActionResponse> {
  return asUser("updateGoalText", async (supabase) => {
    const parsed = goalTextSchema.safeParse(input);
    if (!parsed.success) return inputFailure(parsed.error);

    const { data, error } = await supabase
      .from("goals")
      .update({ title: parsed.data.title, reason: parsed.data.reason || null })
      .eq("id", id)
      .select("id");
    if (error) return databaseFailure("updateGoalText", error);
    // Row level security hides goals that can't be edited instead of raising an error
    if (data.length === 0) return { success: false, error: ERROR_MESSAGES.goal_closed };

    revalidateGoals();
    return { success: true };
  });
}

export async function updateCheckpointTitle(
  id: string,
  title: string
): Promise<ActionResponse> {
  return asUser("updateCheckpointTitle", async (supabase) => {
    const parsed = titleSchema.safeParse(title);
    if (!parsed.success) return inputFailure(parsed.error);

    const { data, error } = await supabase
      .from("goal_checkpoints")
      .update({ title: parsed.data })
      .eq("id", id)
      .select("id");
    if (error) return databaseFailure("updateCheckpointTitle", error);
    if (data.length === 0) return { success: false, error: ERROR_MESSAGES.goal_closed };

    revalidateGoals();
    return { success: true };
  });
}

export async function setCheckpointCompleted(
  id: string,
  completed: boolean
): Promise<ActionResponse> {
  return asUser("setCheckpointCompleted", async (supabase) => {
    const { error } = await supabase.rpc("set_checkpoint_completed", {
      p_checkpoint_id: id,
      p_completed: completed,
    });
    if (error) return databaseFailure("setCheckpointCompleted", error);

    revalidateGoals();
    return { success: true };
  });
}

// `closedOn` is the user's local date
export async function closeGoal(
  id: string,
  status: "completed" | "ended",
  closedOn: string
): Promise<ActionResponse> {
  return asUser("closeGoal", async (supabase) => {
    const { error } = await supabase.rpc("close_goal", {
      p_goal_id: id,
      p_status: status,
      p_closed_on: closedOn,
    });
    if (error) return databaseFailure("closeGoal", error);

    revalidateGoals();
    return { success: true };
  });
}

// Delete a goal and its files. Files go first, so a failure part way through leaves a
// goal that can still be deleted, never files that nothing points to.
export async function deleteGoal(id: string): Promise<ActionResponse> {
  return asUser("deleteGoal", async (supabase, userId) => {
    const { data: goal, error: goalError } = await supabase
      .from("goals")
      .select("id")
      .eq("id", id)
      .maybeSingle();
    if (goalError) return databaseFailure("deleteGoal", goalError);
    if (!goal) return { success: false, error: ERROR_MESSAGES.goal_not_found };

    const bucket = supabase.storage.from(EVIDENCE_BUCKET);
    const folder = `${userId}/${goal.id}`;

    // The whole folder, to include any upload whose record was never saved
    while (true) {
      const { data: files, error: listError } = await bucket.list(folder, {
        limit: FILES_PER_BATCH,
      });
      if (listError) throw listError;
      if (files.length === 0) break;

      const { data: removed, error: removeError } = await bucket.remove(
        files.map((file) => `${folder}/${file.name}`)
      );
      if (removeError || removed.length === 0) {
        console.error("Error removing goal files:", removeError);
        return { success: false, error: ERROR_MESSAGES.file_still_stored };
      }
    }

    const { error } = await supabase.rpc("delete_goal", { p_goal_id: goal.id });
    if (error) return databaseFailure("deleteGoal", error);

    revalidateGoals();
    return { success: true };
  });
}

// ==========================================
// Evidence
// ==========================================

// Save evidence. A returned error means nothing was saved, so an uploaded file can be
// removed. When that isn't certain, this throws instead.
export async function addEvidence(
  checkpointId: string,
  input: EvidenceInput
): Promise<ActionResponse> {
  let unconfirmed: DatabaseError | null = null;

  const result = await asUser("addEvidence", async (supabase) => {
    const parsed = evidenceSchema.safeParse(input);
    if (!parsed.success) return inputFailure(parsed.error);
    const evidence = parsed.data;

    const { error } = await supabase.rpc("add_goal_evidence", {
      p_checkpoint_id: checkpointId,
      p_kind: evidence.kind,
      p_note: evidence.note || null,
      p_url: evidence.kind === "link" ? evidence.url : null,
      p_file_path: evidence.kind === "file" ? evidence.filePath : null,
      p_file_name: evidence.kind === "file" ? evidence.fileName : null,
    });
    if (error) {
      // Without a code, the database never answered. It may have saved the record.
      if (!error.code) unconfirmed = error;
      return databaseFailure("addEvidence", error);
    }

    revalidateGoals();
    return { success: true };
  });

  if (unconfirmed) throw new Error("Couldn't confirm that the evidence was saved");
  return result;
}

// Delete evidence, removing its file first
export async function deleteEvidence(id: string): Promise<ActionResponse> {
  return asUser("deleteEvidence", async (supabase) => {
    const { data, error: fetchError } = await supabase
      .from("goal_evidence")
      .select("file_path, goal_checkpoints(goals(status))")
      .eq("id", id)
      .maybeSingle();
    if (fetchError) return databaseFailure("deleteEvidence", fetchError);
    if (!data) return { success: false, error: ERROR_MESSAGES.evidence_not_found };

    // The database refuses this too, but only after the file would already be gone.
    const evidence = data as unknown as {
      file_path: string | null;
      goal_checkpoints: { goals: { status: Goal["status"] } };
    };
    if (evidence.goal_checkpoints.goals.status !== "active") {
      return { success: false, error: ERROR_MESSAGES.goal_closed };
    }

    if (evidence.file_path) {
      // Succeeds when the file is already gone, so a retry works
      const { error: removeError } = await supabase.storage
        .from(EVIDENCE_BUCKET)
        .remove([evidence.file_path]);
      if (removeError) {
        console.error("Error removing evidence file:", removeError);
        return {
          success: false,
          error: "The file couldn't be deleted. Please try again.",
        };
      }
    }

    const { error } = await supabase.rpc("delete_goal_evidence", { p_evidence_id: id });
    if (error) return databaseFailure("deleteEvidence", error);

    revalidateGoals();
    return { success: true };
  });
}

// Get links to files that expire after 5 minutes, or null for each missing file
export async function getEvidenceUrls(
  evidenceIds: string[]
): Promise<ActionResponse<EvidenceUrls>> {
  return asUser("getEvidenceUrls", async (supabase) => {
    const { data: rows, error } = await supabase
      .from("goal_evidence")
      .select("id, file_path")
      .in("id", evidenceIds)
      .eq("kind", "file");
    if (error) return databaseFailure("getEvidenceUrls", error);
    if (rows.length === 0) return { success: true, data: {} };

    const { data: links, error: linksError } = await supabase.storage
      .from(EVIDENCE_BUCKET)
      .createSignedUrls(
        rows.map((row) => row.file_path),
        SIGNED_URL_SECONDS
      );
    if (linksError) throw linksError;

    const urlByPath = new Map(
      links.map((link) => [link.path, link.error ? null : link.signedUrl])
    );
    return {
      success: true,
      data: Object.fromEntries(
        rows.map((row) => [row.id, urlByPath.get(row.file_path) ?? null])
      ),
    };
  });
}
